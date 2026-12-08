# ADR-0004: Participants register through one flow, as a guest or with Google, and own their participant row by session or guest token

- **Status**: Proposed
- **Area**: API and website (`v3`)
- **Date**: 2026-11-10

## Context

Most participants are not technical. They register on their phone at the event, often over mobile
data, and every step that can fail there becomes a support request for the organizer and for us.
Many of them come back week after week, and for them retyping the same details each time is the
main friction.

ADR-0001 says a participant is not a role: they own their own participant row, through
`participants.user_id` or a guest upload token, and participant routes check ownership. It does
not say how a guest gets that token, how a guest participant relates to an account, or which
sign-in methods participants see. The `participants` table already allows guests (`user_id` is
null) and has a unique `(competition_id, email)`. v3 has no participant routes yet, so we can
settle this before building them.

## Decision

### One registration flow for guests and signed-in participants

There is one set of participant routes and one set of participant pages. What a participant does
after registering (upload, submit, see status) is the same code whether they are a guest or signed
in. The only fork is at registration:

| | Signed in | Guest |
|---|---|---|
| Name and email | Taken from the account. Anything in the request body is ignored | Typed in the form, required |
| `participants.user_id` | The user | Null |
| Proves ownership with | The session | The guest token returned on registration |

Emails are stored lowercased, so the unique `(competition_id, email)` cannot be bypassed by
case. A user is at most one participant per competition, and a participant belongs to one
competition: someone who comes back to the next event is a new participant under the same user.

### When participants can register

Participants can register only for a published competition (ADR-0009), from `published_at` until
`closes_at`, or for as long as `closes_at` is null. Participants open it at `/e/<slug>`, the event
page. A draft answers the same 404 as an event that doesn't exist. Once anyone has registered, the
competition can't be unpublished, so nobody loses an event they joined.

### Participants have their own routes, under `/live`

Participants call the same flat resources as organizers (ADR-0006), under `/live`, with their own
response shapes:

```
GET  /live/competitions/:slug               a published competition
POST /live/participants                     register
GET  /live/participants?competition_id=…    the caller's own participants
GET  /live/participants/:id                 one of them
```

Submissions follow as `/live/submissions`. A path never means one thing to an organizer and
another to a participant, and the two views of the same rows can grow apart.

The prefix is `live`, as in the original app. It names the participant side of the Api, the way
the dashboard names the organizer side. Entry is kept for a photo in a judging round (ADR-0010),
so it means one thing.

### Ownership is checked in one place

Every `/live` route reads through one scope: the rows whose `user_id` is the session's user, or
whose `guest_token_hash` matches the request's guest token. A caller with neither owns nothing.
`requireParticipantOwner(caller, participantId)` is that scope for one row, and a 404 otherwise.
Phase rules from ADR-0001 (uploads only while the competition is open) still apply after it.

Listing the caller's participants in a competition replaces remembering a participant id, so a
signed-in participant finds their registration on any device.

