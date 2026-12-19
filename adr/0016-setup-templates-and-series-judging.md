# ADR-0016: Setup templates stay out of the schema, and rounds can judge a participant's series

- **Status**: Accepted (judging presets and `judging_*` tables amended by ADR-0020)
- **Area**: API and website (`v3`)
- **Date**: 2026-12-05

> **Amended by ADR-0020**: Setup templates and `target: 'photo' | 'series'` still apply. Per-topic round batch presets and the `judging_rounds` / `judging_entries` / `judging_votes` tables described below were replaced by split rounds and `rounds` / `jurors` / `ballots` / `votes` in ADR-0020.

## Context

ADR-0009 dropped `marathons.mode` so formats are combinations of settings rather than branches in code. That kept the server clean, but left two practical problems for organizers:

- Creating a common event still takes up to nine separate setup questions and does not help set up judging. A single-theme peer-voted event (by-camera) repeats the event name as the topic, skips classes and topic order, and always wants a participant vote. A photo marathon wants 8 or 24 topics, classes with topic ranges, one shortlist round per topic, and one series round per class.
- ADR-0010 keyed `judging_entries` and `judging_votes` to `submission_id`. That works for single-photo rounds, including topic shortlists and peer votes, but cannot judge a participant's full set of photos (an 8-photo or 24-photo series shown on a contact sheet) as one entry.

## Decision

### Templates are setup-time presets, not a column

`competitions` still has no `mode` or `template` column. Picking a template at `/events/new` only chooses which questions to ask, pre-fills sensible defaults, and skips steps that do not apply:

- **Photo marathon**: sets participant numbers to `"typed"` by default (participants enter their own bib number), and asks for the event name, topics (with 8-topic and 24-topic quick-fill helpers), classes (with topic counts inline), divisions, participant numbers, and submission window. Skips topic order, time limits, and per-topic schedules because topics open together.
- **By-camera**: keeps participant numbers on `"assigned"` (generated automatically), asks once for the theme (used as both event name and first topic, with an option to separate them) and when submissions open (defaulting to by hand). Skips topic order, classes, divisions, and numbers, leaving them editable on the draft overview.
- **Start from scratch**: keeps the full question flow from ADR-0009.

Once the draft exists, it is an ordinary competition. Every setting stays editable in Overview, Settings, Topics, Classes, and Divisions.

### Judging presets are suggested from the event's structure

Templates do not pre-create judging rounds during event setup, because topics and classes often change before the event opens and pre-created rounds would drift. Instead, Judging inspects the competition's topics and classes and offers one-click presets:

- **Peer voting** (suggested when there is one topic and no classes): creates a participant `pick` (1 vote) round per topic.
- **Marathon jury** (suggested when there are multiple topics): creates one jury shortlist round (`pick`, up to 10 picks + 1 favorite) per topic, plus one jury series round (`pick`, up to 10 picks + 1 favorite) per class, or one overall series round if the event has no classes.

Presets skip any round that already matches the same `(target, topic_id, class_id)` so running a preset again after adding a topic never duplicates rounds.

### Rounds judge either photos or participant series

`judging_rounds` gains a `target` column: `'photo'` (default) or `'series'`.

- A `'series'` round cannot set `topic_id` (`target = 'photo' or topic_id is null`), because each entry is the participant's whole set of submissions across live topics.
- `judging_entries` gets its own `id` primary key and nullable `submission_id` and `participant_id` columns, with a check constraint enforcing that exactly one is set. Partial unique indexes enforce uniqueness per `(round_id, submission_id)` and `(round_id, participant_id)`.
- `judging_votes` references `(round_id, entry_id)` instead of `(round_id, submission_id)`. Vote limits, favorites, notes, ranking, and tiebreak rounds (`source_round_id` + `entry_ids`) therefore work identically for photo rounds and series rounds.
- Opening a `'series'` round freezes one entry per live participant (filtered by `class_id` and `division_id`) who has at least one submission to a live topic, assigned a randomized entry `number`.
- Each `BallotEntry` carries `{ id, number, photos }` where `photos` has one item in a photo round and all of the participant's live-topic submissions (ordered by topic position) in a series round. Series ballots render each entry as a single contact sheet image (mocked in the website until server-side contact sheet generation produces one image per series) rather than loading every individual photo in the UI.

## Consequences

- Feature code still never branches on an event format; templates only live in the setup flow and preset suggestions in Judging.
- Series tiebreaks work through the same `source_round_id` + `entry_ids` mechanism as photo tiebreaks, inheriting `target` from the source round.
- Series ballots read the participant's live submissions when opened; entries and entry numbers remain frozen when the round opens, matching ADR-0010.
- Renaming `submission_id` to `entry_id` in ballot votes and results updates the OpenAPI contract (`v3/web/src/api.gen.ts`), which only `v3/web` consumes (ADR-0002).
