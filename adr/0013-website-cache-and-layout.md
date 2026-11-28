# ADR-0013: The website's cache is a tree by event, and pages are features behind thin routes

- **Status**: Proposed
- **Area**: Website (`v3/web`)
- **Date**: 2026-11-28

## Context

ADR-0002 made TanStack Query the cache and loaders the thing that fills it. As the dashboard grew,
three things drifted from it:

- **Two sources of truth.** `beforeLoad` put the organization and the event in route context, and
  pages read them from there. Context is a snapshot, so every save had to be followed by
  `router.invalidate()` to show its own result, and a page that forgot showed the old name.
- **Flat keys, hand-listed invalidation.** Keys were `["topics", { competitionId }]`,
  `["participant", id]`, `["voters", { roundId }]`. Each mutation listed what else it touched, and the
  lists had gaps: adding a participant didn't refresh a class's participant count, and changing how
  topics open didn't refresh the participants whose status depends on it. Nothing showed, because
  nothing had a `staleTime`: every page fetched everything again on mount.
- **Route files held everything.** A page, its dialogs, its forms and its helpers sat in one route
  file of 400 to 1,000 lines, and the same form, dialog and error handling was written out per page.

The helper ADR-0002 describes for turning Api errors into routing was never written either: five
query functions answered `null` on a 404 and each loader threw `notFound()` itself.

## Decision

### Keys are a tree, and an event is one branch

```
["organizations", "list"]
["organizations", orgId, "detail" | "members" | "invitations" | "competitions"]
["competitions", id, "detail" | "topics" | "classes" | "divisions"]
["competitions", id, "participants", "list", search]
["competitions", id, "participants", participantId, "detail" | "submissions"]
["competitions", id, "rounds", "list"]
["competitions", id, "rounds", roundId, "voters" | "results"]
["ballots", callerKey, …]      a juror's or a participant's own
["live", …]                    the participant event page
```

`eventKey(id)` in `api/competitions.ts` is the branch. A mutation inside an event calls
`refreshEvent(client, id, own)`: what the page is looking at (`own`) is fetched again now, and the
rest of the branch is marked old without fetching, so the next page that reads it fetches it. A
mutation can't miss a dependent query, and a save doesn't refetch the whole event.

Rounds are their own sub-branch: opening one, a vote and an invitation move the list, the voters and
the results together, so every round mutation refreshes the sub-branch.

### Queries are fresh for 30 seconds, and links preload

`staleTime` is 30 seconds by default (`router.tsx`), and links preload on intent with
`defaultPreloadStaleTime: 0`, so the query cache decides what is fresh. A page hovered and then
clicked is fetched once, and hydration doesn't repeat what the server fetched. This is only safe
because of the tree above. Pages that follow an event live set their own `refetchInterval` with
`whileLive` and `whileOpen` (`lib/live.ts`).

The Api's own answers below 500 are not retried.

### Pages read the cache, and loaders fill it in parallel

The layout routes load the organization and the event in their `loader` and throw `notFound()` for
one that isn't the caller's. The router runs every `beforeLoad` on the page one after another and
every `loader` at once, so the organization, the event and the page's own data are one round of Api
calls. A server render has an empty cache, so each one pays for every round.

`beforeLoad` is for a check that needs no Api call of its own: the session, and whether a setup step
exists. It puts nothing in context but the session. Pages read through `useOrganization()`,
`useCompetition()` and `useCan(permission)`, which are suspense queries on the same options, so a
save shows everywhere it is read and nothing calls `router.invalidate()`.

A loader returns nothing when its page reads the cache. The router sends what a loader returns to
the browser, and the cache is sent too, so returned data would be in the page twice. The participant
event page is the exception: its `head` needs the event's name, and `head` only gets loader data.

On the server the session comes from the request's cookie and nothing else, so a request without a
cookie doesn't ask the Api for it. A participant opening the event page for the first time gets it
one Api call sooner.

### One helper turns Api errors into routing