- The guest token is random, prefixed `blikka_pgt_`. On guest registration the Api sets it in a
  per-competition `HttpOnly` cookie (`blikka_guest_<competition id>`, `SameSite=Lax`, `Path=/`,
  1-year `Max-Age`, `Secure` and `Domain=<website>` in prod, matching Better Auth's session cookie)
  and sends it in the `set-guest-token` response header for non-browser clients. Because the cookie
  is set by an HTTP response rather than `document.cookie`, Safari ITP does not cap it at 7 days,
  and page scripts cannot read it. Because `Domain` and `Path` cover the website too, SSR forwards
  it to the Api so returning guests still see their registration in the first response. Only its
  SHA-256 hash is stored, in a nullable `participants.guest_token_hash` column. Revoking it sets
  the column to null.
- Browsers send their `blikka_guest_*` cookies automatically; non-browser clients send
  `Authorization: Bearer blikka_pgt_…`. The `/live` and `/ballots` middleware pick prefixed bearers
  out before Better Auth sees them, and enforce strict precedence: a juror bearer wins over a
  signed-in session, and a signed-in session wins over guest cookies, so an unclaimed guest cookie
  on a shared device never leaks into a signed-in user's `/portal` or event page. The Api expires
  `blikka_guest_<competition id>` when a guest removes their entry, when a signed-in user registers
  for that event, or when `GET /portal/live/participants?competition_id=…` returns empty for an
  unsigned caller who sent it.

### A verified email takes over a guest participant

Guests never confirm their email. When a signed-in user registers for a competition where a guest
row with their verified email already exists, they do not get "email already taken". They take
over that row:

1. `user_id` is set to the user.
2. `name` is set to the account's name, unless the account has none.
3. `guest_token_hash` is set to null, so whoever holds the guest token loses access.
4. Uploads already on the row stay. The user keeps or replaces them.

Usually the guest and the user are the same person, who simply continues. If someone else
registered with their email first, the real owner gets the row back and replaces the uploads. An
organizer can remove the participant when that is not enough.

Google and the emailed sign-in code both give a verified email, so this works for every
signed-in participant.

### Guests are one-offs until they sign in

A guest is never asked to confirm their email or make an account. Each registration stands alone,
and a participant who comes back as a guest registers anew each time.

Whenever a session is created (Google or code), every guest participant with the user's verified
email becomes theirs, in every competition, by the takeover above. Registering signed in applies
the same claim, for a guest registration made after the session was. A competition where the user
is already a participant is skipped. So someone who registered as a guest several times with the
same email gets all of those registrations the first time they sign in, for example to see their
history. Linking only ever follows a verified email, so typing someone's address never joins their
history.

### Sign-in methods per audience

| Audience | Shown | Why |
|---|---|---|
| Participants (`/e/<slug>`) | Google, and "register as a guest" | No code to wait for at the event. Anyone without Google registers as a guest, so nobody is locked out. They get an account, with their guest registrations, whenever they sign in later |
| Organizers (`/login`) | Google, with email OTP as fallback | Many clubs and municipalities use Microsoft or their own domain. Without OTP they cannot sign in at all |
| Jury | Neither | Invite token, as in ADR-0001 |
| Local dev | Email OTP, Google optional | The code is logged in the terminal, so dev needs no Google credentials |

Email OTP stays enabled in the Api. Not showing it to participants is a choice in the website,
not a restriction: the endpoint stays reachable.

### A participant who already registered goes straight to their registration

Before showing "Google / register as a guest", `/e/<slug>` asks
`GET /live/participants?competition_id=…` with whatever the browser holds: the session cookie,
and the guest token it kept for this competition. One call covers both, because the scope reads
either. If a participant comes back, the page opens it. Only an empty list shows the choice.

The website keeps one guest token per competition, since each guest registration has its own. A
token that no longer owns anything, because a sign-in claimed the row, comes back as an empty
list: the website drops it and shows the choice, and signing in finds the registration.

### Returning guests do not retype their details

The website remembers a guest's name and email in the browser and fills in the registration form
next time on the same device. This is a convenience with no auth meaning. The Api still treats each
registration as a new guest.

### Accepting the terms

Registering, as a guest or signed in, needs `accept_terms: true`, and the Api writes the time to
`participants.terms_accepted_at`. Claiming a row added in advance sets it too, and a row an organizer
added stays null until its participant registers. The website asks beside the registration's submit
button and sends the box's own value, so their entry in the event is stored only once they tick it.

Blikka's own terms and privacy policy are a separate agreement, made by continuing on the welcome
screen, whose sign-in buttons say so. The server stamps the time on `user.terms_accepted_at` when
the account is created, by Google or an emailed code, and a sign-up can't set it. Accounts made
before this are null. When Blikka's terms change, compare it with the terms' date and ask again
(with a version later). The Api doesn't expose it.

## Consequences

- Upload, submission and status logic exist once. Adding a sign-in method touches registration and
  the `/live` scope, nothing else.
- A guest who clears their browser or changes phone loses access to their registration until they
  sign in with the same email (which takes it over) or ask the organizer.
- The guest token is sent to the website on every request, not only to the Api, so anything there
  that logs request headers sees it.
- Signing in anywhere while an event is running takes over that event's guest registration, so the
  browser that registered as a guest loses it. It is the same person, now signed in elsewhere.
- Someone can block a person's email in a competition by registering with it first. The owner gets
  the row back by signing in.
- Participants without Google get an account, and their history across competitions, by signing
  in with an emailed code. Until they do, they are guests.

## Alternatives considered

- **Separate routes for guests and signed-in participants.** The same upload and status logic in
  two places, which drift apart. The difference is a few lines in one ownership check.
- **Email OTP for guests too.** Removes email squatting, but puts a code that may land late or in
  spam in front of every participant at the event, to stop something rare and low-stakes.
- **Drop email OTP entirely.** Locks out organizers without Google, and local dev would need
  Google credentials again.
- **One `/participants` for organizers and participants.** One path answering under two
  permission models: an organizer could list a row and then get a 404 for it, and both views of
  the same rows would have to share one shape.
- **Linking guest registrations by email without confirming it.** Anyone typing your address would
  join your history, or see it.
- **Emailing every guest a sign-in link after registering.** Gives each guest an account straight
  away, but adds a flow at the event that nobody needs there, and opening the link in another
  browser takes the row away from the one that registered. Linking can wait until someone signs in.
- **Guest token in its own `X-Participant-Token` header.** A second credential header next to
  `Authorization`, when the prefix already tells a guest token from a session token.
- **The guest token in `localStorage`.** What v3 first used. The server can't read it, so the page
  rendered empty and moved when the registration arrived after hydration.
- **A JS-set guest cookie (`document.cookie`) sent as `Authorization: Bearer`.** What v3 first
  used. Safari ITP caps client-written cookies at 7 days, logging out guests who registered more
  than a week before an event, and any XSS could read the token. Replaced by the Api-set
  `HttpOnly` cookie above.
- **Accepted terms in a cookie on the website.** What v3 first used. It kept the box ticked through
  Google sign-in, but nothing recorded that the participant had accepted.
- **`/entry` as the prefix.** What v3 first used. Entry also meant the act, the participant row, the
  page and a photo in judging, so it is kept for the photo alone.

## Open questions

- Sign in with Apple. Many participants are on iPhones without a Google account. Add it when
  support requests show they want an account, not before.
- A per-competition "require verified email" setting, for competitions with prizes where
  registering as someone else matters. Not needed yet.
