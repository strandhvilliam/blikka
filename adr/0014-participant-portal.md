# ADR-0014: Participants reach their submissions in a portal at `/portal`, signing in with Google or an emailed code

- **Status**: Proposed
- **Area**: Website (`v3/web`)
- **Date**: 2026-11-29

## Context

When the event closes, a participant's live page (`/e/<slug>/live`) shows that their photos are handed in. Until
now it also listed the photos themselves, so the page was about looking at what you uploaded, not about being done.
Participants will want to see their photos and past events after the day, from any device, and a guest's access to
their registration is a token in one browser (ADR-0004).

ADR-0004 shows participants only Google and "register as a guest", so nobody waits for a code at the event. A guest
who wants their photos later has no way in without Google.

## Decision

- `/portal` is the participant's own page across every event, in English and Swedish like the event pages
  (ADR-0013). Signed in, it lists every published event they have registered for, newest first, and each one opens
  at `/portal/<slug>`. With none, it shows an empty state.
- Signed out, `/portal` offers an emailed code and Google, like Polar's customer portal. This changes ADR-0004's
  table: participants are shown email OTP **in the portal**, after the event day. Registration at `/e/<slug>` still
  shows only Google and guest.
- The finished state of the live page is a congratulation. It keeps the voting card and replaces the photo grid with
  a link to the portal. A signed-in participant gets "View your submissions". A guest gets "Access your submissions",
  which opens `/portal?email=<their registration email>`, so the email field comes filled in.
- A code is sent only when they press "Email me a code", never when `/portal` loads. A refresh or a link preview
  would send it again otherwise, and the Api allows five codes an hour per email.
- Signing in by either method creates the session that takes over every guest registration with that verified email
  (ADR-0004), so a guest who signs in in the portal finds the event they just finished.

## Consequences

- `GET /live/events` lists those events for the live caller (the session, or a guest token). Email OTP was already
  enabled, and the takeover runs on every new session.
- The email in `?email=` ends up in browser history. It is the participant's own address, on their own device.
- A guest who signs in loses their guest token, as with any takeover. The session owns the row from then on, so the
  live page still opens it in that browser.
- The portal is not tied to an event, so it has no event's branding or time zone.