Loaders call `context.load(options)` (`router.tsx`). It is `queryClient.query` with
`staleTime: "static"`, which answers what is cached however old and fetches only what is missing.
TanStack Query deprecated `ensureQueryData` and `fetchQuery` for it. A loader that needs a fresh
answer calls `context.loadFresh(options)`, as the round page, `/dashboard` and onboarding do. The
root route reads the session with `queryClient.query` directly, so the session keeps its own five
minutes.

Both go through `routeApiErrors`, which has the mapping ADR-0002 named: 404 and 400 become
`notFound()`, 401 becomes a redirect to `/login`, and anything else reaches the error component.
Before the redirect it calls `markSignedOut` (`api/session.ts`). Left as it was, `/login` would see
a session and send the caller back to the dashboard. `markSignedOut` sets the session to null and
doesn't remove it, because every loader on the page gets the same 401, and removing would cancel
the session fetch that the first redirect started.

Query functions throw. None answers `null` for a missing thing.

### A deleted thing is dropped from the cache after its page is left

A delete mutation refreshes the list the thing was in and leaves the thing's own queries alone. The
page then navigates, and only after that calls `removeQueries` on its key. Dropped while the page is
still mounted, its suspense queries would ask for it again and get a 404, which shows the error
screen in place of the navigation.

### A caller is one value

`api/caller.ts` has `Caller`: the key that keeps a caller's cached answers apart, and the headers and
credentials their calls go out with. `jurorCaller(token)` and `guestCaller(competitionId)` make one,
and `calledBy(caller)` spreads it into an Api call. The organizer is the default: the session cookie.

### Layout

```
routes/        the route: validateSearch, beforeLoad, loader, head, component
features/      one folder per area: its pages, forms and dialogs, and *.logic.ts with tests
components/    UI that knows nothing about events: Card, Section, FormDialog, ActionsMenu, …
lib/           pure domain logic and hooks shared by features
api/           one module per resource: types, query options, mutation options
```

State machines are pure functions with tests: `windowState` (`lib/window.ts`) is what
`competitionStatus` and the settings and overview status lines derive from; `registrationStep`
(`features/live/registration.logic.ts`) is the participant's registration; `setupProgress` and
`stepAfter` (`features/setup/setup.logic.ts`) are the setup wizard.

The repeated lifecycles are components: `FormDialog` (the form is its own component, mounted while
the dialog is open, so nothing is reset by hand), `SettingsForm` (save, saved, error, hint),
`ActionsMenu` and `DeleteMenuItem`, `FormError`, and `errorText(error, { Tag: "…" }, fallback)` for
the sentence an Api error reads as.

## Consequences

- A new query belongs under the branch of what it depends on. One outside the tree is not refreshed
  by `refreshEvent` and will show data up to 30 seconds old after a change.
- A change inside an event marks the event's detail old too, so the next page fetches it once more
  than strictly needed.
- The round page's loader finds its round in the cached list, and asks for a fresh list on a miss.
- A page's loaders call the Api before the layout's guard has answered, so they may ask for an event
  that isn't the caller's. The Api refuses those, and the guard's `notFound()` is what shows.
- Reading through suspense queries means a page can't outlive its data: the delete order above is a
  rule for every new delete.

## Alternatives considered

- **Keep route context and call `router.invalidate()` after saves.** It reruns every loader on the
  page for one changed value, and it is a call each mutation site has to remember.
- **Invalidate the whole event and refetch on every mutation.** Simplest, but the setup wizard saves
  a list of topics as one call each, and every call would refetch every query on the page.
- **Guards in `beforeLoad`.** This is where they started. A cold page waited for the session, then
  the organization, then the event, and only then started its own loaders: four rounds where two do.
- **Guards that refetch (`fetchQuery`) in `beforeLoad`.** A deleted event would 404 on Back without
  the delete order rule, but every navigation older than the `staleTime` would wait on two serial
  requests before its loader starts.
