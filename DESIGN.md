# Design guide

Visual system, layout modes, and interaction rules for Blikka (`v3/web`). Tokens live in `v3/web/src/styles/tokens.css`, button rules in `button.css`, and shared component styles in `ui.css`.

## Aesthetic and color

Blikka uses darkroom and analog film cues rather than generic SaaS chrome. Neutral warm stone grays (`--ui-background`, `--ui-card`, `--ui-muted`) carry almost every screen so photographs stay the only bright elements.

Five semantic accents in `tokens.css` each own one meaning:

- **Safelight (`--color-safelight`, `--color-safelight-ink`).** Primary actions (`data-variant="solid"`), live pulsing indicators (`[data-live]`), open topic dots, blocking validation errors, and urgent countdowns under five minutes.
- **Blue hour (`--color-blue-hour`, `--color-blue-hour-ink`).** Upcoming or scheduled states, info toasts, active timeline steps, and choice-card illustration accents.
- **Leaf (`--color-leaf`, `--color-leaf-ink`).** 100% completion only: completed rolls, confirmed upload beats, `StatusPill` success, and saved states. Partial progress and browse counters stay neutral (`bg-foreground` on light surfaces, `bg-white/90` in darkroom viewers).
- **Golden hour (`--color-golden-hour`, `--color-golden-hour-ink`).** Non-blocking warnings, unsaved change dot in `SaveBar`, star ratings in `StarCullControl`, ranked #1 or favorite crowns, and flagged photo rings.
- **Burn (`--color-burn` / `--ui-destructive`).** Destructive and failure states. Keep `safelight` and `burn` separate; `--color-safelight-ink` leans orange so the two do not collide in dark mode.

Pair every 12% to 15% tinted pill or alert with its `-ink` text token (`text-safelight-ink`, `text-leaf-ink`, `text-blue-hour-ink`, `text-golden-hour-ink`) so contrast stays at or above 4.5:1 in both color schemes.

Analog camera motifs appear as functional structure, not decoration:

- A 3x3 rule-of-thirds grid inside empty photo upload frames (`LiveFocus.ts`).
- Corner-bracket viewfinders (`[data-slot="viewfinder"]`) in `EmptyState.ts` and `ViewfinderNotice` (`BallotViewChrome.ts`).
- Zero-padded frame counters (`04/24`) and EXIF readouts (`f/2 · 1/30 · ISO 1600`) in monospace `tabular-nums`.
- Perforated ticket tears (`[data-slot="ticket-tear"]`) on setup preview cards and dashed-divider receipt slips (`divide-y divide-dashed divide-foreground/15`) on `EntrySlip` (`Finished.ts`) and summary sheets.

## Page modes

Every route belongs to one of four layout modes.

### Landing (`/`)

The hero splits 50/50 on desktop (`lg:grid-cols-2`): a text column on `bg-background` on the left with left-aligned copy and partner logos, paired with a rounded `[data-slot="landing-grain"]` mat on the right framing a real photograph, EXIF telemetry, and a 24-tick roll strip. Display headlines use `font-normal` at `clamp(2.5rem, 4.6vw, 3.9rem)` with tight `-0.035em` tracking. Below the fold, interactive mocks render actual Blikka UI rather than abstract illustrations.

### Participant and public flows (`/e/*`, `/portal/*`, non-darkroom `/judge/*`)

Routes listed in `isMutedSurfaceRoute` set `data-surface="muted"` on `:root`, painting the page in `--ui-muted` so cards lift off the canvas cleanly.

- Single mobile-first column (`max-w-md`, `min-h-svh`), padded with `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
- Primary bottom actions sit in a sticky footer backed by a masked blur veil (`before:bg-muted/80 before:backdrop-blur-xl before:[mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)]`) that falls back to solid `bg-muted` under `prefers-reduced-transparency: reduce`.
- Primary buttons and sheet actions scale to `h-12 text-base` for thumb targets.

### Darkroom photo viewers (`BallotDeck`, `BallotStudio`, `RollLightbox`, `PortalEventLightbox`)

Photo inspection and voting always lock to a full-bleed `h-dvh` near-black canvas (`bg-zinc-950` / `#111110`, `#161614` toolbars, `#0c0c0b` filmstrip) regardless of system light or dark mode, so images are judged without bright chrome bleed.

- Floating photo controls use translucent dark glass (`bg-black/45 text-white backdrop-blur-md`) over top and bottom black scrim gradients.
- Active filter status sits as a centered frosted pill (`bg-black/60 backdrop-blur-xl`) directly above the bottom control dock with the filter label, count, and inline `×`, keeping the top bar clean.
- Swipe viewers advance strictly one photo per swipe, drag, or horizontal trackpad/wheel gesture via a clamped `translate3d` track and latched wheel handler, never unclamped `overflow-x: auto`. Prefetch adjacent frames (`-1`, `+1`, `+2`).

