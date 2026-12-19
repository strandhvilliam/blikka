# ADR-0015: Web layers, routing, and UI conventions

- **Status**: Accepted (updated for Effect UI in ADR-0017 and Effect linting in ADR-0021)
- **Area**: Website (`v3/web`)
- **Date**: 2026-11-29

## Context

ADR-0002 set the boundary between `v3/web` and `v3/server`: the website renders pages, the API owns data, and generated OpenAPI types (`api.gen.ts`) plus pure `@blikka/photos` helpers (ADR-0019) are all they share. As features grew, patterns inside `v3/web` drifted apart:

- `lib/` imported from `features/` and `components/`, `api/` leaked feature-specific UI state, and sibling features imported straight out of one another.
- Pages hand-rolled lightboxes, progress bars, keyboard listeners, ghost buttons, and per-row dialogs instead of using shared headless primitives and overlays.
- Non-admin routes split between translated pages (`/e/*`, `/portal/*`) and hardcoded English pages (`VotePage`, `BallotView`, `JurorPage`).

We want conventions that stay easy to follow and fail in `bun run check` when code drifts back.

## Decision

### Five downward layers

Modules in `v3/web/src` only import downward:

```text
routes/        Route definitions (routes.ts), root shell (Shell.ts), dashboard shell, and SSR handler.
  |
features/      Domain screens and feature-local helpers. No imports from sibling features.
  |
components/    Shared UI compositions, brand chrome, dialogs, and cross-feature widgets.
  |
api/           ApiClient, caller, Query.Service and Command.Service modules, and ApiLayers.
  |
lib/           Pure domain logic, formatters, time zones, storage, env, EXIF, and thumbnails.
```

- Shared code moves down to `components/`, `api/`, or `lib/` instead of crossing between sibling folders under `features/`.
- `v3/oxlint.config.ts` enforces these boundaries with `no-restricted-imports`, alongside the ADR-0002 ban on importing `@blikka/server` outside `*.test.ts`.

### Routing, data loading, and shared providers

- All routes live in `web/src/routes/routes.ts` (`AppRoute`) and mount through `web/src/routes/Shell.ts` and `web/src/routes/DashboardContent.ts` using named lazy loaders (`Component.lazy`).
- Data flows through Effect UI `Query.Service` and `Command.Service` modules in `web/src/api/` with `Query.tag` invalidation. Calling `window.location.reload()` is forbidden by `v3/tools/oxlint/web-guardrails/index.ts`.
- Document surfaces (`isMutedSurfaceRoute`), translation flags (`isTranslatedRoute`), head titles (`HtmlHead`), `NowProvider`, `ColorSchemeProvider`, and `ToastProvider` + `ToasterRelay` are wired once in `Shell.ts`.
- Time-reactive UI subscribes to `NowProvider` (`web/src/components/AppProviders.ts`) instead of creating per-component timers.

### UI primitives, overlays, and styling

- Headless widgets (`Dialog`, `AlertDialog`, `Drawer`, `Menu`, `Popover`, `Select`, `Switch`, `Collapsible`, `SortableList`, `ToastProvider`) come from `effect/ui/kit` (ADR-0017) and keep the `data-slot`, `data-variant`, `data-starting-style`, `data-ending-style`, and `--transform-origin` styling hooks.
- Use `ToastProvider` / `Toaster` (and `web/src/components/ui/toast.ts`) for clipboard confirmations and row-level mutation errors instead of mutating button `aria-label` text or dropping errors silently.
- Lists mount one shared edit dialog and one shared confirmation dialog per list instead of mounting dialog trees inside every row.
- Destructive confirm buttons use labels distinct from their trigger buttons ("Delete forever" vs "Delete event"), and irreversible non-dialog actions carry `data-agent-confirm`.
- Styles split into ordered layers imported from `web/src/styles.css`: `styles/tokens.css`, `styles/ui-sdk.css` + `styles/button.css` + `styles/ui.css` (`layer(components)`), and `styles/setup.css` (`layer(components)`). Ghost buttons use `data-variant="ghost"` rather than utility hacks or Tailwind `!` overrides.

### Translations on all non-admin routes

- Every non-admin route (`/e/*`, `/portal/*`, `/judge/*`) is marked translated in `isTranslatedRoute` (`web/src/routes/routes.ts`), reads strings from Paraglide (`v3/web/messages/en.json` and `sv.json`), and formats dates through `dateLocales` in `web/src/lib/locale.ts`. Dashboard routes remain English only.

### Mocks

- Stand-in photo data (such as `mock:` comments in `JurorDetailPage`) stays clearly marked until real assets replace it.

## Consequences

- Layer violations and full-page reloads fail `bun run check` automatically.
- Moving a component into `components/` is a deliberate step that keeps `features/` small and independent.
- Component and SSR tests run under `bun test` with `HtmlScene`, `HtmlPlay`, and `HtmlServer.renderToHtml`.
