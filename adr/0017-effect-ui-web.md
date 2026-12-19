# ADR-0017: Effect UI for the v3 website

- **Status**: Accepted
- **Area**: Website (`v3/web`)
- **Date**: 2026-12-14
- **Amends**: ADR-0002 (lifts the `effect` import ban in `v3/web`), ADR-0015 (replaces React, TanStack Start/Router/Query, and `@ui-sdk/react` with Effect UI while keeping the five downward layers and visual system)

## Context

`v3/server` is built on Effect 4, while `v3/web` previously used React, TanStack Start, TanStack Router, TanStack Query, `@ui-sdk/react`, and `@xstate/store`. With `effect@4.2.1`, Effect ships `effect/ui`, `effect/ui/html`, `effect/ui/kit`, and `effect/ui/html/testing`, providing typed components, schema-backed state and messages, queries and commands with tag-based invalidation, typed routing, headless accessible widgets, server rendering with state hydration, and Effect-native component tests without a React runtime or separate state libraries.

We want `v3/web` to run on Effect UI while keeping the exact visual design, CSS tokens, animations, translations, Cloudflare Workers deployment via Alchemy, and strict boundary between `v3/web` and `v3/server`.

## Decision

### Runtime, routing, and SSR on Cloudflare Workers

- `v3/web` uses `effect/ui`, `effect/ui/html`, and `effect/ui/kit` from the workspace `effect` catalog (`4.2.1`). React, TanStack Start/Router/Query, `@ui-sdk/*`, `@xstate/*`, `@tabler/icons-react`, `qrcode.react`, and `@sentry/react` are removed.
- All 25 routes are declared in `web/src/routes/routes.ts` as a single `AppRoute = Route.union(...)` with `AppNavigation = Router.navigation(AppRoute)`.
- `web/src/routes/Shell.ts` renders the root `BlikkaShell` component, wraps it with headless Effect UI `Shared` providers (`NowProvider` and `ColorSchemeProvider`), lazy-splits route pages with `Component.lazy`, manages session checks and auth redirects, sets document `lang`, `data-surface`, and `Head.title` via `HtmlHead`, mounts `ToastProvider` and `ToasterRelay`, and delegates authenticated dashboard routes to `OrganizationLayout` and `web/src/routes/DashboardContent.ts`.
- `web/src/server.ts` is the Cloudflare Worker entry point configured on `Cloudflare.Website.Vite` (`main: "src/server.ts"` in `v3/alchemy.run.ts`, with an `API` Service Binding to the API Worker). Each request runs inside `paraglideMiddleware` and `Sentry.withSentry`, delegates to `handleServerRequest` (`web/src/routes/serverHandler.ts`) for HTTP `302` redirects, `404` status codes, `Set-Cookie` forwarding, and `Cache-Control`, and renders `Shell` through `HtmlServer.renderToHtml` with `Router.static` and per-request `ApiClient.layerServer` (deduplicating GET calls). Vite injects client stylesheet and script asset URLs through the `virtual:blikka-assets` plugin in `web/vite.config.ts`.
- `web/src/client.ts` initializes `@sentry/browser` and hydrates `#app` with `HtmlHydrate.hydrate` over `BrowserRouter.layer` and `ApiClient.layerBrowser()`.

### Data boundary and layers

- The ADR-0002 boundary between `v3/web` and `v3/server` stays intact: `v3/web` never imports `@blikka/server` in production code, and talks to the API exclusively through `openapi-fetch` and generated `web/src/api.gen.ts`.
- `web/src/api/` exposes Effect UI `Query.Service` and `Command.Service` modules with `Query.tag` invalidation, merged into `ApiLayers` (`web/src/api/layers.ts`).
- The five downward layers from ADR-0015 (`lib` -> `api` -> `components` -> `features` -> `routes`) remain enforced by `v3/oxlint.config.ts`. The full Effect lint suite (ADR-0021) applies across `v3/web` as well as `v3/server`.

### Styling, primitives, and animations

- All existing stylesheets (`tokens.css`, `button.css`, `ui.css`, `setup.css`, `landing.css`) stay unchanged. The base component styles previously imported from `@ui-sdk/core/dist/web.css` are vendored into `web/src/styles/ui-sdk.css` and imported in `layer(components)` from `web/src/styles.css`.
- Headless primitives (`Dialog`, `AlertDialog`, `Drawer`, `Menu`, `Popover`, `Select`, `Switch`, `Collapsible`, `SortableList`, `ToastProvider`) come from `effect/ui/kit` and bind the same `data-slot`, `data-variant`, `data-starting-style`, `data-ending-style`, and `--transform-origin` attributes so existing CSS styling and transitions behave identically.
- Imperative browser integrations (the setup completion curtain Web Animation in `SetupFrame.ts`, `@tanstack/charts/dom` in `UploadPaceChart.ts`, keyboard shortcuts via `HtmlSubscription.keySequences`, and `localStorage` hydration) use Effect UI `Mount` and `Subscription` primitives.
- Icons used by the app are rendered directly as typed Effect UI SVG helpers in `web/src/components/icons.ts`, and QR codes are rendered with `uqr` in `web/src/components/QrCode.ts`.

### Testing

- Pure logic tests stay beside their modules (`*.test.ts`).
- Component and SSR tests use `HtmlScene`, `HtmlPlay` with `TestHost.layer()`, and `HtmlServer.renderToHtml` under `bun test` (with `happy-dom` only where hydration or browser DOM APIs are exercised).

## Consequences

- `v3/web` and `v3/server` share one Effect 4 mental model, error typing, and Effect lint set (ADR-0021) while keeping their runtime and deployment boundary clean.
- Component service requirements (`Query`, `Command`, `Router`, `AtomRegistry`) are checked statically all the way to `client.ts` and `server.ts`.
- Adding a new route updates `AppRoute` in `routes/routes.ts` and its branch in `Shell.ts` or `DashboardContent.ts`.