### Dashboard (`/dashboard/*`)

- Navigation sits on `.grain-sidebar` (`w-64` on desktop, left swipe `Drawer` on mobile) while content lifts into a single `bg-sheet` frame (`md:m-2.5 md:ms-1.5 md:rounded-2xl md:shadow-(--dashboard-sheet-shadow) md:[corner-shape:squircle]`).
- Split-pane workspaces (`EventContactSheets`, `EventParticipant`) drop the outer sheet on `lg:` so the live canvas and fixed-width inspector (`21.5rem`) render as adjacent rounded panels.
- Setup flows (`SetupFrame.ts`) split into a clean form column with a sticky footer on the left and a sticky `.grain-panel` preview (`[data-slot="setup-preview"]`) on the right.
- Event overviews use a full-width `ClockIsland` above an asymmetric 12-column grid (`lg:col-span-7` and `lg:col-span-5`) of `rounded-2xl bg-card shadow-(--pane-shadow) [corner-shape:squircle]` islands (`pane`, `quietPane`, `grainPane` in `OverviewShared.ts`).
- Settings screens stack `Section` rows (`Section.ts`) divided by `border-t border-border pt-8` in a two-column grid (`lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]`): title and description on the left, form controls capped at `max-w-xl` on the right. Page-wide edits save through the floating bottom-center `SaveBar` pill rather than per-field jumps.

## Surfaces and elevation

Pick one surface tier from `tokens.css` and `ui.css` instead of stacking ad-hoc borders and shadows:

- **`.grain-sidebar`** for the dashboard navigation rail.
- **`.grain-panel`** (`--grain-panel-bg` + `--grain-panel-shadow`) for large floating preview or feature mats (`SetupFrame`, landing hero).
- **`.grain-card`** (`--grain-card-bg` + `--grain-panel-shadow`, automatically lightened on `data-surface="muted"`) for single focal cards: `Welcome`, `ClosedRegistration`, pre-start waiting cards, empty `LiveFocus` viewfinder, `Finished` `EntrySlip`, `BallotFinished`, `VotingCard`, `PortalSignIn`, and `EventQrDialog`. Use `rounded-3xl [corner-shape:squircle]`. Never put grain behind photos, repeating rows, or form inputs.
- **Plain `bg-card`** with `shadow-(--pane-shadow)` for dashboard islands, grouped mobile form cards (`EntryStepFrame`), and interactive `RollCard` rows; plain `bg-card` without shadow for static lists (`TopicList`) and form controls.
- **`bg-muted/55`** for quiet inset blocks: `StatsTile`, dashed metadata slips inside sheets, and dashed interactive empty states (`[data-slot="island-empty"]`).
- **`--popover-bg` + `--popover-shadow`** for menus, popovers, selects, comboboxes, and dragged sortable rows.

## Typography and numbers

Three fonts are loaded in `styles.css`:

- **`Inter Variable` (`--ui-font-sans`, optical sizing enabled).** All interface copy at `0.875rem` base. Headings tighten tracking as size increases (`-0.01em` section titles, `-0.02em` `PageHeader`, `-0.025em` event welcome `h1`, `-0.035em` landing `h1`). Apply `text-balance` and `wrap-anywhere` on user-authored event, topic, and participant titles so long strings never overflow.
- **`Martian Mono Variable` (`--ui-font-mono`).** Counters (`04/24`, `#042`), countdown timers, EXIF telemetry, file sizes, OTP slots, uppercase micro-labels (`text-[11px] tracking-[0.06em] uppercase`), and KPI values in `StatsTile`. Always include `tabular-nums` on dynamic numbers.
- **`Righteous` (`--font-wordmark`).** Exclusively for `Wordmark.ts`. Never use it for headings or UI text.

## Controls, progress, and overlays

### Buttons (`button.css` and `UiButton`)

All buttons are full pills (`rounded-full`) at `h-9` (`2.25rem`) on desktop to align with inputs, and `h-12` on mobile participant flows. Use variants by visual weight:

- `solid`: lit-from-above safelight gradient. One primary action per screen or card. Use `tone: "success"` (`data-tone="success"`) only for a confirmed submission beat (`LiveFocus`).
- `raised`: lit-from-above neutral bevel. High-emphasis secondary actions that need physical presence without competing with safelight, such as "Choose photos" before hand-in in `LiveRoll`, the receipt CTA in `EntrySlip`, and the circular participant dial in `EventMenu`.
- Default (no variant): quiet neutral fill for standard secondary actions.
- `outline`: hairline pill for toolbar controls (`Edit schedule`, `Close`, icon actions on `ClockIsland`).
- `ghost`: transparent until fine-pointer hover. Use `data-variant="ghost"` for tertiary, close, and inline actions rather than overriding utility classes.
- `destructive`: red treatment reserved for irreversible actions.

