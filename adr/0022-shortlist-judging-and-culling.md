# ADR-0022: Shortlist judging, private juror star culling, and follow-up rounds

- **Status**: Accepted
- **Area**: API and website (`v3`)
- **Date**: 2026-12-19
- **Amends**: ADR-0010, ADR-0016, ADR-0020 (replaces `pick`/`rating` voting rules, round names, algorithmic ranking, and juror expiry/notes with shortlist voting, private juror culling stars, and follow-up rounds)

## Context

Under ADR-0010 and ADR-0020, judging rounds exposed a large configuration surface: free-text round names, two separate voting engines (`pick` and `rating` on 5- or 10-star scales), an optional favorite toggle, algorithmic winner ranking (`rank.ts`) with average scores and tiebreak rules, juror organizer notes, juror link expiration timestamps, and a generic 9-field round creation form.

In real competitions, this created two mismatches with how juries actually work:

- **Rating scales vs. culling**: Asking jurors to submit 1–5 or 1–10 ratings as final votes turns judging into arithmetic averages that organizers rarely trust. In practice, photographers use 1–5 stars (like Lightroom) privately to cull and filter a large set of photos down to candidates before making their final picks.
- **Ties and follow-ups**: Algorithmic ranking tries to settle disagreements automatically, when the real job of judging software is to record transparent votes for the organizer. When jurors disagree or tie on a winner, organizers want to start a follow-up round (Round 2, Round 3) over the tied or selected entries, possibly with different or additional jurors.
- **Redundant naming and knobs**: Round names duplicated what `(target, voters, split_by, origin slice, follow-up chain)` already described. `jurors.expires_at` and `jurors.note` added maintenance overhead without real need (closing the round already locks voting, and jurors still keep `votes.note` for notes on shortlisted entries).

## Decision

### 1. One voting model: shortlists

Replace `rounds.method`, `rounds.max_votes`, `rounds.favorite`, and `rounds.scale` with two columns on `rounds`:

- `shortlist_size` (`smallint`, `1..100`, default `1`): exact number of entries a voter must pick, capped at `min(shortlist_size, eligibleEntryCount)` when fewer entries exist.
- `ranking` (`"none" | "favorite" | "ranked"`, default `"none"`):
  - `"none"`: flat shortlist of `N` picks (`votes.rank` is `null`). Forced when `shortlist_size === 1` and used for participant peer voting.
  - `"favorite"`: shortlist of `N` picks with 1 required favorite (`votes.rank = 1` on the favorite, `null` on the other picks).
  - `"ranked"`: ordered shortlist `1..N`, where `#1` is the top choice (`votes.rank = 1..N`).

Submitting a ballot enforces completion on the server (`BallotIncomplete` when picked count is below `min(shortlist_size, eligibleEntryCount)` or when `ranking === "favorite"` has no favorite). Reordering a ranked shortlist uses `PUT /portal/ballots/:id/order` with `{ entry_ids }`.

### 2. Private 1–5 star culling for jurors only

Add a fifth table `ballot_stars` (`ballot_id`, `submission_id` or `participant_id`, `stars` `1..5`, unique per ballot and entry) managed via `PUT /portal/ballots/:id/stars/:entry_id` and `DELETE /portal/ballots/:id/stars/:entry_id`.

- Available on every **jury** ballot (`voters === "jury"`), regardless of shortlist size or ranking mode, with Lightroom-style keyboard shortcuts (`1`–`5`, `0`/Backspace, `[`/`]`) and minimum-star filters (`5★`, `4★+`, `3★+`, etc., plus `Unstarred`).
- Strictly private to the juror: never returned in organizer results or aggregations.
- Participant peer voting (`voters === "participants"`) does not get DB star culling and keeps local `localStorage` bookmarking (`saved`) to compare photos before voting.

### 3. Drop round names, juror expiry, and organizer notes on jurors

- Drop `rounds.name`. Derive labels in the UI from `(target, voters, split_by, slice ref, follow-up depth)` (for example `Topic jury`, `Series jury`, `Participant vote`, `1. Light · Round 2`).
- Drop `jurors.expires_at` and `jurors.note`. Keep `votes.note` for juror comments on shortlisted entries.
- Replace the generic 9-field round creation form with a focused track setup flow (`Topic jury`, `Series jury`, `Participant vote`) plus follow-up creation from results.

### 4. Transparent results and follow-up rounds

- Drop algorithmic scoring and `rank.ts`. `GET /rounds/:id/results` returns `{ picks, top_picks, juror_votes: [{ juror_id, juror_name, rank, note }] }` sorted by `top_picks` desc, `picks` desc, entry number asc.
- Organizers can select any entries in results (with a quick "Select tied" helper when multiple entries tie for the top spot) to create a follow-up round (`source_round_id`, `entry_ids`, optional slice reference for display context, `split_by = "none"`).
- Creating a follow-up round automatically closes a non-split source round (`split_by === "none"`). Split source rounds (`split_by !== "none"`) remain open so creating a tiebreak for one topic, class, or division does not lock judging on the remaining slices.

## Consequences

- Judging setup shrinks to shortlist size and ranking mode, with no separate rating engine or naming step.
- Jurors get persistent cross-device Lightroom-style star culling without leaking private triage marks to organizers.
- Results show exactly who picked and ranked each entry rather than hiding disagreements behind an average score, and ties resolve naturally into Round 2 / Round 3 follow-up rounds.
- Because `votes.rank` has a partial unique index `(ballot_id, rank) where rank is not null`, server reordering and unvote compaction clear ranks to `null` inside the transaction before writing `1..k`.
