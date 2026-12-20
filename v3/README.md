# Blikka v3

An Effect + [Alchemy](https://alchemy.run) stack on Cloudflare, built here next to the old app until it replaces it (then `v3/*` moves to the repo root). See [ADR-0005](../adr/0005-v3-layout.md), [ADR-0017](../adr/0017-effect-ui-web.md), and [ADR-0018](../adr/0018-v3-guardrails-and-upload-stream.md).

```
alchemy.run.ts   the stack: the Api Worker from server/, the Website Worker from web/
.env.schema      Varlock schema for all dev, preview, and prod environment variables
server/          @blikka/server: Effect 4, HttpApi (src/api.ts), Better Auth, Drizzle, migrations (drizzle/)
web/             @blikka/web: Effect UI site, built by Cloudflare.Website.Vite; talks to the Api over HTTP only
scripts/         local setup (up.ts) and bundle-budget checks (bundleBudget.ts, check-bundle.ts)
domain.ts, sentry-project.ts, drizzle.config.ts, docker-compose.yml   shared by the stack and dev tooling
```

The browser calls the Api on its own origin, and nothing in the Api depends on the website, so the frontend can be swapped out. Each package sees only the dependencies it declares (Bun's isolated installs), so `web` can't import `pg`, `drizzle-orm` or `@blikka/server`. Background jobs and containers become more entrypoints in `server/`, next to `src/api.ts`.

Deploying needs a Cloudflare login; `alchemy dev` doesn't (its state stays in `.alchemy/`). Log in once with `bunx alchemy profile edit --add Cloudflare`; credentials go to the `default` profile in `~/.alchemy`. CI uses `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` instead.

```bash
bun run up             # check and set up everything local (deps, .env, varlock, Postgres, migrations), then dev
bun run dev            # start Postgres in Docker and apply migrations, then local workerd, stage dev_$USER, logs in the terminal (no Axiom), state in .alchemy/; no Cloudflare account needed
bun run deploy         # validate preview env via varlock, migrate the .env database, then deploy to Cloudflare, stage live_$USER
bun run deploy:prod    # validate .env.prod against .env.schema via varlock, migrate, then deploy prod
bun run destroy        # tear down
bun run env:check      # validate current env against .env.schema with masked sensitive values
bun run env:scan       # scan tracked files for plaintext secrets defined in .env.schema
bun run hooks:install  # install Lefthook pre-commit and pre-push git hooks from ../lefthook.yml
bun run check:bundle   # check built web client/worker assets against gzip byte budgets
bun run format         # oxfmt, config in .oxfmtrc.json
bun run lint           # oxlint, config in .oxlintrc.json
bun run check          # format check, lint and typecheck; run it before calling a change done
```

`dev` unsets `npm_execpath` so the alchemy CLI runs under Node: under Bun, beta.84 starts the Vite child with the unpublished `register-dev-mode.js` (fixed upstream in alchemy-run/alchemy#2525). Drop the `env -u npm_execpath` once a release after `2.0.0-beta.84` includes that fix.

`overrides.rolldown` keeps one copy of rolldown installed. Vite wants `~1.2.14` and the alchemy packages pin `1.2.13`, so without it each alchemy package gets its own copy. Alchemy's plugin that turns CJS `require("events")` (from `pg`) into an import then fails its `instanceof` check, and the Api worker crashes on startup. Drop the override once alchemy and vite agree on a version.

`v3/` is outside the root workspace's globs, so it can run Effect 4.2 and the latest `alchemy` while the old app stays on the catalog's `4.0.0-beta.101` (the root `overrides.effect` would otherwise force it). It is its own workspace with its own `bun.lock`; run `bun install` and every script here, inside `v3/`.

## Domains

`prod` is served on the domain in `domain.ts`: the website at `<domain>` and the Api at `api.<domain>`. Its DNS must be on Cloudflare, and Alchemy manages the records and certificates. Other stages run on `workers.dev`, and `alchemy dev` on localhost (website on 5173, Api on 1337). The website gets the Api's URL as `API_URL` and a Cloudflare Service Binding as `API` from the stack.

On the domain, the Api sets its session cookie for `<domain>` and every subdomain, so the website's server receives it too and renders signed-in pages: `handleServerRequest` (`web/src/routes/serverHandler.ts`) forwards the incoming cookie through `ApiClient.layerServer` (`web/src/api/ApiClient.ts`) and hydrates `Shell` (`web/src/routes/Shell.ts`). In dev both run on localhost, which shares cookies across ports. On `workers.dev` the two are different sites, so sign-in doesn't work on deployed stages until they have a domain.

## Api contract

The Api's endpoints are defined in `server/src/contract.ts` (Effect `HttpApi`, Schemas only), which adds each domain folder's group. A domain folder (`server/src/organizations/`) holds its schemas and errors (`schemas.ts`), its endpoints (`endpoints.ts`), and its operations (`service.ts`, also for jobs); `server/src/handlers.ts` wires endpoints to services and `server/src/api.ts` serves them. The Api serves the spec at `/openapi.json`. After changing the contract, run `bun run api:generate`: it writes the spec to `server/openapi.json` and the website's types to `web/src/api.gen.ts`. The website calls the Api with `openapi-fetch` wrapped in Effect UI `Query.Service` and `Command.Service` modules (`web/src/api/`), never importing `@blikka/server`. See [ADR-0002](../adr/0002-website-and-api-boundary.md) and [ADR-0017](../adr/0017-effect-ui-web.md).

### Errors

- An outcome a caller reacts to (a taken name, a closed event) is a `Schema.TaggedError` with an `httpApiStatus`, in the domain's `schemas.ts`, and listed in its endpoint's `error`. That one class gives the status, the spec and the `_tag` the website sees, and the compiler refuses a handler that can fail with an error its endpoint doesn't list. It carries no message: the website words it.
- Where an outsider mustn't learn that something exists, the access check turns the parent's not-found into the resource's (`Effect.catchTag("OrganizationNotFound", ...)` in a service's `writable`).
- A database or library failure is a defect: queries run in `Db.query` (`Effect.orDie`), so it becomes a 500 and goes to Sentry. Don't give it a typed error; nothing recovers from it, and every endpoint would have to list it.
- A transaction is `database.transaction(Effect.gen(...))` (`server/src/db/Db.ts`). Its body fails with the same typed errors as the rest of the service, and any failure rolls it back.
- The website branches on the tag, with `isApiError(error, "RegistrationClosed")`, not on the status.

## Guardrails and testing

- **Environment schema (Varlock).** `.env.schema` declares every env var, its type, sensitivity, and stage requirements (`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are optional in `dev` and required in `preview`/`prod`). Run `bun run env:check` to validate with masked secrets, or `bunx varlock load --agent` for redacted JSON.
- **Layer fences (Oxlint).** `.oxlintrc.json` enforces both the five downward web layers (`lib` -> `api` -> `components` -> `features` -> `routes`) and internal server boundaries (`schemas.ts` and `kit/` cannot import DB/auth/infra/endpoints/services; `endpoints.ts` cannot import services/DB/infra; domain services cannot import Alchemy, `api.ts`, `handlers.ts`, or `endpoints.ts`).
- **Git hooks (Lefthook).** `../lefthook.yml` runs `oxfmt --check`, `oxlint`, and `varlock scan --staged` on pre-commit, and `bun run check` on pre-push. Install once with `bun run hooks:install`.
- **Bundle budgets.** `scripts/bundleBudget.ts` enforces gzip byte ceilings on the client entry JS/CSS and lazy route chunks (`EventPage`, `EntryPage`, `LivePage`, `DashboardContent`). Production Vite builds fail automatically if a budget is exceeded; run `bun run check:bundle` to inspect current sizes.
- **Property tests.** Pure server domain modules (`rounds/rank.ts`, `ballots/checkVote.ts`, `uploads/inspectPhoto.ts`, `kit/pagination.ts`, `kit/sorting.ts`) use Effect's `effect/Arbitrary` via `server/src/kit/property.ts`.
- **Upload workflow.** `web/src/api/uploads.ts` runs the multi-photo upload pipeline (`validate` -> `prepare` -> concurrent R2 puts -> `commit`) as a streaming Effect UI `Command.Service` (`UploadBatch`) with typed `ApiError` failures inside the lazy `LivePage` chunk, so stream interruption aborts in-flight transfers cleanly.

## Auth and environment

Better Auth runs in the `Api` worker (`server/src/auth/Auth.ts`) under `/auth/*`. The browser calls it directly with credentials; the Api allows CORS from `WEBSITE_URL` only.

Browsers authenticate with the session cookie. Every other client (SDKs, apps, scripts) signs in through the same endpoints, takes the token from the `set-auth-token` response header, and sends it as `Authorization: Bearer <token>`. It is the same session either way, so the `Authenticated` middleware (`server/src/auth/Authenticated.ts`) works for both and signing out revokes both. Sign-in methods are Google and email OTP; participants can also register as guests ([ADR-0004](../adr/0004-participant-registration-and-sign-in.md)). Every sign-in claims the guest participants registered with the user's verified email. Postgres is reached through Hyperdrive (`server/src/db/Db.ts`).

A code allows 3 guesses, and an email gets at most 5 codes an hour (`otp_sends`, counted in `Auth.ts`), which is what stops someone guessing their way into another account. Better Auth's own rate limiter is off: it only turns on when `NODE_ENV` is `production`, which the Worker doesn't set, and it counts per IP. The emailOTP endpoints the website doesn't call are disabled (`disabledAuthPaths`).

See `.env.schema` for the full list of variables and stage rules. `bun run up` populates local defaults in `.env` and validates them with Varlock. `bun run deploy:prod` validates `.env.prod` against `.env.schema` (not on top of `.env`, so `.env.prod` must define every required variable).

## Errors (Sentry)

Errors from the `Api` worker, the website server and the browser go to the Sentry project in `sentry-project.ts`, tagged with the stage as `environment`. Reporting is off under `alchemy dev` and whenever `SENTRY_DSN` is unset. Source maps are uploaded on deploy when `SENTRY_AUTH_TOKEN` is set.

- `Api`: `withSentry` (`server/src/sentry/SentryScope.ts`) wraps the HTTP handler. Failures that are respondable (e.g. `Unauthorized` -> 401) are expected and not reported; any other failure or defect is logged, reported with the request and its Axiom `trace_id`, and answered with a 500. Report a handled error yourself with `yield* captureException(error)`; don't call `Sentry.*` directly inside Effect code, since the scope it reads may belong to another request.
- Website server: `web/src/server.ts` wraps `handleServerRequest` with `Sentry.withSentry`, and `captureServerError` (`web/src/lib/sentry.ts`) reports unexpected SSR failures.
- Browser: `web/src/client.ts` initializes `@sentry/browser` from the meta tags rendered by `serverHandler.ts`.

## Local database

`alchemy dev` connects to the Postgres in `docker-compose.yml` (the `dev` origin in `server/src/db/Db.ts`), never to `DATABASE_URL`, which stays the database for `bun run deploy`. `DATABASE_URL` must still be set, since the deployed origin is read either way. `bun run dev` (and so `bun run up`) starts it and applies new migrations first; by hand that is:

```bash
docker compose up -d
DATABASE_URL=postgres://postgres:postgres@localhost:5433/blikka bunx drizzle-kit migrate
```

`docker compose down -v` wipes it.

Create the tables on other databases with `bunx drizzle-kit migrate` (run manually). Schema changes follow [ADR-0003](../adr/0003-database-migrations.md). Transactional emails (sign-in OTPs, organization invitations, and juror invitations) send through Resend when `RESEND_API_KEY` is set (required on `preview` and `prod`); under `alchemy dev` without a key they log to the terminal instead.
