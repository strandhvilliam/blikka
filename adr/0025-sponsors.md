# ADR-0025: Organization-owned sponsor library, event placements, and per-topic sponsors

- **Status**: Accepted
- **Area**: API, Contact sheets, and Website (`v3`)
- **Date**: 2026-12-20

## Context

v2 stored sponsors as raw image keys tied to fixed placement slots on a single marathon (`live-landing`, `contact-sheets`, and two unbuilt `live-success-*` slots). Every upload was forced to `image/jpeg`, replacing a sponsor appended a new row with no delete, contact sheets only supported one sponsor cell in 8- or 24-photo grids, and recurring organizations had to re-upload the same logos for every event.

v3 serves multi-event organizations, runs light and dark surfaces across both the web and five contact sheet paper tones, renders vector-capable PDFs through Typst, and already owns a private R2 bucket (`PhotosBucket`) behind `MediaRoute`.

## Decision

### Organization-owned library

`sponsors` belongs to an `organization` (`sponsors.organization_id`). Each sponsor stores:

- `name` and optional `website_url` (`http://` or `https://`).
- Optional light-surface logo (`logo_key`, `logo_content_type`, `logo_etag`) and optional dark-surface logo (`dark_logo_key`, `dark_logo_content_type`, `dark_logo_etag`).
- Soft deletion (`deleted_at`). Deleting a sponsor detaches it from every competition and clears `topics.sponsor_id` references so deleted brands never appear on live pages or future contact sheets.

### Event attachments and per-topic sponsorship

- `competition_sponsors` attaches organization sponsors to a competition with an explicit `position` (1-based), an optional short `label` (such as "Main partner" or "Prize partner"), a `featured` flag, and four surface toggles: `show_on_welcome`, `show_on_finished`, `show_on_portal`, and `show_on_contact_sheet`.
- `topics.sponsor_id` (nullable FK to `sponsors.id`) lets an organizer assign an organization sponsor directly to a topic. Because `topics` already references `sponsors`, per-topic sponsorships work whether or not that sponsor is also listed in `competition_sponsors`, and changing a topic's sponsor stays allowed after submissions open. Locked topics never leak their sponsor to participants (ADR-0009).

### Storage and media delivery

- Sponsor logos live in the existing `PhotosBucket` under `sponsors/{organizationId}/{sponsorId}/{assetId}` using the same two-step presigned PUT + server-side inspection flow as photo uploads.
- Supported formats are SVG, PNG, WebP, and JPEG up to 5 MB. Raster files are verified by magic bytes; SVGs are checked for a root `<svg>` element and rejected if they contain `<script>`, inline event handlers (`on*=`), `javascript:` URLs, or `<foreignObject>`.
- Logos are served through `MediaRoute` under the `sponsor` variant with `Cache-Control: public, max-age=31536000, immutable` and `Content-Security-Policy: default-src 'none'; sandbox` for SVGs. Each upload generates a new `assetId`, so replacing a logo never serves stale bytes.

### Contact sheet integration

- `ContactSheetConfig` adds `sponsor_placement` (`"none" | "footer" | "cell"`) and `sponsor_cell_position` (`"bottom-right" | "bottom-left" | "top-right" | "top-left" | "center"`).
- `computeContactSheetLayout` reserves either one grid cell (automatically sizing 8 photos + sponsor into 3x3 and 24 photos + sponsor into 5x5) or a bottom-margin footer strip that works for any photo count.
- `configFingerprint` includes a hash of the competition's active contact-sheet sponsor list and logo ETags so adding, reordering, or swapping a sponsor logo automatically flags existing PDFs as outdated.
- Typst embeds SVGs natively as vector graphics and preserves alpha transparency on PNG/WebP logos. On dark paper (`charcoal`, `obsidian`), the renderer picks `dark_logo_key` when set and falls back to `logo_key` on a subtle light plate so dark-ink marks remain legible.

### Participant surfaces

- Event welcome (`/e/:slug`), finished receipt (`/e/:slug/live` finished state), and participant portal (`/portal/:slug`) display matching event sponsors via a shared `SponsorStrip`.
- Unlocked topics with `sponsor_id` display a subtle "Presented by" attribution.
- Judging flows stay free of sponsor logos.

## Consequences

- Multi-event organizations upload each partner once and reuse it across events and topics.
- No extra public bucket or Cloudflare R2 custom domain is required.
- Contact sheet PDFs stay in sync with sponsor changes via the existing staleness mechanism.
