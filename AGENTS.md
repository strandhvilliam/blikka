# General

- Never run SST cli commands unless strictly specified by user
- Do not try to build to verify the apps are working
- Only git push to remote when the user asks for it.

## Design invariants in v3/

- **No competition `mode` column.** Express event formats through settings (`topics_in_sequence`, `minutes_per_topic`, topic windows, classes, divisions). Compute topic availability in `availableTopics` rather than branching on format names.
- **Permissions and tenant scope.** Check flat `resource:action` sets in `server/src/permissions/`. Read organization scope from the database row, not client input. Scoped reads return `404` or `[]` for inaccessible rows instead of `403`.
- **Participant auth.** Offer Google and guest registration (`HttpOnly` cookie `blikka_guest_<id>`) on `/e/*`; offer email OTP on `/portal` and `/login`. Every sign-in claims registered guest rows matching the verified email and revokes their guest tokens.
- **Append-only migrations.** Generate every schema change with `bun run db:generate <name>` and apply with `drizzle-kit migrate`. Because deploys migrate before deploying code, split breaking changes across expand, backfill, and contract releases.
- **Chunked exports.** Write manifest pages to R2 and pull with `@blikka/cli` using revocable `blk_exp_` tokens and per-page presigned URLs rather than building server-side ZIPs.

## Naming in v3/

Follows the layout in Effect's LLMS.md.

- An Effect service lives in a PascalCase file named after its class, inside a domain folder: `server/src/db/Db.ts`. Its id is that path, `"blikka/db/Db"`, so an id in a trace leads to its file
- A domain's operations are the exception: the class is `<Domain>Service` in that folder's `service.ts`. `server/src/competitions/service.ts` holds `CompetitionsService`, with the id `"blikka/competitions/CompetitionsService"`
- A service writes out its shape as the second type argument, `Context.Service<TopicsService, { readonly list: ... }>()`, so a reader sees every method with its errors without opening the body. Methods return the schema types (`Topic`, not an inferred row). The implementation is built inline in `static readonly layer = Layer.effect(TopicsService, Effect.gen(...))` and returns `TopicsService.of({ ... })`. Don't use the `make` option
- Every other module is camelCase: `observability.ts`, `web/src/api/authClient.ts`
- Effect UI components are PascalCase (`PhotoGrid.ts`). Logic worth testing moves beside the component as `PhotoGrid.logic.ts`
- Tests sit beside their file as `*.test.ts`
- Reusable effects are `Effect.fn("Service.operation")`, which names their span
- Routes are declared in `web/src/routes/routes.ts` and mounted from `web/src/routes/Shell.ts` and `DashboardContent.ts`. Generated files end in `.gen.ts`

After changing code in v3/, run `bun run format` and then `bun run check` inside `v3/`. A lint error is a rule of this codebase: fix the code. Disable a rule on one line only for a deliberate exception, with the reason after `--`.

Linting runs through `bun run lint` (`effect-tsgo --tsrs-lint oxlint`) using `v3/oxlint.config.ts`, combining vendored `anti-slop` and `anti-slop-effect` rules (`tools/oxlint/anti-slop/`, see its `UPSTREAM.md`), `oxlint-plugin-effect`, `@enfect/oxlint`, and `@effect/tsgo` type-aware Effect rules. They reject `unknown` inputs and returns, `typeof` checks, chained casts, unspanned service operations, and common Effect runtime pitfalls: parse at the boundary instead (with Schema in `server/`). A type assertion that stays needs a `// SAFETY:` comment just before it, stating the invariant that makes it hold.

## UI in v3/

Before building or changing UI, read `DESIGN.md`.

Code in `v3/web/src` follows five downward layers (`lib` -> `api` -> `components` -> `features` -> `routes`) enforced in `v3/oxlint.config.ts` and `v3/tools/oxlint/web-guardrails/index.ts`.

`v3/web` builds its UI with Effect UI (`effect/ui`, `effect/ui/html`, `effect/ui/kit`) and styles it with Tailwind plus the stylesheets under `v3/web/src/styles/` (`tokens.css`, `ui-sdk.css`, `button.css`, `ui.css`, `setup.css`, `landing.css`). Routes are defined in `v3/web/src/routes/routes.ts` and mounted from `v3/web/src/routes/Shell.ts`; data flows through `Query.Service` and `Command.Service` modules in `v3/web/src/api/`.

All non-admin pages (`/e/*`, `/portal/*`, `/judge/*`) are in English and Swedish, marked translated in `isTranslatedRoute` (`v3/web/src/routes/routes.ts`), and put every string in both `v3/web/messages/en.json` and `sv.json`, keyed by feature (`live_continue`), called as `m.live_continue()` from `@/paraglide/messages.js`.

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
- `v3` runs Effect 4 (`4.2.1` in `v3/package.json`). APIs changed between Effect 3 and 4, so look unfamiliar ones up in the vendored source instead of recalling them
- All `effect` and `@effect/*` versions come from `workspaces.catalog` in the root package.json. Never pin an Effect version inside a workspace package. Move every `@effect/*` package together and keep `overrides.effect` in sync
- The vendored checkout tracks `main` and is usually ahead of the pinned version. When the two disagree, the installed version is what runs

#### Upgrading Effect

- Typecheck before running tests. `bunx tsc --noEmit -p <dir>` over the workspace packages is the fastest way to find a bump's breakage, and unlike tests it covers untested code paths. Renamed and removed APIs surface as TS2339/TS2551
- Then run `bun run test` to confirm behaviour
- Capture both on the current version first. This workspace has pre-existing type errors and failing tests, so the bar is "no new failures", not "zero failures"
- Read `.repos/effect/packages/effect/CHANGELOG.md` between the two versions for the breaking-change entries
- Verify semantics, not just names, when an API is replaced. `Schedule.both(a, b)` became `Schedule.max([a, b])`, whose name suggests it only picks the slowest delay. It also stops as soon as any schedule finishes, which is what keeps a `Schedule.recurs(n)` bounding a retry - had it not, every retry loop using it would have become unbounded in production. Confirm behaviour like this in the vendored source before swapping
