# ADR-0020: Rework judging around four tables: rounds, jurors, ballots, and votes

- **Status**: Accepted
- **Area**: API and website (`v3`)
- **Date**: 2026-12-19
- **Amends**: ADR-0010 (replaces `judging_*` tables, drops `judging_entries`, adds competition-level `jurors` and `split_by` rounds), ADR-0016 (replaces per-topic round batch presets with single split rounds)

## Context

ADR-0010 fused four concerns into `judging_rounds`: voting rules, category scope (topic, class, division), entry freezing (`judging_entries`), and per-round juror invites (`judging_voters`).

In practice, that made setup awkward compared to v2:

- A 24-topic, 2-class photo marathon generated 26 separate draft rounds that had to be opened and staffed one by one.
- Because `judging_voters` owned the juror token per round, a juror judging three topics had to be invited three times and received three separate links.
- Copying every photo into `judging_entries` on open prevented scheduled opening, prevented editing draft rounds, and forced an irreversible Draft-to-Open ceremony.
- Table names used a redundant `judging_` prefix that every service immediately aliased away.

## Decision

### Four unprefixed tables

Replace `judging_rounds`, `judging_entries`, `judging_voters`, and `judging_votes` with four plain-noun tables in `v3/server/src/db/schema/judging.ts`:

1. **`rounds`**: voting mode, rules (`pick` or `rating`, `favorite`), `target` (`photo` or `series`), `voters` (`jury` or `participants`), `split_by` (`none`, `topic`, `class`, or `division`), optional narrowing filters (`topic_id`, `class_id`, `division_id`), optional `source_round_id` + `entry_ids uuid[]` for tiebreaks and finals, and `opens_at` / `closes_at`.
2. **`jurors`**: one competition-level record per invited juror (`name`, `email`, `note`, `token_hash`, `expires_at`, `revoked_at`). One person gets one `/judge/:token` link across all assigned rounds and slices.
3. **`ballots`**: one voter's sheet for one round slice (`round_id`, either `juror_id` or `participant_id`, slice columns `topic_id` / `class_id` / `division_id`, `submitted_at`, `revoked_at`). Replaces `judging_voters` and matches the `/portal/ballots` API.
4. **`votes`**: one pick or rating per entry (`ballot_id`, either `submission_id` or `participant_id`, `value`, `favorite`, `note`).

### Drop `judging_entries` and query live entries

- Normal rounds query live `submissions` (photo) or `participants` with live submissions (series), ordered deterministically by `md5(round_id || '-' || entry_id)` so voters and organizers see the same shuffled order and 1-to-N entry numbers without copying rows on open.
- Tiebreaks and finals store their explicit subset of submission or participant UUIDs in `rounds.entry_ids`.
- `POST /rounds` supports `open: true` for one-step peer voting start, and `PATCH /rounds/:id` allows editing any setting while the round has not opened yet.

### Competition-level jurors and multi-ballot links

- `/voters` is replaced by `/jurors` (`JurorsService`, `JurorsApi`).
- Creating or updating a juror assigns them to any combination of jury rounds and slices (topics, classes, divisions) under one token.
- `GET /portal/ballots` returns every active ballot belonging to that juror token, and `JurorPage` renders a switcher bar when a juror has more than one ballot.

## Consequences

- A photo marathon needs 2 rounds (`Topic jury` split by topic, `Series jury` split by class) instead of 26, and adding a topic before opening no longer causes preset drift.
- One juror receives one link covering all assigned topics and series, and assignments can be updated without rotating the token.
- Single-topic peer voting can start in one click with `open: true`.
- Entry eligibility is validated by `BallotsService` against shared `entryQueries.ts` predicates rather than a composite foreign key to a snapshot table, and deleting a participant mid-round can shift dense entry numbers by one.
