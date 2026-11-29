# General

- Never run SST cli commands unless strictly specified by user
- Do not try to build to verify the apps are working
- Do not run dev server to verify implementation
- Do not run drizzle-kit or any other db cli tool. This should be done manually
- Only git push to remote when the user asks for it.

## Architecture decisions

Decisions live in `adr/` as numbered files (`0001-roles-and-permissions.md`). Read the ones that touch your change before starting. Write a new one, with the next number, when a change makes a decision worth explaining later.

## Naming in v3/

Follows the layout in Effect's LLMS.md.

- An Effect service lives in a PascalCase file named after its class, inside a domain folder: `server/src/db/Db.ts`. Its id is that path, `"blikka/db/Db"`, so an id in a trace leads to its file
- A domain's operations are the exception: the class is `<Domain>Service` in that folder's `service.ts`. `server/src/competitions/service.ts` holds `CompetitionsService`, with the id `"blikka/competitions/CompetitionsService"`
- A service writes out its shape as the second type argument, `Context.Service<TopicsService, { readonly list: ... }>()`, so a reader sees every method with its errors without opening the body. Methods return the schema types (`Topic`, not an inferred row). The implementation is built inline in `static readonly layer = Layer.effect(TopicsService, Effect.gen(...))` and returns `TopicsService.of({ ... })`. Don't use the `make` option
- Every other module is camelCase: `observability.ts`, `web/src/api/authClient.ts`
- React components are PascalCase (`PhotoGrid.tsx`). Logic worth testing moves beside the component as `PhotoGrid.logic.ts`
- Tests sit beside their file as `*.test.ts`
- Reusable effects are `Effect.fn("Service.operation")`, which names their span
- Route files are named by their URL, as TanStack Router reads them (`routes/login.tsx`, `routes/__root.tsx`), and generated files end in `.gen.ts`

After changing code in v3/, run `bun run format` and then `bun run check` inside `v3/`. A lint error is a rule of this codebase: fix the code. Disable a rule on one line only for a deliberate exception, with the reason after `--`.

The anti-slop rules (`tools/oxlint/anti-slop/`, vendored, see its `UPSTREAM.md`) reject `unknown` inputs and returns, `typeof` checks and chained casts: parse at the boundary instead (with Schema in `server/`). A type assertion that stays needs a `// SAFETY:` comment just before it, stating the invariant that makes it hold.

## UI in v3/

Read `adr/0015-web-architecture.md` before changing `v3/web`. Code in `v3/web/src` follows five downward layers (`lib` -> `api` -> `components` -> `features` -> `routes`) enforced in `v3/.oxlintrc.json` and `v3/tools/oxlint/web-guardrails/index.ts`. Route loaders go through `context.load` or `context.loadFresh`, and pages read preloaded queries with `useSuspenseQuery`.

`v3/web` builds its UI with ui-sdk (`@ui-sdk/react`, `@ui-sdk/core`). Before using ui-sdk, follow the `ui-sdk` skill if it's installed, and read `v3/web/node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, also search `v3/web/node_modules/@ui-sdk/react/docs/core.md` by heading, and read `rendering.md` next to it.

All non-admin pages (`routes/e/`, `routes/portal/`, `routes/judge/`) are in English and Swedish, set `staticData: { translated: true }`, and put every string in both `v3/web/messages/en.json` and `sv.json`, keyed by feature (`live_continue`), called as `m.live_continue()` from `@/paraglide/messages.js`. See `adr/0013-website-translations.md`.

## Vendored Repositories

This project vendors external repositories under @.repos/

- Use vendored repositories as read-only reference material when working with related libraries
- Prefer examples and patterns from the vendored source code over generated guesses or web search results
- Do not edit files under @.repos/ unless explicitly asked
- Do not import from @.repos/ - application code should continue importing from normal package dependencies
- @.repos/ is gitignored and provisioned by `scripts/prepare-effect.sh`, which `bun install` runs. If a checkout is missing, run `bun install` rather than cloning by hand

### Effect

When writing Effect code, inspect @.repos/effect/ for examples of idiomatic usage, tests, module structure, and API design. Treat it as the source of truth for Effect patterns.

Always read @.repos/effect/LLMS.md before writing any Effect code.

- If an `effect-ts` skill is available, invoke it before non-trivial Effect work. It is not part of this repo, so do not assume it exists
- Effect is on a v4 beta. APIs get renamed and removed between releases, so look unfamiliar ones up in the vendored source instead of recalling them
- All `effect` and `@effect/*` versions come from `workspaces.catalog` in the root package.json. Never pin an Effect version inside a workspace package. Move every `@effect/*` package together and keep `overrides.effect` in sync
- The vendored checkout tracks `main` and is usually ahead of the pinned version. When the two disagree, the installed version is what runs

#### Upgrading Effect

- Typecheck before running tests. `bunx tsc --noEmit -p <dir>` over the workspace packages is the fastest way to find a bump's breakage, and unlike tests it covers untested code paths. Renamed and removed APIs surface as TS2339/TS2551
- Then run `bun run test` to confirm behaviour
- Capture both on the current version first. This workspace has pre-existing type errors and failing tests, so the bar is "no new failures", not "zero failures"
- Read `.repos/effect/packages/effect/CHANGELOG.md` between the two versions for the breaking-change entries
- Verify semantics, not just names, when an API is replaced. `Schedule.both(a, b)` became `Schedule.max([a, b])`, whose name suggests it only picks the slowest delay. It also stops as soon as any schedule finishes, which is what keeps a `Schedule.recurs(n)` bounding a retry - had it not, every retry loop using it would have become unbounded in production. Confirm behaviour like this in the vendored source before swapping
