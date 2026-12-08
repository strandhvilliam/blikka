# Design Rules

Product-specific UI taste and conventions for Blikka (`v3/web`). Read alongside `adr/0015-web-architecture.md`.

## Surfaces

- **Floating tactile side/preview panels reuse the `.grain-panel` class (or `--grain-panel-bg` + `--grain-panel-shadow` tokens from `v3/web/src/styles/tokens.css`).**
  Pairs a subtle vertical tonal gradient over `var(--grain)` with a hairline ring, top inner highlight, and soft ambient drop shadow so the panel lifts cleanly off the page in both light and dark modes.
  Why: keeps matte grain surfaces consistent and avoids flat gray panels blending into the background.
  <!-- 2026-12-05: "Let's make the right panel bg pop a bit more. Shadow or anything. Discreet but impactful. Talking about the grain panel part." / "Good, let's store this grain panel pattern somewhere so we can reuse it. I like it" -->

- **Focal participant/live cards reuse `.grain-card` (`--grain-card-bg` + `--grain-panel-shadow` from `v3/web/src/styles/tokens.css`, with a brighter light-mode veil on `:root[data-surface="muted"]`).**
  Used for single focal cards in the live and portal flows (`Welcome`, `ClosedRegistration`, pre-start waiting card, empty `LiveFocus` viewfinder, `EntryReceipt`, `BallotFinished` receipt, `VotingCard`, `PortalSignIn`), while form rows, photo previews, and repeating lists stay on plain `bg-card`.
  Why: softer grain than `.grain-panel` gives focal cards a tactile printed-paper feel without adding noise behind photos or form inputs.
  <!-- 2026-12-06–2026-12-08: "can we try the viewfinder one, but the card below, use the grain from the grain card... Maybe just pull it down slightly less grain." / "perfect. I like them all. implement this design on these pages" -->

- **Multi-item and multi-step progress bars always render as segmented `h-1 flex-1 rounded-full` pills (`@ui-sdk/react/progress` or `<ol>`), capped/bucketed for large counts (`<= 24-30`), never a single continuous line.**
  Reserve continuous progress bars for byte/file upload percentages.
  Why: matches v3's segmented progress pattern (`EntryPage`, `LiveRoll`).
  <!-- 2026-12-02: "let's also make the progress bar match the v3 way of doing a lot of progress, instad of one line it's segmented" -->

## Color

- **Positional and browse progress bars always stay neutral (`bg-white/90` on darkroom surfaces, `bg-foreground` on light surfaces); `bg-leaf` is strictly reserved for 100% task or submission completion.**
  Why: turning a partial browse bar green (for example `05 / 15`) misleads because green signals completion.
  <!-- 2026-12-02: "why green?" -->

## Spacing & layout

- **Summary and info `<Sheet>` drawers group metadata into a single dashed-divider `<dl>` slip (`divide-y divide-dashed divide-foreground/12 rounded-2xl bg-muted/55 px-4`, matching `Finished.tsx`'s `EntryReceipt`), omit progress bars when `target === 1`, and never show a disabled primary CTA inside an info sheet.**
  Why: separate stacked blocks, mixed typography, and unactionable buttons make mobile sheets look cluttered and cramped.
  <!-- 2026-12-02: "Let's totally redesign this, looks cluttered and clamped" -->

- **Active filter status in full-bleed darkroom viewers renders as a frosted floating pill (`bg-black/60 backdrop-blur-xl`) centered directly above the bottom control dock (filter label, count, and subtle inline `×`), never as a colored close button beside the top bar.**
  Why: keeps the top bar clean and mirrors Safari's bottom floating pill pattern.
  <!-- 2026-12-02: "that close filter button looks horrendous, let's show a pill above the bottom controlpanel. like safari shows a bil with the url. that should show if a filter is applied or not" -->

## Interaction

- **Full-screen photo swipe viewers always advance strictly one photo per swipe, drag, or horizontal trackpad/wheel gesture (clamped GPU `translate3d` track + latched wheel handler, never unclamped `overflow-x: auto`) and prefetch adjacent photos (`-1`, `+1`, `+2`).**
  Why: hard flicks must move one photo at a time, and switching photos should not feel like it is loading.
  <!-- 2026-12-02: "I just want to scroll one at a time" / "also can we prefetch the next and prev image so the loading is not being feeled?" -->

- **Confirmations on mobile (`< 1024px`) always use `<Sheet>` with equal-width `h-12 rounded-full text-base` buttons (`grid grid-cols-2 gap-3`), never centered `<AlertDialog>` modals with right-aligned desktop `h-9` buttons. Over dark full-bleed canvases, desktop `<AlertDialogBackdrop>` uses `bg-black/55 backdrop-blur-xs` and `<AlertDialogContent>` drops the container focus ring (`focus-visible:outline-none`).**
  Why: small right-aligned desktop buttons do not fit mobile phones, and light-mode `--ui-overlay` (`rgb(21 21 21 / 0.2)`) barely dims a dark photo canvas.
  <!-- 2026-12-02: "i don't think these buttons are fit for a mobile phone. Also, why don't these have the same backdrop as the other dialogs, that white-ish backdrop." -->

- **Voting and photo-selection buttons (`Vote for this photo`, `Pick`/`Picked`) never use heart icons (`IconHeart`, `IconHeartFilled`); render plain text when unselected and `IconCheck` when selected.**
  Why: dropped per product taste in favor of plain competition/voting controls.
  <!-- 2026-12-02: "let's drop the heart" -->

## Copy

- **Local/private photo shortlisting uses an icon-only `IconBookmark` / `IconBookmarkFilled` toggle on the photo dock and `Bookmarked` / `Bokmärkta` in filters and hints — never `Save`/`Saved` and never `Favorite`/`Favorit` (reserved for official submitted favorites).**
  Why: `Save` is ambiguous with downloading a photo or saving a vote, and `Favorite` collides with official favorite picks.
  <!-- 2026-12-02: "Is 'saved' really the best word for this?" -> "favorite?" -> "nah let's go with the bookmark one" -->

- **Confirmation sheets and dialogs place item or topic metadata in the subtitle directly under the title and render the consequence warning on its own standalone line with matching singular/plural copy — never joined with a middot (`·`).**
  Why: separating item context from the irreversible warning formats cleanly and avoids cramped middot sentences.
  <!-- 2026-12-02: "Think we can format this text better" -->
