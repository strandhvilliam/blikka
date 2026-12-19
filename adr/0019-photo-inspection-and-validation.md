# ADR-0019: Shared `@blikka/photos` package for EXIF inspection and submission validation

- **Status**: Accepted
- **Area**: Workspace packages, photo inspection, and validation (`v3`)
- **Date**: 2026-12-17
- **Extends**: ADR-0002, ADR-0005, ADR-0012, ADR-0013, ADR-0018

## Context

`v3` needs photo validation that gives participants immediate feedback before uploading to R2 and runs the exact same checks authoritatively on the server at `UploadsService.commit`.

The two deployed packages already had a second-consumer problem before validation started: `v3/server/src/uploads/inspectPhoto.ts` and `v3/web/src/lib/exif.ts` duplicated roughly 300 lines of `exifreader` header slicing and EXIF parsing, and had already drifted (the web copy dropped `software`, `make`, `model`, `raw_taken_at`, and `orientation`, and interpreted camera wall clocks in the browser's local timezone instead of `competition.time_zone`).

Adding EXIF and roll-level validation rules without sharing code between `server` and `web` would guarantee client/server disagreement on the same photo.

## Decision

### 1. Workspace layout: `v3/packages/photos/` (`@blikka/photos`)

Per ADR-0005 ("split out only for a second consumer"), add a third workspace package under `v3/packages/*` while leaving the two deployed apps (`server/` and `web/`) at the `v3/` root:

```text
v3/
  server/            @blikka/server (Api Worker)
  web/               @blikka/web (Website Worker)
  packages/
    photos/          @blikka/photos (pure shared photo inspection & validation)
```

`@blikka/photos` exposes two subpath entrypoints so `exifreader` never enters chunks that only need rule types or validation logic (respecting ADR-0018 bundle budgets):

- `@blikka/photos/exif`: `PhotoExif` schema, `DetectedImageType`, `detectImageType`, `extractEmbeddedTiff`, `extractExif(bytes, timeZone)`, `mergeExif`, `hasCameraExif`, `parseExifTimestamp`, and `computeHeaderFingerprint`. Depends on `effect` and `exifreader`.
- `@blikka/photos/validate`: typed rule schemas, finding schemas, default rules, and the pure synchronous `validatePhotoSet(...)` engine. Depends only on `effect/Schema`.

An oxlint override in `v3/oxlint.config.ts` enforces that `packages/photos/src/**` stays pure: it cannot import `@blikka/server`, `@blikka/web`, `drizzle-orm`, `pg`, `better-auth`, `alchemy`, or infrastructure modules. `web` still never imports `@blikka/server`, and the HTTP contract stays in OpenAPI (ADR-0002).

### 2. Unified `PhotoExif` and header fingerprint

Both `PhotoInspector` (server, reading R2 byte ranges) and `readPhotoExif` (web, reading `File.slice` byte ranges) call `@blikka/photos/exif` on identical bounded slices (128 KB prefix plus optional 256 KB JPEG extension or 64 KB tail) with `competition.time_zone`.

`PhotoExif` adds nullable metadata fields needed for validation without decoding pixels:

- `modified_at`: EXIF `DateTime` / `ModifyDate` parsed separately from `taken_at` (`DateTimeOriginal` / `DateTimeDigitized`).
- `body_serial_number`: camera body serial (`BodySerialNumber` / `SerialNumber`).
- `exif_width` / `exif_height`: EXIF `PixelXDimension` / `PixelYDimension`, kept distinct from file-header `width` / `height` to detect post-capture cropping or resizing.
- `exif_tag_count`: count of populated EXIF tags read from the file.
- `xmp_creator_tool`, `xmp_edited`, `digital_source_type`: targeted XMP/IPTC signals extracted from the same header slice without storing raw XMP blobs.

Both client and server also compute a SHA-256 `header_hash` over the bounded prefix slice via Web Crypto (`crypto.subtle.digest`) so duplicate detection works identically before upload and on commit (alongside R2 `etag` on the server).

### 3. Pure synchronous validation engine and rule set

`validatePhotoSet` is a pure synchronous function over a participant's combined photo set (already-submitted photos plus any locally picked photos on the client, or all committed submissions on the server), ordered by topic position.

Rules are toggleable per competition (`enabled`, `severity: "warning" | "error"` where applicable; `missing_exif` is warning-only). `max_file_size` is explicitly excluded as a competition rule (the technical `MAX_PHOTO_BYTES` ceiling stays in upload guardrails).

Initial rules:

1. `within_timeframe`: checks `taken_at` against the topic's effective window (falling back to the competition window) with configurable `grace_minutes` (default `10`), plus a roll-level constant clock-offset hint when all out-of-window photos share a constant integer-hour shift.
2. `chronological_order`: checks ascending capture timestamps (`curr >= prev`) across topic positions, reporting exact out-of-order topic pairs and continuing across remaining photos when one lacks a timestamp.
3. `same_device`: checks normalized `make + model` (with optional `match_serial` using `body_serial_number`), ignoring lens differences across smartphone cameras.
4. `editing_indicators`: flags editing software (`software` / `xmp_creator_tool`), XMP edit markers (`xmp_edited`), AI `digital_source_type`, `modified_at - taken_at > max_modify_delay_minutes`, and EXIF-vs-header dimension mismatches.
5. `no_duplicate_photos`: flags the same photo submitted for multiple topics via `etag` or `byte_size + header_hash`.
6. `missing_exif` (warning-only): warns when a photo lacks camera EXIF while EXIF-dependent rules are enabled, and records which EXIF rules could not run.
7. `min_resolution`: optional minimum long-edge pixel count.
8. `allowed_formats`: optional subset of supported image formats checked by magic bytes.
9. `rapid_fire`: optional minimum gap in seconds between adjacent topics to catch accidental burst picks.

Findings are structured tagged objects (`rule`, `code`, `severity`, `outcome`, `topic_ids`, `photo_ids`, `details`) with no hardcoded UI prose. Participant routes localize findings through Paraglide (`en.json` and `sv.json`, ADR-0013).

### 4. Missing EXIF, severity, and commit behavior

- **Client**: `error` findings block hand-in before upload so participants fix mistakes before transferring bytes; `warning` findings (including `missing_exif`) display inline badges and roll banners while allowing hand-in.
- **Server (`UploadsService.commit`)**: technical/format guardrails (`missing_file`, `too_large`, `unsupported_format`, and `allowed_formats` when configured as `error`) reject the slot. All EXIF and cross-photo rules commit the photo and record findings on the participant so participants never lose work near a deadline and organizers can review and overrule.
- **Four-state participant summary** stored on `participants` (ADR-0012):
  - `none`: no validation rules are enabled, or the participant has no submissions.
  - `passed`: every enabled rule ran and passed (or all failed findings were overruled by an organizer).
  - `unverified`: no active rule failures, but one or more photos lacked the EXIF fields required by enabled EXIF rules, so organizers clearly see that those checks did not run.
  - `flagged`: at least one non-overruled failed finding exists.

### 5. Persistence and organizer re-validation

- `competitions.validation_rules` (`jsonb`, default `[]`) stores the Schema-validated competition rule list.
- `photos.header_hash` (`text`, nullable) stores the prefix SHA-256 hash alongside `etag` and `exif`.
- `validation_findings` stores the current participant findings (`participant_id`, `competition_id`, `rule`, `code`, `severity`, `outcome`, `topic_ids`, `photo_ids`, `details`, `overruled_at`, `overruled_by`). Re-running validation preserves `overruled_at` and `overruled_by` when an identical `(rule, code, photo_ids)` finding remains present.
- Updating `competitions.validation_rules` (or competition/topic windows) re-runs `validatePhotoSet` directly from Postgres-stored `photos` metadata with zero R2 reads.

## Consequences

- Client and server share one EXIF parser and one validation engine, eliminating drift while keeping `exifreader` lazy-loaded on `LivePage`.
- Non-technical participants who upload EXIF-stripped photos are warned without being blocked, while organizers immediately see `unverified` status and which checks could not run.
- Organizer rule changes and overrules re-evaluate in Postgres in milliseconds without reading object storage.
