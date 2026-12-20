# ADR-0026: Organization avatars, public brand media URLs, and nested live organization metadata

- **Status**: Accepted
- **Area**: API, Media, Emails, and Website (`v3`)
- **Date**: 2026-12-21

## Context

Organizations in `v3` only have a `name` and `slug`. In the dashboard switcher they render as a single-letter `Monogram`, and on participant-facing surfaces (`/e/:slug`, `/portal`, `/portal/:slug`, live event popover, and invitation emails) they render as plain text.

ADR-0025 established an R2 upload, magic-byte inspection, and `MediaRoute` delivery pipeline for sponsor logos, but every `MediaRoute` URL is signed with a 1-hour expiry (`MEDIA_URL_TTL_SECONDS = 3_600`). Signed expiring URLs work for live web views, yet fail in emails opened hours or days later and in social link previews (`og:image`).

## Decision

### Single square organization avatar

Each organization stores an optional square avatar directly on `organizations`:

- `avatar_key` (`text`, nullable)
- `avatar_content_type` (`text`, nullable)
- `avatar_etag` (`text`, nullable)

Uploads follow the two-step presigned PUT + server commit pattern under `organization:write`:

- `POST /organizations/:id/avatar/prepare`
- `POST /organizations/:id/avatar/commit`
- `DELETE /organizations/:id/avatar`

Objects are stored in the existing `PhotosBucket` at `organizations/{organizationId}/{assetId}` with a fresh UUID per upload so replacements never serve stale cache entries. The server accepts raster PNG, JPEG, and WebP up to 5 MB verified by magic bytes (sharing the logo inspection helper with sponsors). The web uploader also accepts `.svg` files and rasterizes them to a 512x512 PNG on a client canvas before upload so email clients and link-preview crawlers always receive a supported raster format.

### Public immutable brand asset delivery

`MediaVariant` splits into HMAC-signed private variants (`thumb`, `view` under `photos/*`) and unsigned public brand variants:

- `avatar`: 256x256 square (`fit: "cover"`), `image/webp` for web UI surfaces (`organizations/*`).
- `avatar-png`: 512x512 square (`fit: "cover"`), `image/png` for emails and `og:image` (`organizations/*`).
- `sponsor`: passthrough original SVG/PNG/WebP/JPEG (`sponsors/*`), amending ADR-0025 so sponsor logos are served from unsigned public URLs too.
- `sponsor-png`: 512px `fit: "scale-down"` `image/png` (`sponsors/*`) for raster sponsor logos when needed in future emails or link previews (SVGs pass through without invoking `ImageTransformer`).

`MediaRoute` skips HMAC token verification for public variants (while keeping HMAC mandatory for private `photos/*` variants), validates the variant's required prefix and path segments, lazily transforms and persists transformable variants in R2, and serves them with `Cache-Control: public, max-age=31536000, immutable` and Cloudflare Edge Cache.

Public brand URLs resolve their origin via `RequestOrigin` (falling back to the configured public `baseUrl` outside HTTP requests), matching `signUrl` across production, preview, and dynamic local dev ports.

### Nested `organization` on live responses

`LiveCompetition` and `LiveEvent` replace flat `organization_name` with a nested `organization` struct:

- `LiveEvent.organization`: `{ name, avatar_url }`
- `LiveCompetition.organization`: `{ name, avatar_url, social_avatar_url }`

`Organization` and `ReceivedInvitation.organization` add `avatar_url`.

### Surfaces

- **Event welcome (`/e/:slug`)**: shows a centered square `OrgAvatar` above the event title when `avatar_url` is set (keeping the text-only hero when unset) and emits `og:title`, `og:description`, `og:image` (`social_avatar_url`), and `twitter:card="summary"`.
- **Dashboard & onboarding**: replaces `Monogram` with `OrgAvatar` (falling back to `Monogram` when unset) in the sidebar switcher, mobile breadcrumb, org menu, and invitation lists.
- **Organization settings**: adds a Profile image section with square preview, upload/replace (including `.svg` rasterization), and remove controls.
- **Participant portal & live popover**: shows a compact `OrgAvatar` on portal event rows, portal event headers, and the live `EventMenu` popover.
- **Emails**: `organizationInvitationEmail` and `jurorInvitationEmail` render the 512px PNG avatar next to the email header when set.
- **Judging and live capture screens**: stay uncluttered without organization avatars.

## Consequences

- Organization avatars work consistently across web UI, emails, and link previews with no extra public bucket or custom domain.
- Replacing or deleting an organization avatar removes the previous source object and both cached variants best-effort.
- Private participant photos remain strictly HMAC-gated on `MediaRoute`.
