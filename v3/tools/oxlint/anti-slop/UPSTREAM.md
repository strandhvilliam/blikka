# Upstream

- Source: https://github.com/dmmulroy/anti-slop
- Commit: 13909c9 (`src/`, without its `*.test.ts` files), copied on 2026-11-15 by the `install-anti-slop` skill, whose bundled assets match that commit
- Installed plugins: `./index.ts` as `anti-slop`, `./effect/index.ts` as `anti-slop-effect`, registered in `v3/.oxlintrc.json`
- Plugin source: patched locally for lint performance:
  - `rules/no-widen-then-assert.ts`: lazily read `context.sourceCode.scopeManager.scopes` only when checking an identifier assertion instead of eagerly in `Program()`.
  - `rules/require-readable-spacing.ts`: replace the three esquery `{ selector }` rules with custom `NodeTestObject` matchers.
  - `vendor/eslint-stylistic/padding-line-between-statements.ts`: hoist `VERIFY_PARENT_TYPES` to a `Set` and skip `getPaddingLineSequences()` when `type === PaddingTypes.any`.
  - `shared/type-alias-resolution.ts`: skip leaf and type-only AST subtrees in `collectTypeBindings` and record whether the file declares any `TSTypePredicate`.
  - `rules/no-known-value-widening.ts`: skip `CallExpression` predicate lookup when the file has no `TSTypePredicate`.
  - `rules/no-module-mocking.ts`: check the method name against `moduleMockMethods` before calling `isTestFrameworkObject` (avoids building `scopeManager` on non-mock calls).

Deviations in `v3/.oxlintrc.json`:

- The `anti-slop-effect` rules are off for `web/**`: the website doesn't depend on `effect`.
