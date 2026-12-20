# ADR-0024: Photo exports and CLI pull workflow

- **Status**: Accepted
- **Area**: Exports (`v3/server`, `v3/packages/cli`, `v3/web`)
- **Date**: 2026-12-20

## Context

Large photo competitions can reach 20,000 submitted images per event. With a 100 MB per-photo limit and typical camera JPEGs averaging 4 to 10 MB, a full event export is 80 to 200 GB.

Building ZIP archives on the server creates heavy operational overhead:

- Cloudflare Workers cannot buffer or zip hundreds of gigabytes, and even containers would need streaming multipart uploads plus temporary duplicate storage in R2.
- Organizers downloading huge archives in a browser hit flaky downloads, ZIP64 edge cases, and 2x disk space requirements to unzip.
- Most organizers do not need bulk original downloads at all; power users, print houses, and jury coordinators are the main consumers.

Blikka v3 already stores all photos in Cloudflare R2 (zero egress fees) and uses scoped bearer tokens for external access (`BallotSession`).

## Decision

### Frozen chunked manifests in R2

Creating an export (`POST /exports/competitions/:competition_id`) resolves all matching photos (and optional ready contact sheets and generated `submissions.csv`) once, computes sanitized, case-insensitively unique archive paths, and writes fixed-size manifest pages (default 200 items, ~35 KB each) to R2 under `exports/{competitionId}/{exportId}/pages/0000.json`.

- Postgres stores one `exports` row per export with `total_bytes` as `bigint` (200 GB overflows 32-bit `integer`), `total_files`, `page_count`, `page_size`, `token_hash`, `expires_at`, `revoked_at`, and `last_accessed_at`.
- R2 enforces a 7-day lifecycle expiration rule (`expire-exports`) on `exports/`. Revoking an export clears `token_hash`, sets `revoked_at`, and removes the manifest and generated CSV objects from R2.
- All scope filtering (`all`, `class`, `topic`, `round`, `participant`), folder layout (`by_participant` as `<slug>/<class?>/<formatted-ref>/<01>.<ext>`, `by_topic` as `<slug>/<01>/<class?>/<formatted-ref>.<ext>`), CSV anonymization, and path sanitization live on the server. The CLI only sees relative paths, byte sizes, and signed URLs.

### Scoped revocable export tokens with per-page presigning

Each export mints a random `blk_exp_` bearer token stored hashed (SHA-256) in `exports.token_hash`, authenticated via `ExportSession` middleware.

- `GET /exports/current` returns export metadata (`competition_name`, `competition_slug`, `total_files`, `total_bytes`, `page_count`, `expires_at`) and updates `last_accessed_at`.
- `GET /exports/current/pages/:page` reads that single manifest page from R2 and signs 200 presigned R2 GET URLs with a 15-minute TTL. Signing lazily per page avoids URL expiration during multi-hour downloads and keeps Worker CPU minimal.

### `@blikka/cli` (Effect CLI)

`v3/packages/cli` is built with Effect 4's `effect/cli` (`Command`, `Flag`, `Argument`, `Prompt`) and `@effect/platform-node` (`NodeServices`, `NodeRuntime`):

- **Session login via existing Better Auth strategy**: `blikka login` uses the existing `emailOTP` and `bearer({ requireSignature: true })` plugins on `/auth/*`, storing per-API signed bearer tokens in `~/.config/blikka/credentials.json` (`0600` permissions, overridable via `BLIKKA_CONFIG_DIR` or `XDG_CONFIG_HOME`). `blikka logout`, `blikka whoami`, `blikka events`, and `blikka export create|list|revoke` reuse that session token against the standard `Authenticated` endpoints.
- **Unauthenticated scoped pull**: `blikka export pull <token>` requires no login and works with any shared `blk_exp_...` token (or `BLIKKA_EXPORT_TOKEN`).
- **Resilient streaming downloader**: runs a preflight disk-space check (`fs.statfs`) on fresh output directories, supports `--dry-run`, streams each file to `<target>.blikka.part` with bounded concurrency (default 12), verifies `bytesWritten === byte_size`, and atomically renames to `<target>`. Re-running skips any existing file whose size matches `byte_size`. Refreshes the current page automatically if R2 returns `403`, and rejects any archive path that attempts directory traversal.

## Consequences

- Bulk photo exports require zero containers, zero background queues, and zero duplicate photo storage in R2.
- An organizer can share an export command with a partner or print house without creating a Blikka account and revoke access immediately.
- If browser direct-to-folder downloads (`showDirectoryPicker`) are added later, they consume the same `/exports/current` and `/exports/current/pages/:page` endpoints unchanged.
