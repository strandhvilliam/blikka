# ADR-0013: The website translates with Paraglide, and the language is a cookie

- **Status**: Accepted
- **Area**: Website (`v3/web`)
- **Date**: 2026-11-29

## Context

The participant pages come in English and Swedish. The dashboard is English only. The first version picked the
language itself (`pickLocale` from a cookie or Accept-Language, put in the root route's context) and kept its strings
in one hand-written object per language. That worked, but `<html lang>` named the visitor's language on English-only
pages too, a route's `head` couldn't use the strings, and there was no way to write plurals.

## Decision

- [Paraglide JS](https://paraglidejs.com) compiles `web/messages/{locale}.json` into one typed function per message,
  generated into `web/src/paraglide` (gitignored). `paraglideVitePlugin` in `web/vite.config.ts` writes it when Vite
  starts. `bun run check` compiles it first if it's missing, so `tsc` finds the types.
- The language is the `blikka-locale` cookie, then the browser's languages, then English. It isn't in the URL, so
  an event's link is the same in every language and there are no redirects.
- `paraglideMiddleware` in `web/src/server.ts` resolves the request's language and keeps it for the render in
  AsyncLocalStorage, which Workers has under `nodejs_compat`. Responses vary on `Cookie` and `Accept-Language`.
- Switching calls `setLocale`, which saves the cookie and reloads, so the server renders every string and
  `<html lang>` in the new language. A half-filled form is lost; the switch sits above it.
- A route written in every language says so with `staticData: { translated: true }`. `<html lang>` names the
  visitor's language on those routes and `en` on the rest.

## Consequences

- Adding a string: put the key in both JSON files, prefixed by its feature (`live_continue`), and call
  `m.live_continue()` from `@/paraglide/messages.js`. Call messages by name: `m[key]()` keeps every message in the
  bundle.
- Messages are plain functions, so loaders and `head` can call them, not only components.
- Dates and numbers stay with `Intl` and `dateLocales` in `web/src/lib/locale.ts`.
- `project.inlang/settings.json` loads the message format plugin from jsdelivr, pinned to a version, and caches it in
  `project.inlang/cache`. A build with no network and no cache can't compile the messages.