Pending states (`data-pending`) hide label text with `color: transparent` so width stays locked and show the centered spinner only after `150ms` so fast actions never flash. Use `data-busy` when a button displays live progress text (`Uploading 42%`) so it stays at full opacity while locked.

### Inputs and segmented controls

Standard text inputs, selects, and pickers sit on `bg-card` with softer `--field-edge` borders and a subtle `0 1px 2px` shadow. Radios, checkboxes, and switches keep 3:1 `--ui-input` borders because the outline is their whole silhouette.

In mobile step flows (`EntryStepFrame`), stack related inputs inside one `rounded-2xl bg-card shadow-(--pane-shadow) divide-y` group with borderless inner inputs and a `focus-within:bg-foreground/[0.025]` row tint.

### Progress bars

- Multi-item and multi-step progress renders as segmented `h-1 flex-1 rounded-full` pills (`SegmentedBar`, `LiveRoll`, `BallotDeck`), bucketed to at most 24 to 30 segments. Keep filled segments neutral until 100% complete, when they turn `bg-leaf`.
- Reserve continuous linear bars (`UploadSheet`) and circular SVG rings (`FocusUploadRing`, `RollCard` `UploadRing`) strictly for byte/file upload progress.

### Dialogs and sheets

- Mobile confirmations (`< 1024px`) and mobile participant drawers use bottom `SheetView` (`Drawer`) with `rounded-t-[1.75rem]`, a centered grab handle, and equal-width `h-12 rounded-full text-base` action buttons (`grid grid-cols-2 gap-3`). Never use centered desktop modals with right-aligned `h-9` buttons on mobile.
- Desktop confirmations use `ConfirmDialogView` (`AlertDialog`), offset from top via `--dialog-top: clamp(1rem, 22dvh, 16rem)`, with right-aligned buttons and explicit confirm verbs ("Delete forever" vs "Delete event"). Over darkroom viewers, override the backdrop to `bg-black/55 backdrop-blur-xs` and drop the container focus ring (`focus-visible:outline-none`).
- Desktop forms use `FormDialogView` or, when inspecting context alongside the page, a detached floating `SideSheetView` (`p-3`, `rounded-[1.125rem]`).
- Summary and info sheets group metadata in one dashed-divider `<dl>` slip (`divide-y divide-dashed divide-foreground/12 rounded-2xl bg-muted/55 px-4`), omit progress bars when `target === 1`, and omit disabled primary buttons.

## Motion and touch hygiene

- Use `--ease-snappy` (`cubic-bezier(0.23, 1, 0.32, 1)`) for UI transitions and `--ease-drawer` (`cubic-bezier(0.32, 0.72, 0, 1)`) for bottom sheets, swipe drawers, and the setup curtain.
- Animate composite properties (`opacity`, `transform`, `scale`, `translate`) with CSS `@starting-style` / `starting:` and `[data-starting-style]` / `[data-ending-style]`. Keep press and exit timings at `120` to `180ms`, entrances at `180` to `260ms`, and drawers at `280` to `340ms`.
- Gate every hover style inside `@media (hover: hover) and (pointer: fine)` so touch taps never stick in a hovered state.
- Add active press compression (`scale` from `0.97` to `0.99`) inside `@media (prefers-reduced-motion: no-preference)`, set `-webkit-tap-highlight-color: transparent` and `touch-action: manipulation`, and expand compact icon controls to at least `44x44px` via a `before:absolute before:-inset-1` or `before:-inset-1.5` pseudo-element without changing layout geometry.
- Under `prefers-reduced-motion: reduce`, degrade slides, blurs, and scales to short opacity fades or instant switches.
- In `LiveFocus`, never snap abruptly out of a finished upload. Sweep the ring to completion, hold a brief `bg-leaf` confirmation beat with the animated checkmark and green button, then fade smoothly into the next topic or `Finished` with `CompletionSeal`.

## Copy and domain conventions

- Voting and photo-picking controls (`PickControl`) never use heart icons. Render plain text when unselected and `IconCheck` when selected.
- Private photo shortlisting uses an icon-only `IconBookmark` / `IconBookmarkFilled` toggle on the viewer dock and `Bookmarked` / `Bokmärkta` in filters and hints. Never use `Save` (ambiguous with download or submission) or `Favorite` (reserved for official favorite picks marked with `IconCrown`).
- Confirmation sheets and dialogs put item or topic context in the subtitle directly under the title and place the irreversible consequence warning on its own line with matching singular/plural copy, never joined with a middot.
- Sponsor strips (`SponsorStrip.ts`) accept separate light and dark logos and wrap light-only logos in `.sponsor-logo-plate` in dark mode so dark marks stay legible.
