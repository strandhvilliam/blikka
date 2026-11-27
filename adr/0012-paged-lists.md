# ADR-0012: Lists are paged, and a participant's progress is stored when it changes

- **Status**: Proposed
- **Area**: API and website (`v3`)
- **Date**: 2026-11-26

## Context

The participants page loaded every participant in the event with their progress through each topic,
and searched, filtered, sorted and counted them in the browser. At 5,000 participants and 24 topics
that is 2.9 MB, sent again every 30 seconds while the event is live. The event overview loaded the
same list to draw a chart and show the newest six. Those two panels are gone until the overview is
redone; it now reads its registered count from the first page's `statuses`.

## Decision

### A paged list takes a page and a page size, and says how many there are

```
GET /participants?competition_id=…&page=2&limit=50&query=…&status=working&class_id=…&sorting=-last_submitted_at
→ { items, pagination: { total_count, max_page }, statuses: { … } }
```

- `page` starts at 1, `limit` is at most 100. `PageQuery` and `Pagination` in `server/src/pagination.ts`
  are the shared shape, for this list and the ones that page after it.
- `sorting` is one field, with a minus in front for descending.
- Filters are their own parameters. `class_id=none` and `division_id=none` pick the participants
  without one.
- The website keeps the page, search, filters and sort in the URL.

The participants list also answers `statuses`, how many have each status in the class and division
picked, so the status filter can show its counts without a second request.

### Progress is stored at write time, by the same rules

A participant's status (not registered, not started, working, finished) depends on the time now and,
in a timed sequence, on a chain: a topic opens when the one before it was submitted or ran out of
time, so each person runs on their own clock. Only `availableTopics` knows these rules.

But when each topic opens and closes for someone moves only when something is written: a
submission, or an organizer changing the event's or a topic's times, topics or class ranges. Time
passing doesn't move it, since a topic left alone simply closes at its deadline. So those writes
store three columns on `participants` in their transaction, worked out by `topicWindows` and
`finishesAt` from the same module as `availableTopics`. A submission does it with `saveProgress`
from what it already loaded to check the topic is open; an organizer's change calls
`recordProgress`, which loads it first.

- `submission_count`: topics submitted
- `last_submitted_at`
- `finishes_at`: when the last topic not yet submitted runs out, so nothing is left; null while
  one has no deadline

Status is then a comparison: not registered when `registered_at` is null, not started when
`submission_count` is 0, finished when `finishes_at` is past, otherwise working. The list filters,
counts, searches, sorts and pages in SQL, and works out the topic bars with `availableTopics` for
the page's rows only.

Only participants who have submitted are recomputed on an organizer's change: before someone
submits, the column defaults already read as not started. Changes to topics and classes are
blocked once the event opens, so on the day the writes are the submissions, one participant each.

## Consequences

- A page is about 30 KB instead of the whole event, and a request reads the page's rows plus
  their submissions, whatever the size of the event.
- A submission writes one more row update, and reads nothing more.
- A write that moves topic windows and forgets `recordProgress` or `saveProgress` leaves
  statuses wrong without an error. A test checks that `finishesAt` agrees with `availableTopics` at every moment.
- There is no sort by when someone's open topic closes. Which topic is open moves with time, so
  it can't be a stored column; the status filter answers who is still working, and each row
  still shows when their topic closes.
- The search on the server reads a participant number the way the website's number field does
  (`parseReference`), in two copies.

## Alternatives considered

- **Working out status on every request.** Load everyone in the class and division picked with
  their submissions and run `availableTopics`: about 95 ms at 5,000 participants and 24 topics,
  for every refresh of every organizer, growing with the event.
- **Status in SQL.** A recursive query that repeats `availableTopics` measured about 190 ms at
  5,000 × 24, all of it on the database, and it is a second copy of the rules to keep in step.
