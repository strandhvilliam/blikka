# Upstream

- Base source: https://github.com/dmmulroy/anti-slop
  - Commit: `13909c9` (`src/`, without its `*.test.ts` files), copied on 2026-11-15 by the `install-anti-slop` skill
- Effect rule additions: https://github.com/K-Mistele/anti-slop
  - Commit: `82550e3` (`src/effect/rules/*`, `src/effect/shared/*`, `src/rules/no-reprovide-ambient-service.ts`, `src/rules/no-instanceof.ts`, `src/shared/scope.ts`), copied on 2026-12-19
  - Skipped `require-service-make-layer` (conflicts with Blikka's `static readonly layer = Layer.effect(...)` convention), `no-test-code-in-src` (conflicts with colocated `*.test.ts`), `stream-large-files`, and Jev rules
- Installed plugins: `./index.ts` as `anti-slop`, `./effect/index.ts` as `anti-slop-effect`, registered in `v3/oxlint.config.ts`
- Plugin source local patches:
  - `rules/no-widen-then-assert.ts`: lazily read `context.sourceCode.scopeManager.scopes` only when checking an identifier assertion instead of eagerly in `Program()`.
  - `rules/require-readable-spacing.ts`: replace the three esquery `{ selector }` rules with custom `NodeTestObject` matchers.
  - `vendor/eslint-stylistic/padding-line-between-statements.ts`: hoist `VERIFY_PARENT_TYPES` to a `Set` and skip `getPaddingLineSequences()` when `type === PaddingTypes.any`.
  - `shared/type-alias-resolution.ts`: skip leaf and type-only AST subtrees in `collectTypeBindings` and record whether the file declares any `TSTypePredicate`.
  - `rules/no-known-value-widening.ts`: skip `CallExpression` predicate lookup when the file has no `TSTypePredicate`.
  - `rules/no-module-mocking.ts`: check the method name against `moduleMockMethods` before calling `isTestFrameworkObject` (avoids building `scopeManager` on non-mock calls).
  - `effect/rules/require-operation-span.ts`: also inspect inline `Effect.gen(...)` bodies inside `static readonly layer = Layer.effect(Service, ...)` / `Layer.scoped(...)` to match Blikka's service convention.

Deviations in `v3/oxlint.config.ts`:

- `anti-slop/no-instanceof` is enabled for `server/src/**` and `packages/**` only (web code uses DOM `instanceof HTMLElement` checks).
