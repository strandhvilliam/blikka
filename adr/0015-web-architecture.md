# ADR-0015: Web layers, route loading, and ui-sdk conventions

- **Status**: Accepted
- **Area**: Website (`v3/web`)
- **Date**: 2026-11-29

## Context

ADR-0002 set the boundary between `v3/web` and `v3/server`: Start renders pages, the API owns data, and generated OpenAPI types (`api.gen.ts`) are all they share. As features grew, patterns inside `v3/web` drifted apart:

- `lib/` imported from `features/` and `components/`, `api/` exported feature-specific React hooks, and sibling features imported straight out of one another.
- Routes mixed `context.load`, `context.loadFresh`, `prefetchQuery`, `fetchQuery`, and `queryClient.query`, while `context.load` used `staleTime: "static"`, which skipped query invalidations in `@tanstack/query-core`.
- Pages hand-rolled lightboxes, progress bars, keyboard listeners, ghost buttons, and per-row dialogs instead of using `@ui-sdk/react` primitives and overlays.
- Non-admin routes split between translated pages (`routes/e/`, `routes/portal/`) and hardcoded English pages (`VotePage`, `BallotView`, `JurorPage`).

We want conventions that stay easy to follow and fail in `bun run check` when code drifts back.

## Decision

### Five downward layers

Modules in `v3/web/src` only import downward:

```text
routes/        Thin TanStack Start route files: search validation, staticData, loaders, heads.
  |
features/      Domain screens and feature-local helpers. No imports from sibling features.
  |
components/    Shared UI compositions, brand chrome, dialogs, and cross-feature widgets.
  |
api/           OpenAPI client, caller, queryOptions, mutationOptions, and route-bound query hooks.
  |
lib/           Pure domain logic, formatters, time zones, shared clock, storage, env, and Sentry.
```

- Shared code moves down to `components/`, `api/`, or `lib/` instead of crossing between sibling folders under `features/`.
- `v3/.oxlintrc.json` enforces these boundaries with `no-restricted-imports`, alongside the ADR-0002 bans on `effect`, `server/` (outside `*.test.ts`), root `@ui-sdk/react`, and `@ui-sdk/core/internal/*`.

### Route loading and layout routes

- Route loaders call `context.load(options)` (which calls `queryClient.query(options)` and respects query invalidations) or `context.loadFresh(options)` (`staleTime: 0`) when auth or onboarding checks must not read cached data.
- Deprecated TanStack Query methods (`prefetchQuery`, `fetchQuery`, `ensureQueryData`) and `window.location.reload()` are forbidden by `tools/oxlint/web-guardrails/index.ts`.
- Preloaded data is read in components with `useSuspenseQuery` or `useSuspenseQueries`. Polling uses dynamic `refetchInterval` callbacks (`(query) => ...`) rather than static numbers computed during render.
- Shared route context, shells, and `staticData` live on layout routes (`routes/e/$slug/route.tsx`, `routes/portal/route.tsx`, `routes/dashboard/$organizationId/route.tsx`). Document surfaces (`staticData: { surface: "muted" }`) and translation flags (`staticData: { translated: true }`) are read once in `routes/__root.tsx`.
- Time-reactive UI reads `useNow()` from `lib/useNow.ts`, which shares one `useSyncExternalStore` timer across the page.

### ui-sdk primitives, overlays, and styling

- Import each primitive from its subpath (`@ui-sdk/react/button`, `@ui-sdk/react/dialog`). Never hand-roll `role="dialog"`, `role="alertdialog"`, `role="listbox"`, `role="menu"`, `role="tablist"`, or `role="progressbar"` in JSX; `web-guardrails` flags them.
- `routes/__root.tsx` mounts `<OverlayHost />` once inside `<Preferences>`. Use `toast` from `@ui-sdk/react/toast` for clipboard confirmations and row-level mutation errors instead of mutating button `aria-label` text or dropping errors silently.
- Lists mount one shared edit dialog and one shared confirmation dialog per list instead of mounting dialog trees inside every row.
- Destructive confirm buttons use labels distinct from their trigger buttons ("Delete forever" vs "Delete event"), and irreversible non-dialog actions carry `data-agent-confirm`.
- Styles split into three ordered layers imported from `src/styles.css`: `styles/tokens.css`, `styles/button.css` + `styles/ui.css` (`layer(components)`), and `styles/setup.css` (`layer(components)`). Ghost buttons use `data-variant="ghost"` rather than utility hacks or Tailwind `!` overrides.

### Translations on all non-admin routes

- Every non-admin route (`routes/e/`, `routes/portal/`, `routes/judge/`) sets `staticData: { translated: true }` and reads strings from Paraglide (`v3/web/messages/en.json` and `sv.json`) and dates through `dateLocales` from `lib/locale.ts`. Dashboard routes remain English only.

### Mocks

- Stand-in photo data and upload delays (`mock:` comments in `ParticipantPhotos`, `ParticipantRail`, `PortalEventPage`, `LiveFocus`, `LiveRoll`) stay clearly marked until storage uploads replace them.

## Consequences

- Layer violations, deprecated query loader calls, full-page reloads, and hand-rolled widget roles fail `bun run check` automatically.
- Moving a component into `components/` is a deliberate step that keeps `features/` small and independent.
- Component tests can exercise shared dialogs, inputs, and agent readiness with `@ui-sdk/react/agent` under `bun run test`.
