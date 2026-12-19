# ADR-0018: Config schema, server lint fences, bundle budgets, property tests, and upload stream in v3

- **Status**: Accepted
- **Area**: Tooling, architecture guardrails, and client uploads (`v3`)
- **Date**: 2026-12-16
- **Extends**: ADR-0002, ADR-0005, ADR-0015, ADR-0017

## Context

`v3/` already runs Effect 4, Alchemy v2 on Cloudflare Workers, Effect UI on the frontend, and strict Oxlint boundaries in `v3/web/src/`. Comparing `v3/` against the Rat Stack reference architecture highlighted five specific gaps that were cheap to close without changing the two-package layout from ADR-0005:

1. Environment variables were documented only in `v3/README.md` and read ad hoc via Effect `Config`, with `.env` sitting in plaintext next to the codebase and `.env.prod` validated only after a failed deploy.
2. `v3/web/src/` enforced five downward import layers in Oxlint, while `v3/server/src/` had only the `@sentry/cloudflare` restriction; `server/src/participants/schemas.ts` already pulled `drizzle-orm` transitively through `server/src/kit/sorting.ts`. No git hooks ran formatting, linting, or secret scanning locally.
3. Cold-load size on mobile data is an explicit requirement from ADR-0002, yet nothing failed a build if an import inflated the client entry chunk or lazy participant routes.
4. Pure server domain functions (`rank`, `checkVote`, `inspectPhoto`, `pagination`, `sorting`) relied solely on hand-picked example tests despite already having Effect Schemas.
5. `web/src/api/uploads.ts` orchestrated a multi-stage batch pipeline (local validation, `prepare`, concurrent presigned R2 uploads, `commit`, partial failures, and interruption) without an injectable transfer service, typed `ApiError` stream failures, or unit tests.

## Decision

### 1. Varlock `.env.schema` for stage-aware config validation

- Commit `v3/.env.schema` (un-ignored via `!.env.schema` in `v3/.gitignore`) as the single manifest of every `v3` environment variable (`APP_ENV`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `WEBSITE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `AXIOM_TOKEN`, `AXIOM_ORG_ID`).
- Mark Google OAuth credentials `@required=forEnv(preview, prod)` to mirror `AuthConfig` in `server/src/auth/Auth.ts`, and mark every secret `@sensitive` so `varlock load` and `varlock load --agent` redact values.
- Gate `scripts/up.ts`, `bun run deploy`, and `bun run deploy:prod` on `varlock load`, and expose `bun run env:check` and `bun run env:scan`.

### 2. Server-side Oxlint layer fences and Lefthook

- Split Drizzle ordering out of `server/src/kit/sorting.ts` into `server/src/db/sorting.ts` so `kit/` and `schemas.ts` have zero dependency on `drizzle-orm`.
- Add `no-restricted-imports` overrides in `v3/oxlint.config.ts` (originally `v3/.oxlintrc.json`, migrated in ADR-0021) for `server/src/`:
  - `schemas.ts` and `kit/**` cannot import `drizzle-orm`, `pg`, `better-auth`, Alchemy, `../db/*`, endpoints, handlers, services, or `api.ts`.
  - `endpoints.ts` cannot import services, `../db/*`, `drizzle-orm`, `pg`, `better-auth`, `../auth/Auth.ts`, Alchemy, handlers, or `api.ts`.
  - Domain services and repositories cannot import Alchemy, `../api.ts`, `../handlers.ts`, `**/endpoints.ts`, or `../observability.ts`.
- Add `lefthook.yml` at the repository root scoped with `root: v3/`: pre-commit runs `oxfmt --check`, `effect-tsgo --tsrs-lint oxlint`, and `varlock scan --staged`; pre-push runs `bun run check`. Expose `bun run hooks:install`.

### 3. Gzip bundle-size budgets

- Define explicit gzip byte ceilings in `v3/scripts/bundleBudget.ts` calibrated against the production Effect UI build (`client entry JS` 250 kB, `client entry CSS` 50 kB, `EventPage` 65 kB, `EntryPage` 90 kB, `LivePage` 180 kB, `DashboardContent` 220 kB, `server worker JS` 250 kB).
- Enforce the client budgets automatically during production Vite builds via `blikkaBundleBudgetPlugin` in `v3/web/vite.config.ts`, and expose `bun run check:bundle` (`v3/scripts/check-bundle.ts`) for on-demand inspection.

### 4. Schema-driven property tests with `effect/Arbitrary`

- Add `server/src/kit/property.ts` wrapping Effect 4's built-in `effect/Arbitrary` (`Arbitrary.schema`, `Arbitrary.checkEffect`, `Arbitrary.formatCheckFailure`) with deterministic seeds.
- Add property tests beside `server/src/rounds/rank.ts`, `server/src/ballots/checkVote.ts`, `server/src/kit/pagination.ts`, `server/src/kit/sorting.ts`, and `packages/photos/src/validate.test.ts` (photo inspection moved into `@blikka/photos` in ADR-0019).

### 5. Streaming Effect UI `Command.Service` for the upload batch pipeline

- Keep the upload pipeline on plain Effect and Effect UI (ADR-0017) without introducing XState. The batch workflow is a linear async pipeline (`validate` -> `prepare` -> concurrent R2 puts -> `commit`) with no mid-flight interactive transitions; Effect's scoped interruption already aborts in-flight XHR transfers cleanly via `attemptPut`'s finalizer.
- Structure `web/src/api/uploads.ts` around traced `Effect.fn` steps (`uploads.prepareBatch`, `uploads.transferSlot`, `uploads.commitBatch`, `uploads.runBatch`), an injectable `UploadTransfer` service for deterministic unit tests without XHR mocks, and `Stream.callback` emitting `UploadEvent` values while propagating `ApiError` through the stream's typed error channel.
- Expose `UploadBatch` as a streaming Effect UI `Command.Service` with `error: ApiError`, `mode: "queue"`, `group: ["participantId"]`, and `invalidates: () => [LiveTopicsTag]`, consumed with `Command.match` in `LiveFocus` and `LiveRoll`.
- Keep `web/src/api/uploads.ts` imported only inside the lazy `LivePage` chunk so the client entry bundle and QR landing routes incur zero upload bytes.

## Consequences

- Missing or malformed stage config fails before migrations or deploys run, and agents can inspect `.env.schema` or `varlock load --agent` without seeing plaintext secrets.
- Server schema, endpoint, and service boundaries fail `bun run check` automatically on drift.
- Production web builds fail immediately if client entry or key route chunks cross their gzip ceilings.
- Pure domain invariants are checked across randomized Schema-valid inputs in milliseconds under `bun test`.
- Upload batch progress, partial rejections, typed `ApiError` failures, and scoped interruption are unit-tested in `web/src/api/uploads.test.ts` with zero extra runtime dependencies.
