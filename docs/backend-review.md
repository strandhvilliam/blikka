# Backend review backlog (`v3/server`)

Remaining backend improvements for `v3/server`, ranked in priority order.

Steps 1 through 3 from the original review are already merged on `blikka-v3` (commits `0bcf6fbe`, `9decfe37`, and `b290d880`), covering DB schema hygiene, judging entry integrity, `kit/` helpers, core repositories, unified permission scoping, the `live/` split, read-only `GET /ballots`, and centralized handlers and layers. Everything below is still open.

## 1. Breaking API contract changes

Do these while `v3/web` is the only client. Every item changes URLs or response shapes, so each one gets more expensive once mobile clients or external integrations depend on the API.

- [ ] **Prefix the API with `/v1` and clarify the admin and portal boundary.**
  Add `.prefix("/v1")` on `Api` in `v3/server/src/contract.ts` and `.prefix("/<resource>")` on each `HttpApiGroup` so endpoints stop repeating their collection path. Right now `/ballots` sits at the root next to `/rounds` and `/voters` even though it uses `BallotSession` instead of `Authenticated`. Group `/live` and `/ballots` under one clear portal namespace.
- [ ] **Return `ListResource` (`{ items, pagination }`) from every collection endpoint.**
  `ListResource` exists in `v3/server/src/kit/schemas.ts` and `paginationOf` exists in `v3/server/src/kit/db.ts`, yet only `GET /participants` paginates. `GET /submissions`, `GET /voters`, and `GET /rounds/:id/results` return unbounded arrays, and the smaller lists return raw arrays too. Add a shared `paginate` helper in `v3/server/src/kit/db.ts` and adopt `ListResource` across all collection endpoints so growing tables never require a breaking change.
- [ ] **Separate side-effectful state transitions from `PATCH`.**
  Publishing a competition uses `PATCH /competitions/:id` with a synthetic `published: boolean` while the response returns `published_at`. Ownership transfer uses `PATCH /members/:id` with `{ role: "owner" }`, the only value that endpoint accepts (`v3/server/src/members/endpoints.ts`, lines 27-32). Meanwhile opening a round is `POST /rounds/:id/open` and submitting a ballot is `POST /ballots/:id/submit`. Move publish/unpublish to `POST /competitions/:id/publish` and `POST /competitions/:id/unpublish`, move ownership transfer to `POST /organizations/:id/transfer-ownership`, and keep `PATCH` for fields that exist on the resource.
- [ ] **Fix the `/live/competitions/:slug` and `/live/competitions/:id/references/:reference` path collision.**
  `v3/server/src/live/endpoints.ts` (lines 35-49) puts `:slug` and UUID `:id` in the same path segment. Resolve slugs via `GET /live/competitions?slug=...` or `/live/competitions/by-slug/:slug` and keep `:id` strictly for UUIDs.
- [ ] **Annotate OpenAPI schemas and add structured error details.**
  - Add `.annotate({ identifier: "..." })` to exported `Schema.Struct` definitions and set title and version metadata on `Api` in `v3/server/src/contract.ts`. Without identifiers, `v3/server/openapi.json` duplicates inline object definitions across thousands of lines.
  - Add a `reason` or `detail` field to domain errors that cover several causes (`EntryLocked`, `RoundEntriesInvalid`, `VoteInvalid`).

## 2. Data model and scalability prep

Tackle the first item before running large events. The last one can wait until a real requirement asks for it.

- [ ] **Add a `pg_trgm` GIN index for participant search.**
  `v3/server/src/participants/service.ts` filters search terms with `strpos(lower(...))`, which forces sequential scans. Add a generated search column backed by a `pg_trgm` GIN index before running large events.
- [ ] **Enforce `topics(competition_id, position)` uniqueness in PostgreSQL (low priority).**
  `topics_position_check` (`position >= 1`) is in place, while position uniqueness still relies on `lockCompetitionForNoKeyUpdate`. A plain unique index conflicts with bulk `position = position + 1` shifts, so enforcing it in SQL requires a deferrable constraint or trigger. Leave it to the lock unless concurrent bugs appear.

## 3. Authorization hardening (ADR-0001)

- [ ] **Add the ADR-0001 route-level permission coverage test.**
  `v3/server/src/auth/Auth.test.ts` checks that every non-public route attaches an auth middleware, not that every organizer route declares and enforces its required permission. Close that gap per ADR-0001.

## 4. Code hygiene and consistency

None of these block features. Clean them up in one pass or opportunistically while editing those files.

- [ ] **Collapse remaining multi-query write prologues.**
  `TopicsService`, `ClassesService`, `DivisionsService`, `ParticipantsService`, and `RoundsService` still run two to three queries before mutating (lookup, permission check, then row lock). Combine them into one scoped lock helper per domain repository when refactoring those writes.
- [ ] **Standardize Drizzle column mapping across services.**
  Most services alias snake_case fields directly in `.select(...)`, whereas `v3/server/src/rounds/service.ts` and `v3/server/src/ballots/service.ts` select camelCase, maintain a hand-written `type Row`, and convert with `toRound` and `toBallot`. Pick one style and apply it everywhere.
- [ ] **Deduplicate `HttpApiError.BadRequestNoContent` in endpoint files.**
  `v3/server/src/*/endpoints.ts` repeats `HttpApiError.BadRequestNoContent` about 45 times. Extract a small helper for standard error tuples.
- [ ] **Audit two leftovers in `live/`.**
  - Verify whether `claimGuests(user.id)` in `v3/server/src/live/participants.ts` (line 292) is still needed alongside Better Auth's `session.create.after` hook. Remove it if redundant, or document the exact edge case that requires both.
  - `v3/server/src/live/submissions.ts` (lines 15-79) repeats part of `v3/server/src/participants/progress.ts`. Keep in mind `submitTopic` intentionally locks `competitions` `for("key share")` and `participants` `for("share")` inside a transaction, so only share the query if the locking stays explicit.
- [ ] **Retire `Db.transaction` and add repositories only when needed.**
  `v3/server/src/db/Db.ts` still exports `transaction`, which only `Db.test.ts` calls now that services use `withTransaction` and `transact` in `v3/server/src/kit/db.ts`. Migrate the test and drop the duplicate helper. For domains without a `repository.ts` (`organizations`, `members`, `invitations`, `rounds`, `voters`), extract one only when queries are shared or a service gets crowded.

## Recommended order for the next pass

1. **API contract pass (Section 1).** Land `/v1`, `ListResource` pagination, `POST /:id/<action>` transitions, `/live` slug routing, and OpenAPI schema identifiers in one coordinated backend and `v3/web` batch, then regenerate `openapi.json` and `api.gen.ts`.
2. **Pre-upload DB pass (Section 2).** Add the `pg_trgm` participant search index.
3. **ADR-0001 and cleanup pass (Sections 3 and 4).** Add the permission coverage test and work through the remaining code consistency items.
