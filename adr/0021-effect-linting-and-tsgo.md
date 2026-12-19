# ADR-0021: Effect linting stack with vendored anti-slop, Effect runtime plugins, and `@effect/tsgo`

- **Status**: Accepted
- **Area**: Tooling and Effect code quality (`v3`)
- **Date**: 2026-12-19
- **Extends**: ADR-0015, ADR-0017, ADR-0018, ADR-0019

## Context

`v3` runs Effect `4.2.1` across `server/`, `web/` (Effect UI), and `packages/photos/`. Our initial vendored `anti-slop` copy from `dmmulroy/anti-slop` enforced only 5 Effect AST rules (tag handling and `Match`), leaving common Effect mistakes unchecked: unbounded retries and concurrency, throwing inside `Effect.gen` / `Effect.fn`, silent `Effect.catch(() => Effect.void)`, chained `Effect.provide` calls, `Layer.mergeAll` dependency cycles, `Effect.runSync` inside Effect generators, unredacted secret config, and missing operation spans.

`K-Mistele/anti-slop` expands Effect linting across vendored AST rules, `oxlint-plugin-effect`, `@enfect/oxlint`, `@effect/tsgo`, and LLM-judged Jev rules. We want the deterministic AST and type-aware Effect rules without paid model checks (no Jev or diff rules) and without rules that conflict with Blikka's documented conventions.

## Decision

### 1. Migrate to `v3/oxlint.config.ts` and run via `effect-tsgo --tsrs-lint`

- Replace `v3/.oxlintrc.json` with `v3/oxlint.config.ts` so Oxlint can import `@effect/tsgo/oxlint-presets` directly.
- Pin `oxlint` and `@oxlint/plugins` together at `1.96.0`, alongside `@effect/tsgo@0.74.4`, `tsrs@7.1.0-beta.tsrs8`, `oxlint-plugin-effect@0.32.4`, and `@enfect/oxlint@0.10.1`.
- Add `{ "name": "@effect/language-service", "diagnostics": false }` to `v3/tsconfig.json`.
- Run `bun --bun effect-tsgo --tsrs-lint oxlint` in `v3/package.json` (`lint` and `check`) and in `lefthook.yml` pre-commit. Keep the four `tsc -p` checks in `bun run check` so every workspace tsconfig (`.`, `packages/photos`, `server`, `web`) continues to typecheck independently.

### 2. Four deterministic Effect rule layers

1. **Vendored `anti-slop` + `anti-slop-effect`** (`v3/tools/oxlint/anti-slop/`, preserving our local performance patches documented in `UPSTREAM.md`):
   - Added `no-manual-tagged-type`, `no-ordie-in-service-construction`, `no-service-parameters`, `no-static-effect-service-forwarders`, `no-unbounded-retry` (Effect 4.1+ `Schedule.upTo` / `Schedule.max` aware), `prefer-tagged-error-handling`, `prefer-yield-service`, `require-cause-when-narrowing`, `require-operation-span`, `throw-in-effect-gen`, plus `anti-slop/no-reprovide-ambient-service` and `anti-slop/no-instanceof`.
   - Adapted `require-operation-span.ts` to inspect inline `Effect.gen(...)` bodies inside `static readonly layer = Layer.effect(Service, ...)` and `Layer.scoped(...)`, enforcing Blikka's `AGENTS.md` service convention (`Effect.fn("Service.operation")`).
2. **`oxlint-plugin-effect`** (`cevr/effect-oxlint`, 11 curated rules): `noAliasTestLayer`, `noEagerAcquire`, `noManagedRuntimeInEffect`, `noPerCallCacheConstruction`, `noPointFreeLog`, `noRunCollectOnUnboundedStream`, `noSilentCatchAll`, `noUnboundedConcurrency`, `requireSuppressionReason`, `requireForceKillAfter`, and `noDynamicImports`.
3. **`@enfect/oxlint`** (`mpsuesser/enfect`, 10 curated rules): `effect-promise-vs-trypromise`, `prefer-redacted-config`, `avoid-option-getorthrow`, `effect-run-in-body`, `no-cause-in-http-response`, `no-effect-ignore-then-as`, `avoid-expect-in-if`, `yield-in-for-loop` (`warn`), `prefer-duration-constructors`, and `avoid-mutable-state`.
4. **`@effect/tsgo`** (`presets.strict` plus `any-unknown-in-error-context`, `unsafe-effect-type-assertion`, `effect-try-without-catch`, `strict-effect-provide`, `missing-concurrency-option`, `missing-effect-service-dependency`, `prefer-schema-tagged-error`, `service-not-as-class`, and `nested-effect-gen-yield`).

### 3. Deliberate exclusions and scoping

- **No Jev or LLM diff rules**: every check stays deterministic, local, and fast.
- **No `require-service-make-layer`**: Blikka's `AGENTS.md` convention defines services inline in `static readonly layer = Layer.effect(...)` without `make`.
- **No `no-test-code-in-src`**: Blikka colocates `*.test.ts` files beside source modules.
- **No `enfect/prefer-option-over-null`**: `v3` uses `| null` intentionally across Drizzle rows, OpenAPI contracts, storage results, and DOM APIs.
- **No `effecttsgo/experimental-api-usage` or `unstable-api-usage`**: Effect `4.2.1` marks `effect/ui` (`@experimental`) and `effect/http` / `effect/http-api` (`@unstable`).
- **No `effecttsgo/schema-class-missing-brand`**: `Schema.TaggedError` already carries a unique literal `_tag` and `no-manual-tagged-construction` prevents plain object construction.
- **Scoped overrides**:
  - `anti-slop/no-instanceof` runs only on `server/src/**` and `packages/**` because `web/src/**` uses DOM narrowing (`instanceof HTMLElement`).
  - `effecttsgo/schema-number` stays `error` in `server/` and `packages/` (`Schema.Finite`) and `off` in `web/src/**` (`effect/ui` component props use `Schema.Number`).
  - `enfect/effect-run-in-body` and `effecttsgo/strict-effect-provide` are off in test files, test helpers (`server/src/db/testDb.ts`, `server/src/kit/property.ts`), and explicit entrypoints (`server/src/api.ts`, `web/src/client.ts`, `web/src/routes/serverHandler.ts`, `scripts/**`, `server/scripts/**`).
  - `anti-slop-effect/throw-in-effect-gen`, `anti-slop-effect/no-service-parameters`, `effect/noUnboundedConcurrency`, `enfect/effect-promise-vs-trypromise`, and `enfect/avoid-option-getorthrow` are off in tests and test helpers.

## Consequences

- `bun run check` runs 280 AST and type-aware Effect rules across `v3/` in ~2 seconds with zero network calls.
- Any one-line exception requires a reason after `--`, enforced by `effect/requireSuppressionReason`.
- Upgrading `oxlint` requires keeping `@oxlint/plugins` at the exact same version and within the range supported by `@effect/tsgo`.
