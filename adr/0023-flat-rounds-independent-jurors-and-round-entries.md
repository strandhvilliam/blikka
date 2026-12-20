# ADR-0023: Flat rounds, independent jurors, and materialized round entries

- **Status**: Accepted
- **Area**: API and website (`v3`)
- **Date**: 2026-12-20
- **Amends**: ADR-0010, ADR-0016, ADR-0020, ADR-0022 (replaces split-by slices, implicit judging windows, eager participant enrollment, and dynamic dual-target votes with flat named rounds, explicit status lifecycle, independent jurors, and materialized `round_entries`)

## Context

Under ADR-0020 and ADR-0022, a single round could fan out across topics, classes, or divisions through `split_by`, creating slice-scoped ballots and a matrix of juror assignments per slice. That created several problems in practice:

- **One round meant too many things.** A "Topic jury" round was actually N sub-rounds with N separate sets of jurors, progress bars, and results tabs, while still sharing one open/close window.
- **Setup felt inverted for organizers.** Organizers think in flat, concrete sessions ("Topic 1: Shadows", "24h Series", "Participant vote", "Tiebreaker"). Assigning a judge to a topic or inviting a judge and immediately picking their rounds should not require navigating slice matrices.
- **Peer voting and tiebreakers carried special-case machinery.** Eager `RoundEnrollment` bulk-inserted ballots for every participant on open and on registration. Follow-up rounds stored `entry_ids uuid[]` on `rounds` without foreign keys, while `votes` and `ballot_stars` carried dual `(submission_id, participant_id)` columns with XOR constraints to handle photo vs. series targets.

## Decision

### 1. Flat, named rounds with an explicit lifecycle

Every row in `rounds` represents one concrete judging or voting session:

- `name` (`text`): human-readable label (auto-suggested from the chosen topic, class, or scope, and editable by the organizer).
- `position` (`integer`): display order in the dashboard and juror tab bar.
- `voters` (`"jury" | "participants"`): whether assigned jurors or all registered participants vote.
- `status` (`"draft" | "open" | "closed"`): explicit organizer-controlled state, with `opened_at`, optional `closes_at` deadline, and `closed_at`. An open round whose `closes_at` has passed behaves as closed, and organizers can manually close or reopen any round.
- `target` (`"photo" | "series"`): individual submissions or a participant's full class series. Selecting a class always judges the series.
- `scope` (`"all" | "topic" | "class" | "custom"`): where entries come from (`topic_id` when `scope = "topic"`, `class_id` when `scope = "class"`, optional `division_id` filter, or explicitly chosen entries when `scope = "custom"`).
- `shortlist_size` (`1..100`) and `ranking` (`"none" | "favorite" | "ranked"`): retained from ADR-0022 so the existing darkroom `BallotView` UI keeps all four modes (Pick 1, Pick N, Pick N + 1 favorite, and Rank top N).

Multi-topic events stay fast to set up through a batch creation endpoint (`POST /rounds/batch`) that creates one independent round per topic or per class.

### 2. Independent jurors and bidirectional assignment

- `jurors` belong directly to a competition (`name`, optional `email`, `token_hash`, `invited_at`, `last_seen_at`, `revoked_at`). One magic link (`/judge/:token`) gives a juror access to every round assigned to them.
- `round_jurors` (`round_id`, `juror_id`) links jurors to jury rounds. Multiple jurors can judge the same round independently, each with their own private ballot and culling stars.
- `POST /rounds` accepts `juror_ids`, and `POST /jurors` / `PATCH /jurors/:id` accept `round_ids`, enabling both round-first and juror-first workflows with inline creation from either side.

### 3. Materialized `round_entries`

Every round stores its participating items in `round_entries` (`id`, `round_id`, `participant_id`, `submission_id`, `entry_number`, `position`):

- Rule-based rounds (`all`, `topic`, `class`) stay empty while in `draft` (showing a live eligible count in the dashboard) and snapshot matching submissions or series into `round_entries` with fresh shuffled blind numbers (`1..N`) when opened.
- Custom rounds (`scope = "custom"`, including tiebreakers and finals created from a previous round's results) populate `round_entries` at creation time from the selected `submission_ids` or `participant_ids`.
- `votes` and `ballot_stars` reference a single `entry_id` FK (`round_entries.id`, `on delete cascade`) instead of dual `(submission_id, participant_id)` columns.
- Organizers can remove a disqualified entry (`DELETE /rounds/:id/entries/:entry_id`) or pull in late uploads (`POST /rounds/:id/sync-entries`) without renumbering existing entries.

### 4. Lazy ballots and finalist sit-out in tiebreakers

- `RoundEnrollment` is removed. Ballots are keyed per voter by `round_id` on `/portal/ballots/:round_id` and created lazily in `ballots` when a voter records their first vote, star, or submission.
- Participants never see their own entries in a peer-voting ballot. If excluding a participant's own entry leaves fewer than 2 entries (such as a 2-photo tiebreaker between the two finalists), the ballot reports `ineligible_reason: "finalist"` and blocks voting so finalists sit the tiebreaker out instead of facing a 1-option ballot.
- Juror 1-5 star ratings (`ballot_stars`) remain private to each juror and are excluded from organizer results.
- Organizers can unlock a submitted juror ballot (`POST /rounds/:id/jurors/:juror_id/unlock`) while a round is open.

## Consequences

- Slices, `split_by`, `RoundEnrollment`, and dual-target vote columns disappear from the schema and API.
- One code path handles topic rounds, class series rounds, all-photos peer voting, and custom tiebreakers.
- The juror and participant voting UI (`JurorPage`, `VotePage`, `BallotView`) stays intact while the organizer dashboard shifts to a simpler Rounds + Judges workspace with inline assignment and one-click follow-up rounds from results.
