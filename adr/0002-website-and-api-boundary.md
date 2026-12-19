# ADR-0002: The website renders pages, the API owns data, and a typed contract is all they share

- **Status**: Accepted (amended by ADR-0017 and ADR-0019)
- **Area**: Website and API (`v3`)
- **Date**: 2026-11-09

> **Amendments**: ADR-0017 replaced TanStack Start, TanStack Router, TanStack Query, and React with Effect UI (`effect/ui`, `effect/ui/html`, `effect/ui/kit`), lifting the ban on `effect` in `v3/web` and wiring a Cloudflare Service Binding (`API`) in `v3/alchemy.run.ts`. ADR-0019 added `@blikka/photos` (`v3/packages/photos`) for shared pure EXIF inspection and validation. The core boundary below still holds: two Workers, zero imports from `@blikka/server` in `v3/web`, and a generated OpenAPI contract (`v3/web/src/api.gen.ts`).

## Context

v3 runs two Workers: the Api (`server/src/api.ts`, Effect) and the website (`web/src`, TanStack
Start). We keep Start for server-side rendering. A participant scanning a QR code on a phone over
mobile data should see the upload page in the first response, not after the HTML, the JS and an
API call have each made a round trip. Of the comparable apps we looked at, Hi.Events
(separate Laravel API, React SSR server it wrote itself) and Polar (FastAPI, Next.js) do the
same, and Immich (NestJS, SvelteKit as a pure SPA) only injects Open Graph tags for shared links.

Start can also be a backend: server functions (`createServerFn`) are an RPC layer only the
website can call. If data goes through them, the website ends up with a private API next to the
real one, and a future client (a mobile app, a partner integration, a script) gets a second-class
API. The old app's tRPC routers had the same problem: only TypeScript clients could use them
comfortably.

Two things already go against this and are cheap to fix now, while there are only two routes:

- `getSession` (`web/src/api/session.ts`) is a server function. After the first load, every
  navigation goes browser → website Worker → Api, and the root `beforeLoad` runs it on every
  navigation.
- Api routes are added with `HttpRouter.add`, so nothing describes them for a client to use.

## Decision

### The API contract is the only thing the server and website share

- Endpoints are defined with Effect `HttpApi` in a contract module that holds only Schemas:
  `server/src/contract.ts`, which adds each domain folder's group (`organizations/endpoints.ts`).
- The Api implements the contract and serves its OpenAPI spec at `/openapi.json`.
- `bun run api:generate` writes the spec to `server/openapi.json` (`OpenApi.fromApi`) and generates the
  website's types from it into `web/src/api.gen.ts` (`openapi-typescript`). The website calls the
  Api with `openapi-fetch` and those types, the same way any other client would.
- `web` runs Effect UI (ADR-0017), not server logic: it renders pages and fetches data through `ApiClient`, and keeps no database, auth runtime, or secrets of its own.
- Expected failures are errors in the contract (`NotFound`, `Unauthorized`, `Forbidden`), each
  with its own status code, so every client sees the same failures.
- `web` imports nothing from `server` (ADR-0005 makes them separate packages; `v3/oxlint.config.ts` enforces the ban). Pure shared photo inspection and validation live in `@blikka/photos` (ADR-0019), so the database, Better Auth, and secrets never reach the website bundle.

### Data never goes through private website RPC

- Both SSR (`web/src/routes/serverHandler.ts` with `ApiClient.layerServer`) and browser hydration (`web/src/client.ts` with `ApiClient.layerBrowser()`) call the Api through `openapi-fetch` and `Query.Service` / `Command.Service` modules in `web/src/api/`.
- Only credentials and transport differ. On the server, `ApiClient.layerServer` calls the Api over the Cloudflare Service Binding (`env.API`) and forwards the incoming `cookie` header (deduplicating concurrent `GET`s per request). In the browser, `ApiClient.layerBrowser()` sends `credentials: "include"`.

### Effect UI queries and commands are the cache

- Each resource lives in `web/src/api/<domain>.ts` as Effect UI `Query.Service` and `Command.Service` modules using `Query.tag` invalidation, merged into `ApiLayers` (`web/src/api/layers.ts`).
- `HtmlServer.renderToHtml` populates query state on the server and hydrates it into the browser without refetching.
- Route auth redirects (`302`), `404` status codes, `Set-Cookie` forwarding, and `Cache-Control` headers are decided in `web/src/routes/serverHandler.ts`.

### Routes and access

- All routes are declared in `web/src/routes/routes.ts` (`AppRoute`) and mounted from `web/src/routes/Shell.ts` and `web/src/routes/DashboardContent.ts` (ADR-0017).
- Authorization follows ADR-0001. The Api enforces it. The website reads the caller's permission list only to hide actions.

### The website Worker holds no secrets

Its env is the public runtime config (`API` service binding, `API_URL`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`). Anything that needs a secret or the database is an Api endpoint.

## Consequences

- Any client can do whatever the website does, through the same contract and the same auth
  (cookie in browsers, bearer token elsewhere, see `server/src/auth/Auth.ts`).
- The website server does an Api round trip per uncached loader on the first load. That is the
  price of server rendering with a separate Api, and a service binding is the fix if it shows up
  in traces.
- Every new feature touches three places: the contract, the Api handler, and a query options
  factory, with `bun run api:generate` in between. That is more work than a server function, in
  exchange for an API other clients can use.
- The generated types are committed and go stale if the contract changes without regenerating.
  The diff of `openapi.json` also shows every change to the API in review.
- The website doesn't validate responses at runtime. It trusts the Api, which encodes every
  response through the contract's Schemas.
- The first slice migrates `/me` and the session to the contract, adds the isomorphic client and
  the Query integration, and moves `getSession` off server functions.

## Alternatives considered

- **Server functions as the data layer.** Fewer files per feature, but it builds a second API
  only the website can call. Rejected for the reasons in Context.
- **A plain Vite SPA.** Simplest, and fine for apps whose users return already signed in.
  Our cold load from a QR code needs content in the first response.
- **React Server Components** (`@vitejs/plugin-rsc`, RedwoodSDK, Waku). They also need React on
  a server per request, so they add the same extra tier as Start. They help most on content-heavy
  pages, and most of ours are interactive. No comparable app we found uses them with a separate API.
- **Effect's `HttpApiClient` in the website.** Typed straight from the contract with no codegen
  step, but it put Effect, Schema and the HTTP client into the browser: about 55 kB gzipped,
  against about 2 kB for `openapi-fetch`. The participant pages load on phones over mobile data.
- **tRPC (the old app).** Typed for TypeScript clients only, and has no OpenAPI for others.
- **Effect atoms (`@effect/atom-react`) as the client cache.** It works, but
  TanStack Query integrates with the router's server rendering out of the box.

## Open questions

- Versioning the API is deferred until a second client ships.
