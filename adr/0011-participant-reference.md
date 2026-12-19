# ADR-0011: A participant has a reference, a number that identifies them in an event but proves nothing

- **Status**: Proposed
- **Area**: API and website (`v3`)
- **Date**: 2026-11-22

## Context

The old app gives every participant a `reference`, a 1 to 4 digit number unique per domain. In a
marathon the participant types the number on their card as the first step of uploading, and
staff type or scan it to check them in. Files and exports are named after it. Typing a number is
the only thing that ties a person to a participant: anyone who types a used number and confirms a
"double-check your number" dialog replaces that participant's details and photos.

v3 identifies a participant by their session or guest token (ADR-0004). It has no number
that people can read, say or print, and no way for an organizer to add participants before the
event, for example from a ticket system.

## Decision

### The reference is a number per event

`participants.reference` is an integer, unique per competition among live participants. It is what
people see and say: on a card, a bib, a ticket, in the dashboard and in "what's your number?".
The website calls it the **participant number**.

An event can set a prefix of 1 to 5 letters, shown with a dash: `SW` makes 142 read `SW-142`.
It can also pad numbers with zeros to 3, 4 or 5 digits: 4 makes 42 read `SW-0042`. Both are
formatting, so they can change at any time without touching any row. Whether cards are already printed is the organizer's call. The website reads
and formats numbers (`web/src/lib/reference.ts`); the Api only takes and returns integers. Input is read back the same way: `SW-142`, `sw142`, `0142` and `142`
are all 142 in an `SW` event.

### Blikka assigns the next number unless someone gives one

A new participant gets the highest reference in the event plus one. Deleted participants count,
so a removed person's number is never handed to someone new, and a file or note that says 57
keeps meaning one person. An organizer can still give a deleted participant's number to someone
by hand.

Registering locks the competition row (`for no key update`) before taking the next number, so two
registrations at once can't get the same one. The lock doesn't block inserts that only reference the
competition.

An organizer can change a participant's reference. Events that print their own cards or import
tickets set references themselves.

### The reference identifies, it doesn't prove

Typing a number says which participant someone claims to be. Ownership is still proved as in
ADR-0004, by a session or guest token. The number never takes over a registration someone has already
made.

- An event can let participants **type the number they were given**, as in the old marathons
  (`reference_mode` `typed`, asked in the event setup and in Settings, fixed once submissions
  open because participants already got their numbers one way). The event page then starts with the
  number, and a public lookup says only whether it is free, added in advance or already registered.
  A free number registers them with that number. A registered number stops them, and the owner gets it
  back by signing in or using their own phone. The number rides in the URL (`?number=142`), so it
  survives Google sign-in and a QR code on a printed card can carry it.
- An organizer can **add participants in advance**, by hand or by import, with a name, email and
  optionally a class, division and number. In a `typed` event the number is required, since it
  has to match the card they hand out; otherwise blank takes the next one. `registered_at` is null
  until the person registers, and such rows don't count as registrations and don't stop an event going
  back to a draft. A guest claims the row with its number and email together, in both modes: an
  email alone can be guessed. In an `assigned` event the guest fills in the usual form, and when
  the email matches a row added in advance the Api answers `ReferenceRequired` and the page asks
  for the number from their ticket or card. A wrong pair is `RegistrationMismatch`. A signed-in
  participant claims the row for their verified email by registering for that event, whatever number
  they typed. Signing in elsewhere doesn't claim it (ADR-0004's takeover skips rows not yet
  registered), so an account never gets quietly attached to an event the person hasn't come to. The
  organizer's name, number, class and division stay; the participant only picks a class or
  division left open.

## Consequences

- Every place that creates a participant gives it a reference: registering, adding in advance, import
  and the seed.
- References are numbers. A ticket system's alphanumeric ticket ID doesn't fit and would need its
  own column (`external_id`) when an integration needs it.
- A typo in "type your number" mode can take someone else's free number. The rightful owner sees
  "already registered" and an organizer changes one of the two references.
- Judging shows entries by a deterministic shuffled number per round (ADR-0020), not by the reference, so voters
  who know people's bibs can't tell whose photo it is.

## Alternatives considered

- **Any text as the reference.** Fits ticket codes and custom formats, but needs a collation to
  sort, a regex to find the next number, and rules for comparing what people type. A number with
  a prefix covers the formats events use.
- **Four digits, padded, as in the old app.** Caps an event at 9999 and stores formatting.
- **Random numbers, as the old app did in by-camera mode.** Needs retries on collision, and
  sequential numbers sort, split into ranges and tell an organizer roughly when someone registered.
- **The number as proof, as in the old app.** No account or token needed, but anyone can replace
  anyone's registration by typing their number.
