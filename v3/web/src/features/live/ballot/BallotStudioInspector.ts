import { Popover } from "effect/ui/kit";
import {
  IconBookmark,
  IconBookmarkFilled,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCrown,
  IconCrownFilled,
  IconFilterOff,
  IconKeyboard,
  IconMaximize,
  IconMessage,
  IconStarFilled,
} from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { entryLabelText, entryMetaText, NoteField } from "../BallotControls.ts";
import { entryImageUrl, isFavoriteVote, padEntry } from "../BallotView.logic.ts";
import {
  BallotStudioDef,
  darkPopoverSurface,
  StudioFilmstripMount,
  StudioMessage,
  type StudioViewState,
} from "./BallotStudio.def.ts";
import { DarkroomStarCullBar, KeyCap, ShortcutRow, studioToggle } from "./BallotStudioControls.ts";

const FILMSTRIP_HALF_WINDOW = 22;

export const StudioInspectorFragment = BallotStudioDef.fragment((h, state: StudioViewState) => {
  const { detail, entries, allEntries, activeIndex, locked, showNotes, submitting } = h.props;

  const {
    model,
    isJury,
    isSeries,
    single,
    votesById,
    starsById,
    savedIds,
    current,
    hasPrev,
    hasNext,
    hasActiveFilter,
  } = state;

  const { ballot, votes } = detail;
  const { ranking, shortlist_size } = ballot;

  const currentVote = current ? votesById.get(current.id) : undefined;
  const currentStars = current && isJury ? (starsById.get(current.id) ?? null) : null;
  const currentSaved = current !== null && !isJury && savedIds.has(current.id);
  const currentPicked = currentVote !== undefined;
  const currentFav = isFavoriteVote(currentVote, ranking);
  const pickFull = !single && !currentPicked && votes.length >= shortlist_size;

  const stripStart = Math.max(
    0,
    Math.min(activeIndex - FILMSTRIP_HALF_WINDOW, entries.length - FILMSTRIP_HALF_WINDOW * 2),
  );

  const stripEnd = Math.min(entries.length, stripStart + FILMSTRIP_HALF_WINDOW * 2 + 1);
  const stripEntries = entries.slice(stripStart, stripEnd);

  return h.div.class("flex min-h-0 flex-1 flex-col").children(
    h.div.class("group relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-12 py-4").children(
      hasActiveFilter
        ? h.div
            .class(
              "absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/14 bg-black/65 py-1 ps-3 pe-1.5 text-xs text-white/90 shadow-[0_6px_20px_rgb(0_0_0/0.35)] backdrop-blur-xl",
            )
            .children(
              h.span
                .class("font-mono tabular-nums")
                .children(m.vote_showing_count({ shown: entries.length, total: allEntries.length })),
              h.button
                .attr("type", "button")
                .class(
                  "inline-flex h-5 items-center gap-1 rounded-full bg-white/12 px-2 text-[0.6875rem] font-medium text-white transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22",
                )
                .on("click", StudioMessage.ResetFilters())
                .children(m.vote_filter_clear()),
            )
        : null,
      !current
        ? h.div.class("flex flex-col items-center gap-3 text-center").children(
            IconFilterOff(h, { size: 24, stroke: 1.5, class: "text-white/40" }),
            h.p.class("text-sm text-white/60").children(m.vote_filter_empty()),
            UiButton(h, {
              onClick: StudioMessage.ResetFilters(),
              children: m.vote_filter_show_all(),
            }),
          )
        : [
            h.img
              .key(current.id)
              .attrs({
                src: entryImageUrl(current, isSeries, "full"),
                alt: entryLabelText(current, isSeries),
                decoding: "async",
                fetchpriority: "high",
              })
              .class(
                "max-h-full max-w-full cursor-zoom-in rounded-md object-contain shadow-[0_24px_64px_-24px_rgb(0_0_0/0.85)] select-none",
              )
              .on("click", StudioMessage.OpenedFullscreen()),
            currentVote || currentSaved || currentStars !== null
              ? h.div
                  .class("pointer-events-none absolute top-4 right-5 flex items-center gap-1.5")
                  .children(
                    currentStars !== null
                      ? h.span
                          .class(
                            "inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 font-mono text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur-md",
                          )
                          .children(IconStarFilled(h, { size: 12, class: "text-golden-hour" }), String(currentStars))
                      : null,
                    currentSaved
                      ? h.span
                          .class(
                            `inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shadow-md ${
                              currentVote
                                ? "bg-black/75 text-white ring-1 ring-white/15 backdrop-blur-md"
                                : "bg-white text-black"
                            }`,
                          )
                          .children(IconBookmarkFilled(h, { size: 12 }), m.vote_saved_maybe())
                      : null,
                    currentVote && ranking === "ranked" && currentVote.rank !== null
                      ? h.span
                          .class(
                            `inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs font-semibold shadow-md tabular-nums ${
                              currentVote.rank === 1 ? "bg-golden-hour text-black" : "bg-white text-black"
                            }`,
                          )
                          .children(
                            currentVote.rank === 1 ? IconCrownFilled(h, { size: 12 }) : null,
                            `#${currentVote.rank}`,
                          )
                      : null,
                    currentVote && currentFav
                      ? h.span
                          .class(
                            "inline-flex items-center gap-1 rounded-full bg-golden-hour px-2.5 py-1 text-xs font-semibold text-black shadow-md",
                          )
                          .children(IconCrownFilled(h, { size: 12 }), m.vote_favorite())
                      : null,
                    currentVote && ranking !== "ranked" && !currentFav
                      ? h.span
                          .class(
                            "inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-black shadow-md",
                          )
                          .children(IconCheck(h, { size: 12, stroke: 2.6 }), m.vote_picked())
                      : null,
                  )
              : null,
            hasPrev
              ? h.button
                  .attr("type", "button")
                  .attr("aria-label", isSeries ? m.vote_prev_series() : m.vote_prev_photo())
                  .class(
                    "absolute top-1/2 left-4 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white opacity-0 backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.95] motion-reduce:transition-[opacity,background-color] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/20",
                  )
                  .on("click", StudioMessage.ChangedIndex({ index: activeIndex - 1 }))
                  .children(IconChevronLeft(h, { size: 20 }))
              : null,
            hasNext
              ? h.button
                  .attr("type", "button")
                  .attr("aria-label", isSeries ? m.vote_next_series() : m.vote_next_photo())
                  .class(
                    "absolute top-1/2 right-4 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white opacity-0 backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.95] motion-reduce:transition-[opacity,background-color] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/20",
                  )
                  .on("click", StudioMessage.ChangedIndex({ index: activeIndex + 1 }))
                  .children(IconChevronRight(h, { size: 20 }))
              : null,
          ],
    ),
    current
      ? h.div
          .class(
            "relative z-10 flex h-14 shrink-0 items-center justify-between gap-4 border-t border-white/[0.08] bg-[#161614] px-5",
          )
          .children(
            h.div.class("flex min-w-0 items-center gap-2.5").children(
              h.span
                .class("font-mono text-sm font-semibold text-white tabular-nums")
                .children(`#${padEntry(current.number)}`),
              h.span.class("truncate text-xs text-white/55").children(entryMetaText(current, isSeries)),
              h.span.attr("aria-hidden", "true").class("h-3.5 w-px shrink-0 bg-white/12"),
              h.div.class("flex items-center gap-1").children(
                h.button
                  .attr("type", "button")
                  .attr("aria-label", isSeries ? m.vote_prev_series() : m.vote_prev_photo())
                  .disabled(!hasPrev)
                  .class(
                    "flex size-7 items-center justify-center rounded-full text-white/65 transition-[scale,background-color,color] duration-130 disabled:opacity-30 motion-safe:active:scale-[0.94] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white",
                  )
                  .on("click", StudioMessage.ChangedIndex({ index: activeIndex - 1 }))
                  .children(IconChevronLeft(h, { size: 15 })),
                h.span
                  .class("min-w-12 text-center font-mono text-xs text-white/50 tabular-nums")
                  .children(`${padEntry(activeIndex + 1)}/${padEntry(entries.length)}`),
                h.button
                  .attr("type", "button")
                  .attr("aria-label", isSeries ? m.vote_next_series() : m.vote_next_photo())
                  .disabled(!hasNext)
                  .class(
                    "flex size-7 items-center justify-center rounded-full text-white/65 transition-[scale,background-color,color] duration-130 disabled:opacity-30 motion-safe:active:scale-[0.94] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white",
                  )
                  .on("click", StudioMessage.ChangedIndex({ index: activeIndex + 1 }))
                  .children(IconChevronRight(h, { size: 15 })),
              ),
            ),
            h.div.class("flex items-center gap-2").children(
              isJury
                ? [
                    DarkroomStarCullBar(h, {
                      entryNumber: current.number,
                      stars: currentStars,
                      disabled: locked,
                      onChange: (stars) => StudioMessage.SetStar({ entryId: current.id, stars }),
                    }),
                    h.span.attr("aria-hidden", "true").class("mx-0.5 h-4 w-px shrink-0 bg-white/12"),
                  ]
                : null,
              single
                ? [
                    !isJury
                      ? studioToggle(h, {
                          pressed: currentSaved,
                          disabled: locked,
                          "aria-label": m.vote_save_for({ entry: m.vote_entry({ n: current.number }) }),
                          onClick: StudioMessage.ToggledSaved({ entryId: current.id }),
                          class: `inline-flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-medium transition-[scale,background-color,border-color,color] delay-0 duration-130 ease-(--ease-snappy) disabled:opacity-40 motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] ${
                            currentSaved
                              ? "border-white bg-white text-black"
                              : "border-white/16 bg-white/[0.07] text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14"
                          }`,
                          children: [
                            currentSaved ? IconBookmarkFilled(h, { size: 14 }) : IconBookmark(h, { size: 14 }),
                            h.span(currentSaved ? m.vote_saved_maybe() : m.vote_save_maybe()),
                            KeyCap(h, { label: "B", dark: !currentSaved }),
                          ],
                        })
                      : null,
                    !locked
                      ? UiButton(h, {
                          variant: "solid",
                          disabled: submitting,
                          onClick: StudioMessage.RequestedSubmit(),
                          class: "h-9! px-4! text-xs!",
                          children: isSeries ? m.vote_choose_series() : m.vote_choose_photo(),
                        })
                      : null,
                  ]
                : [
                    studioToggle(h, {
                      pressed: currentPicked,
                      disabled: locked || pickFull,
                      onClick: currentPicked
                        ? StudioMessage.Unvoted({ entryId: current.id })
                        : StudioMessage.Voted({ entryId: current.id, body: {} }),
                      class: `inline-flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-medium transition-[scale,background-color,border-color,color] delay-0 duration-130 ease-(--ease-snappy) disabled:opacity-40 motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] ${
                        currentPicked
                          ? ranking === "ranked" && currentVote.rank === 1
                            ? "border-golden-hour bg-golden-hour text-black"
                            : "border-white bg-white text-black"
                          : "border-white/16 bg-white/[0.07] text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14"
                      }`,
                      children: [
                        currentPicked ? IconCheck(h, { size: 14, stroke: 2.6 }) : null,
                        h.span(
                          currentPicked
                            ? ranking === "ranked" && currentVote.rank !== null
                              ? `#${currentVote.rank} · ${m.vote_picked()}`
                              : m.vote_picked()
                            : m.vote_pick(),
                        ),
                        KeyCap(h, { label: "S", dark: !currentPicked }),
                      ],
                    }),
                    ranking === "favorite"
                      ? studioToggle(h, {
                          pressed: currentFav,
                          disabled: locked || (!currentPicked && pickFull),
                          onClick: StudioMessage.Voted({
                            entryId: current.id,
                            body: { favorite: !currentFav },
                          }),
                          class: `inline-flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-medium transition-[scale,background-color,border-color,color] delay-0 duration-130 ease-(--ease-snappy) disabled:opacity-40 motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] ${
                            currentFav
                              ? "border-golden-hour bg-golden-hour text-black"
                              : "border-white/16 bg-white/[0.07] text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14"
                          }`,
                          children: [
                            currentFav ? IconCrownFilled(h, { size: 14 }) : IconCrown(h, { size: 14 }),
                            h.span(currentFav ? m.vote_favorite_marked() : m.vote_mark_favorite()),
                            KeyCap(h, { label: "W", dark: !currentFav }),
                          ],
                        })
                      : null,
                    pickFull && !locked
                      ? h.span
                          .class("hidden text-xs text-white/55 xl:inline")
                          .children(m.vote_limit_full_hint({ max: shortlist_size }))
                      : null,
                  ],
              !single && !isJury && !locked
                ? studioToggle(h, {
                    pressed: currentSaved,
                    "aria-label": m.vote_save_for({ entry: m.vote_entry({ n: current.number }) }),
                    title: `${currentSaved ? m.vote_saved_maybe() : m.vote_save_maybe()} (B)`,
                    onClick: StudioMessage.ToggledSaved({ entryId: current.id }),
                    class: `inline-flex size-9! shrink-0 items-center justify-center rounded-full border p-0! transition-[scale,background-color,border-color,color] delay-0 duration-130 ease-(--ease-snappy) motion-safe:active:scale-[0.95] motion-reduce:transition-[background-color,border-color,color] ${
                      currentSaved
                        ? "border-white bg-white text-black"
                        : "border-white/14 bg-white/[0.05] text-white/75 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/12 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                    }`,
                    children: [currentSaved ? IconBookmarkFilled(h, { size: 14 }) : IconBookmark(h, { size: 14 })],
                  })
                : null,
              showNotes && (!locked || Boolean(currentVote?.note))
                ? Popover(h, {
                    key: "studio-note-popover",
                    props: { open: model.noteOpen, side: "top", align: "center", sideOffset: 10 },
                    onEmit: {
                      RequestedOpen: () => StudioMessage.SetNoteOpen({ open: true }),
                      RequestedClose: () => StudioMessage.SetNoteOpen({ open: false }),
                      Settled: () => undefined,
                    },
                    view: (popover) =>
                      h.div.style({ display: "contents" }).children(
                        popover
                          .trigger({
                            element: h.button
                              .attr("data-slot", "popover-trigger")
                              .attr("data-variant", "ghost")
                              .class(
                                `h-9! gap-2 rounded-full border! px-3.5! text-xs! font-medium! ${
                                  model.noteOpen || currentVote?.note
                                    ? "border-white/30! bg-white/14! text-white!"
                                    : "border-white/12! bg-white/[0.04]! text-white/75! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!"
                                }`,
                              ),
                          })
                          .children(
                            IconMessage(h, { size: 14 }),
                            h.span(m.vote_note_label()),
                            currentVote?.note ? h.span.class("size-1.5 rounded-full bg-golden-hour") : null,
                            KeyCap(h, { label: "N", dark: true }),
                          ),
                        popover.portal(h.div)?.children(
                          popover
                            .positioner(
                              h.div.style({
                                margin: "0",
                                border: "0",
                                padding: "0",
                                background: "transparent",
                                overflow: "visible",
                              }),
                            )
                            .children(
                              popover
                                .popup(
                                  h.div
                                    .attr("data-slot", "popover-content")
                                    .class(`w-84 max-w-[calc(100vw-2rem)] p-3.5 ${darkPopoverSurface}`),
                                )
                                .children(
                                  NoteField(h, {
                                    key: `studio-note-${current.id}`,
                                    props: {
                                      entryId: current.id,
                                      vote: currentVote,
                                      locked,
                                      dark: true,
                                    },
                                    onEmit: {
                                      SavedNote: ({ note }) =>
                                        StudioMessage.Voted({ entryId: current.id, body: { note } }),
                                    },
                                  }),
                                ),
                            ),
                        ),
                      ),
                  })
                : null,
            ),
            h.div.class("flex items-center gap-1.5").children(
              h.button
                .attr("type", "button")
                .attr("title", `${m.vote_fullscreen()} (F)`)
                .class(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-2.5 text-xs text-white/75 transition-[scale,background-color,color] duration-130 motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color,color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white",
                )
                .on("click", StudioMessage.OpenedFullscreen())
                .children(IconMaximize(h, { size: 14 }), KeyCap(h, { label: "F", dark: true })),
              Popover(h, {
                key: "studio-shortcuts-popover",
                props: { open: model.shortcutsOpen, side: "top", align: "end", sideOffset: 10 },
                onEmit: {
                  RequestedOpen: () => StudioMessage.SetShortcutsOpen({ open: true }),
                  RequestedClose: () => StudioMessage.SetShortcutsOpen({ open: false }),
                  Settled: () => undefined,
                },
                view: (popover) =>
                  h.div.style({ display: "contents" }).children(
                    popover
                      .trigger({
                        element: h.button
                          .attr("data-slot", "popover-trigger")
                          .attr("data-variant", "ghost")
                          .attr("aria-label", m.vote_shortcuts_title())
                          .class(
                            "size-8! rounded-full border! border-white/12! bg-white/[0.04]! text-white/65! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!",
                          ),
                      })
                      .children(IconKeyboard(h, { size: 15 })),
                    popover.portal(h.div)?.children(
                      popover
                        .positioner(
                          h.div.style({
                            margin: "0",
                            border: "0",
                            padding: "0",
                            background: "transparent",
                            overflow: "visible",
                          }),
                        )
                        .children(
                          popover
                            .popup(
                              h.div
                                .attr("data-slot", "popover-content")
                                .class(`w-60 p-3.5 text-xs text-white/75 ${darkPopoverSurface}`),
                            )
                            .children(
                              popover
                                .title(
                                  h.h2
                                    .attr("data-slot", "popover-title")
                                    .class("mb-2.5 text-xs font-semibold text-white"),
                                )
                                .children(m.vote_shortcuts_title()),
                              h.div
                                .class("flex flex-col gap-2")
                                .children(
                                  ShortcutRow(h, { label: m.vote_shortcut_navigate(), keys: ["←", "→"] }),
                                  ...(isJury
                                    ? [
                                        ShortcutRow(h, { label: m.vote_shortcut_stars(), keys: ["1–5"] }),
                                        ShortcutRow(h, { label: m.vote_shortcut_step(), keys: ["[", "]"] }),
                                        ShortcutRow(h, { label: m.vote_shortcut_clear(), keys: ["0"] }),
                                      ]
                                    : []),
                                  !single ? ShortcutRow(h, { label: m.vote_shortcut_pick(), keys: ["S"] }) : null,
                                  ranking === "favorite"
                                    ? ShortcutRow(h, { label: m.vote_shortcut_favorite(), keys: ["W"] })
                                    : null,
                                  !isJury ? ShortcutRow(h, { label: m.vote_shortcut_save(), keys: ["B"] }) : null,
                                  showNotes ? ShortcutRow(h, { label: m.vote_note_label(), keys: ["N"] }) : null,
                                  ShortcutRow(h, { label: m.vote_shortcut_fullscreen(), keys: ["F"] }),
                                  ShortcutRow(h, { label: m.vote_shortcut_grid(), keys: ["G"] }),
                                ),
                            ),
                        ),
                    ),
                  ),
              }),
            ),
          )
      : null,
    entries.length > 0
      ? h.div.class("shrink-0 border-t border-white/[0.08] bg-[#0c0c0b] px-4 py-2.5").children(
          h.div
            .class(
              "flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            )
            .onMount(StudioFilmstripMount({ activeIndex, entries, isSeries }))
            .children(
              ...stripEntries.map((entry, idx) => {
                const realIndex = stripStart + idx;
                const isActive = realIndex === activeIndex;
                const vote = votesById.get(entry.id);
                const stars = isJury ? starsById.get(entry.id) : undefined;
                const saved = !isJury && savedIds.has(entry.id);

                const isTop =
                  isFavoriteVote(vote, ranking) || (ranking === "ranked" && vote !== undefined && vote.rank === 1);

                let thumbBtn = h.button
                  .key(entry.id)
                  .attr("type", "button")
                  .attr("aria-label", entryLabelText(entry, isSeries))
                  .class(
                    `relative aspect-[4/3] h-14 shrink-0 overflow-hidden rounded-md bg-white/5 transition-[opacity,box-shadow] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      isActive
                        ? "opacity-100 ring-2 ring-white"
                        : isTop
                          ? "opacity-85 ring-1 ring-golden-hour [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-100"
                          : vote || saved
                            ? "opacity-80 ring-1 ring-white/45 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-100"
                            : "opacity-45 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-85"
                    }`,
                  )
                  .on("click", StudioMessage.ChangedIndex({ index: realIndex }));

                if (isActive) {
                  thumbBtn = thumbBtn.attr("data-active-thumb", "true").attr("aria-current", "true");
                }

                return thumbBtn.children(
                  h.img
                    .attrs({
                      src: entryImageUrl(entry, isSeries, "thumb"),
                      alt: "",
                      loading: "lazy",
                      decoding: "async",
                    })
                    .class("size-full object-cover"),
                  h.span
                    .class(
                      "absolute bottom-0.5 left-1 font-mono text-[0.5625rem] font-medium text-white drop-shadow tabular-nums",
                    )
                    .children(padEntry(entry.number)),
                  vote?.note
                    ? h.span
                        .attr("aria-hidden", "true")
                        .class("absolute right-1 bottom-1 size-1.5 rounded-full bg-white/90 shadow-xs")
                    : null,
                  stars !== undefined
                    ? h.span
                        .class(
                          "absolute top-1 left-1 inline-flex items-center gap-0.5 rounded bg-black/75 px-1 py-px font-mono text-[0.5rem] font-semibold text-white tabular-nums",
                        )
                        .children(IconStarFilled(h, { size: 7, class: "text-golden-hour" }), String(stars))
                    : null,
                  saved
                    ? h.span
                        .class(
                          `absolute top-1 flex size-3.5 items-center justify-center rounded-full ${
                            vote ? "left-1 bg-black/75 text-white" : "right-1 bg-white text-black"
                          }`,
                        )
                        .children(IconBookmarkFilled(h, { size: 8 }))
                    : null,
                  vote
                    ? h.span
                        .class(
                          `absolute top-1 right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-0.5 ${
                            isTop ? "bg-golden-hour text-black" : "bg-white text-black"
                          }`,
                        )
                        .children(
                          ranking === "ranked" && vote.rank !== null
                            ? h.span.class("font-mono text-[0.5rem] font-bold tabular-nums").children(String(vote.rank))
                            : isFavoriteVote(vote, ranking)
                              ? IconCrownFilled(h, { size: 8 })
                              : IconCheck(h, { size: 9, stroke: 3 }),
                        )
                    : null,
                );
              }),
            ),
        )
      : null,
  );
});
