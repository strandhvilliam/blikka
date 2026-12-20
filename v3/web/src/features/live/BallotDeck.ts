import * as Mount from "effect/ui/Mount";
import {
  IconArrowLeft,
  IconBookmarkFilled,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconCrownFilled,
  IconFilter,
  IconInfoCircle,
  IconLayoutGrid,
  IconMaximize,
  IconMessage,
  IconX,
} from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { PickControl, StarCullControl } from "./BallotControls.ts";
import {
  type BallotEntry,
  ballotProgress,
  coverPhoto,
  isJuryBallot,
  isSinglePick,
  padEntry,
  progressSegments,
} from "./BallotView.logic.ts";
import { BallotDeckDef, BallotDeckEvents, BallotDeckMessage } from "./ballot/BallotDeck.def.ts";
import { DeckGridOverlay } from "./ballot/BallotDeckGridOverlay.ts";
import { DeckSheetsFragment } from "./ballot/BallotDeckSheets.ts";
import { BallotDeckStageMount } from "./ballot/BallotDeckStageMount.ts";
import { BallotEntryStageMedia } from "./ballot/BallotEntryMedia.ts";
import { ballotDisplayTitle } from "./ballot/BallotView.def.ts";

export { BallotDeckEvents } from "./ballot/BallotDeck.def.ts";

const glassButton =
  "flex size-11 shrink-0 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65";

const anyDeckOverlayOpen = (m: {
  readonly gridOpen: boolean;
  readonly infoOpen: boolean;
  readonly picksOpen: boolean;
  readonly noteOpen: boolean;
}) => m.gridOpen || m.infoOpen || m.picksOpen || m.noteOpen;

export const BallotDeck = BallotDeckDef.make({
  init: () => ({
    chromeVisible: true,
    gridOpen: false,
    gridMounted: false,
    gridMetrics: { width: 358, height: 0, scrollTop: 0 },
    gridScrollSeq: 0,
    infoOpen: false,
    picksOpen: false,
    noteOpen: false,
    stepSeq: 0,
    stepDir: 0,
  }),
  update: {
    StageEvent: ($, { event }) => {
      if (event.kind === "toggleChrome") {
        return $.evolve({ chromeVisible: !$.model.chromeVisible });
      }

      return $.emit(BallotDeckEvents.IndexChanged({ index: $.props.activeIndex + event.delta }));
    },
    RequestedAnimatedStep: ($, { delta }) => $.evolve({ stepSeq: $.model.stepSeq + 1, stepDir: delta }),
    OpenedGrid: ($) =>
      $.evolve({
        gridMounted: true,
        gridOpen: true,
        gridScrollSeq: $.model.gridScrollSeq + 1,
      }).emit(BallotDeckEvents.OverlayOpenChanged({ open: true })),
    ClosedGrid: ($) => {
      const next = { ...$.model, gridOpen: false };

      return $.evolve({ gridOpen: false }).emit(
        BallotDeckEvents.OverlayOpenChanged({ open: anyDeckOverlayOpen(next) }),
      );
    },
    GridMetricsChanged: ($, { metrics }) => $.evolve({ gridMetrics: metrics }),
    SelectedFromGrid: ($, { index }) => {
      const next = { ...$.model, gridOpen: false };

      return $.evolve({ gridOpen: false })
        .emit(BallotDeckEvents.OverlayOpenChanged({ open: anyDeckOverlayOpen(next) }))
        .emit(BallotDeckEvents.IndexChanged({ index }));
    },
    SetInfoOpen: ($, { open }) => {
      const next = { ...$.model, infoOpen: open };

      return $.evolve({ infoOpen: open }).emit(BallotDeckEvents.OverlayOpenChanged({ open: anyDeckOverlayOpen(next) }));
    },
    SetPicksOpen: ($, { open }) => {
      const next = { ...$.model, picksOpen: open };

      return $.evolve({ picksOpen: open }).emit(
        BallotDeckEvents.OverlayOpenChanged({ open: anyDeckOverlayOpen(next) }),
      );
    },
    SetNoteOpen: ($, { open }) => {
      const next = { ...$.model, noteOpen: open };

      return $.evolve({ noteOpen: open }).emit(BallotDeckEvents.OverlayOpenChanged({ open: anyDeckOverlayOpen(next) }));
    },
    SelectedBallot: ($, { ballot }) =>
      $.evolve({ infoOpen: false })
        .emit(BallotDeckEvents.OverlayOpenChanged({ open: false }))
        .emit(BallotDeckEvents.SelectBallot({ ballot })),
    JumpedToEntry: ($, { entryId }) => {
      const next = { ...$.model, picksOpen: false };

      return $.evolve({ picksOpen: false })
        .emit(BallotDeckEvents.OverlayOpenChanged({ open: anyDeckOverlayOpen(next) }))
        .emit(BallotDeckEvents.JumpToEntry({ entryId }));
    },
    ClickedBack: ($) => $.emit(BallotDeckEvents.Back()),
    ChangedFilter: ($, { filter }) => $.emit(BallotDeckEvents.FilterChanged({ filter })),
    ChangedTopic: ($, { position }) => $.emit(BallotDeckEvents.TopicChanged({ position })),
    ResetFilters: ($) => $.emit(BallotDeckEvents.ResetFilters()),
    OpenedFullscreen: ($) => $.emit(BallotDeckEvents.OpenFullscreen()),
    Voted: ($, { entryId, body }) => $.emit(BallotDeckEvents.Vote({ entryId, body })),
    Unvoted: ($, { entryId }) => $.emit(BallotDeckEvents.Unvote({ entryId })),
    ReorderedVotes: ($, { entryIds }) => $.emit(BallotDeckEvents.ReorderVotes({ entryIds })),
    SetStar: ($, { entryId, stars }) => $.emit(BallotDeckEvents.SetStar({ entryId, stars })),
    ToggledSaved: ($, { entryId }) => $.emit(BallotDeckEvents.ToggleSaved({ entryId })),
    RequestedSubmit: ($) => $.emit(BallotDeckEvents.RequestSubmit()),
    RequestedSubmitFromInfo: ($) => {
      const next = { ...$.model, infoOpen: false };

      return $.evolve({ infoOpen: false })
        .emit(BallotDeckEvents.OverlayOpenChanged({ open: anyDeckOverlayOpen(next) }))
        .emit(BallotDeckEvents.RequestSubmit());
    },
    RequestedSubmitFromPicks: ($) => {
      const next = { ...$.model, picksOpen: false };

      return $.evolve({ picksOpen: false })
        .emit(BallotDeckEvents.OverlayOpenChanged({ open: anyDeckOverlayOpen(next) }))
        .emit(BallotDeckEvents.RequestSubmit());
    },
  },
  view: (h, model) => {
    const {
      detail,
      backHref,
      backLabel,
      entries,
      allEntries,
      activeIndex,
      savedIds: savedIdList,
      topics,
      filter,
      topicPosition,
      locked,
      errorMessage,
      stateBanner,
      showNotes,
      hasBack,
    } = h.props;

    const { ballot, votes, stars } = detail;
    const votesById = new Map(votes.map((item) => [item.entry_id, item]));
    const starsById = new Map(stars.map((item) => [item.entry_id, item.stars]));
    const savedIds = new Set(savedIdList);
    const isJury = isJuryBallot(ballot);
    const isSeries = ballot.target === "series";
    const single = isSinglePick(ballot);
    const progress = ballotProgress(detail);
    const current = entries[activeIndex] ?? null;
    const prevEntry = activeIndex > 0 ? (entries[activeIndex - 1] ?? null) : null;
    const nextEntry = activeIndex < entries.length - 1 ? (entries[activeIndex + 1] ?? null) : null;
    const vote = current ? votesById.get(current.id) : undefined;
    const currentStars = current && isJury ? (starsById.get(current.id) ?? null) : null;
    const saved = current ? !isJury && savedIds.has(current.id) : false;
    const hasPrev = prevEntry !== null;
    const hasNext = nextEntry !== null;
    const hasActiveFilter = filter.kind !== "all" || topicPosition !== null;
    const browseSegments = progressSegments(entries.length > 0 ? activeIndex + 1 : 0, entries.length, 30);

    const activeFilterParts: Array<string> = [];

    if (filter.kind === "saved") {
      activeFilterParts.push(m.vote_filter_saved());
    } else if (filter.kind === "unvoted") {
      activeFilterParts.push(m.vote_filter_unvoted());
    } else if (filter.kind === "voted") {
      activeFilterParts.push(m.vote_filter_picked());
    } else if (filter.kind === "favorite") {
      activeFilterParts.push(m.vote_filter_favorite());
    } else if (filter.kind === "unstarred") {
      activeFilterParts.push(m.vote_filter_unstarred());
    } else if (filter.kind === "stars") {
      activeFilterParts.push(filter.min === 5 ? "5★" : `${filter.min}★+`);
    }

    if (topicPosition !== null) {
      const activeTopic = topics.find((topic) => topic.position === topicPosition);

      if (activeTopic) {
        activeFilterParts.push(activeTopic.name);
      }
    }

    const activeFilterLabel = activeFilterParts.join(" · ");

    const slots: Array<{ readonly entry: BallotEntry; readonly offset: -1 | 0 | 1 }> = [];

    if (prevEntry) {
      slots.push({ entry: prevEntry, offset: -1 });
    }

    if (current) {
      slots.push({ entry: current, offset: 0 });
    }

    if (nextEntry) {
      slots.push({ entry: nextEntry, offset: 1 });
    }

    return h.div.class("fixed inset-0 z-10 flex h-dvh w-full flex-col overflow-hidden bg-zinc-950 text-white").children(
      entries.length > 0 && current
        ? h.section
            .attr("aria-label", ballotDisplayTitle(ballot))
            .class("relative h-full w-full touch-none overflow-hidden bg-zinc-950 select-none")
            .onMount(
              BallotDeckStageMount({
                activeIndex,
                hasPrev,
                hasNext,
                entries,
                isSeries,
                stepSeq: model.stepSeq,
                stepDir: model.stepDir,
              }).pipe(Mount.map((event) => BallotDeckMessage.StageEvent({ event }))),
            )
            .children(
              h.div.class("relative h-full w-full will-change-transform").children(
                ...slots.map(({ entry, offset }) => {
                  let slotEl = h.div
                    .key(entry.id)
                    .style({ transform: `translate3d(${offset * 100}%, 0, 0)` })
                    .class("absolute inset-0 flex h-full w-full items-center justify-center bg-zinc-950");

                  if (offset !== 0) {
                    slotEl = slotEl.attr("aria-hidden", "true");
                  }

                  return slotEl.children(
                    BallotEntryStageMedia(h, {
                      entry,
                      isSeries,
                      size: "full",
                      imgAttrs: {
                        draggable: "false",
                        decoding: "async",
                        fetchpriority: offset >= 0 ? "high" : "low",
                      },
                      imgClass: "pointer-events-none h-full w-full object-contain select-none",
                    }),
                  );
                }),
              ),
            )
        : h.div
            .class("flex h-full flex-col items-center justify-center gap-4 px-8 text-center")
            .children(
              h.p.class("text-base font-medium text-white").children(m.vote_filter_empty()),
              hasActiveFilter
                ? h.button
                    .attr("type", "button")
                    .class(
                      "rounded-full bg-white/12 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22",
                    )
                    .on("click", BallotDeckMessage.ResetFilters())
                    .children(m.vote_filter_show_all())
                : null,
            ),
      h.div
        .class(
          `pointer-events-none absolute inset-0 z-20 transition-opacity duration-180 ease-(--ease-snappy) ${
            model.chromeVisible ? "opacity-100" : "opacity-0"
          }`,
        )
        .children(
          h.div.class("absolute inset-x-0 top-0 h-28 bg-linear-to-b from-black/75 via-black/35 to-transparent"),
          h.div.class("absolute inset-x-0 bottom-0 h-56 bg-linear-to-t from-black/85 via-black/45 to-transparent"),
          browseSegments.count > 0
            ? h.div.class("absolute inset-x-0 top-0 px-3 pt-[max(env(safe-area-inset-top),8px)]").children(
                h.div
                  .attr("role", "progressbar")
                  .attr("data-slot", "progress")
                  .attr("aria-valuemin", "0")
                  .attr("aria-valuemax", String(entries.length))
                  .attr("aria-valuenow", String(activeIndex + 1))
                  .attr("aria-label", m.vote_reviewed_of({ voted: activeIndex + 1, total: entries.length }))
                  .class(`flex w-full ${browseSegments.count > 18 ? "gap-0.5" : "gap-1"}`)
                  .children(
                    ...Array.from({ length: browseSegments.count }, (_, index) => {
                      let fill = h.span.class(
                        "block size-full origin-left scale-x-0 rounded-full bg-white/90 transition-transform duration-200 ease-(--ease-snappy) data-done:scale-x-100 rtl:origin-right motion-reduce:scale-x-100 motion-reduce:opacity-0 motion-reduce:transition-opacity motion-reduce:data-done:opacity-100",
                      );

                      if (index < browseSegments.filled) {
                        fill = fill.attr("data-done", "");
                      }

                      return h.span
                        .key(String(index))
                        .attr("aria-hidden", "true")
                        .class("h-1 flex-1 overflow-hidden rounded-full bg-white/18")
                        .children(fill);
                    }),
                  ),
              )
            : null,
          h.div
            .class(
              "absolute inset-x-0 top-0 flex items-center justify-between gap-2 px-3 pt-[max(calc(env(safe-area-inset-top)+18px),20px)]",
            )
            .children(
              h.div.class("pointer-events-auto flex items-center gap-1.5").children(
                hasBack
                  ? h.button
                      .attr("type", "button")
                      .attr("aria-label", m.vote_back())
                      .class(glassButton)
                      .on("click", BallotDeckMessage.ClickedBack())
                      .children(IconArrowLeft(h, { size: 20 }))
                  : backHref
                    ? h.a
                        .attr("href", backHref)
                        .attr("aria-label", backLabel ?? m.vote_back())
                        .class(`${glassButton} no-underline`)
                        .children(IconArrowLeft(h, { size: 20 }))
                    : null,
                h.button
                  .attr("type", "button")
                  .attr("aria-label", m.vote_info_title())
                  .class(glassButton)
                  .on("click", BallotDeckMessage.SetInfoOpen({ open: true }))
                  .children(IconInfoCircle(h, { size: 20 })),
              ),
              h.div
                .class("pointer-events-auto flex min-w-0 items-center")
                .children(
                  h.div
                    .class(
                      "flex min-w-0 items-center gap-2 rounded-full bg-black/45 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-md",
                    )
                    .children(
                      h.span
                        .class("shrink-0 font-mono tabular-nums")
                        .children(
                          entries.length > 0 ? padEntry(activeIndex + 1) : "00",
                          h.span.class("mx-0.5 text-white/45").children("/"),
                          padEntry(entries.length),
                        ),
                      current
                        ? [
                            h.span.attr("aria-hidden", "true").class("text-white/30").children("·"),
                            h.span
                              .class("truncate text-white/85")
                              .children(
                                isSeries
                                  ? m.vote_series_photos({ count: current.photos.length })
                                  : (coverPhoto(current)?.topic_name ?? ""),
                              ),
                          ]
                        : null,
                    ),
                ),
              h.div.class("pointer-events-auto flex items-center gap-1.5").children(
                current
                  ? h.button
                      .attr("type", "button")
                      .attr("aria-label", m.vote_fullscreen())
                      .class(`${glassButton} hidden sm:flex`)
                      .on("click", BallotDeckMessage.OpenedFullscreen())
                      .children(IconMaximize(h, { size: 18 }))
                  : null,
                h.button
                  .attr("type", "button")
                  .attr("aria-label", m.vote_view_grid())
                  .class(glassButton)
                  .on("click", BallotDeckMessage.OpenedGrid())
                  .children(IconLayoutGrid(h, { size: 20 })),
              ),
            ),
          entries.length > 1
            ? h.div
                .class("absolute inset-x-4 top-1/2 hidden -translate-y-1/2 items-center justify-between sm:flex")
                .children(
                  h.button
                    .attr("type", "button")
                    .disabled(!hasPrev)
                    .attr("aria-label", m.vote_prev_photo())
                    .class(
                      "pointer-events-auto flex size-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) disabled:pointer-events-none disabled:opacity-25 motion-safe:active:scale-[0.96] motion-reduce:transition-[opacity,background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65",
                    )
                    .on("click", BallotDeckMessage.RequestedAnimatedStep({ delta: -1 }))
                    .children(IconChevronLeft(h, { size: 24 })),
                  h.button
                    .attr("type", "button")
                    .disabled(!hasNext)
                    .attr("aria-label", m.vote_next_photo())
                    .class(
                      "pointer-events-auto flex size-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) disabled:pointer-events-none disabled:opacity-25 motion-safe:active:scale-[0.96] motion-reduce:transition-[opacity,background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65",
                    )
                    .on("click", BallotDeckMessage.RequestedAnimatedStep({ delta: 1 }))
                    .children(IconChevronRight(h, { size: 24 })),
                )
            : null,
          current
            ? h.div.class("absolute inset-x-0 bottom-0").children(
                h.div
                  .class(
                    "mx-auto flex w-full max-w-md flex-col items-stretch gap-2.5 px-4 pb-[max(env(safe-area-inset-bottom),18px)]",
                  )
                  .children(
                    errorMessage
                      ? h.div
                          .attr("role", "alert")
                          .class(
                            "pointer-events-auto mx-auto rounded-full bg-safelight px-3.5 py-1.5 text-center text-xs font-medium text-white shadow-lg",
                          )
                          .children(errorMessage)
                      : null,
                    stateBanner
                      ? h.div
                          .class(
                            "pointer-events-auto mx-auto inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur-md",
                          )
                          .children(
                            stateBanner.tone === "leaf"
                              ? IconCheck(h, { size: 14, class: "text-leaf" })
                              : IconClock(h, { size: 14, class: "text-white/70" }),
                            stateBanner.title,
                          )
                      : null,
                    !locked && !single && progress.remaining === 0 && progress.needsFavorite
                      ? h.button
                          .attr("type", "button")
                          .class(
                            "pointer-events-auto mx-auto inline-flex items-center gap-1.5 rounded-full border border-golden-hour/55 bg-black/65 px-3 py-1 text-xs font-medium text-golden-hour shadow-md backdrop-blur-xl",
                          )
                          .on("click", BallotDeckMessage.ChangedFilter({ filter: { kind: "voted" } }))
                          .children(IconCrownFilled(h, { size: 12 }), m.vote_pick_favorite_cta())
                      : null,
                    hasActiveFilter && activeFilterLabel
                      ? h.div
                          .class(
                            "pointer-events-auto mx-auto inline-flex max-w-full items-center gap-1 rounded-full border border-white/14 bg-black/60 py-1 ps-3 pe-1 text-xs text-white shadow-[0_6px_20px_rgb(0_0_0/0.35)] backdrop-blur-xl transition-[opacity,transform] duration-180 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5",
                          )
                          .children(
                            h.button
                              .attr("type", "button")
                              .class(
                                "flex min-w-0 items-center gap-1.5 pe-1 text-white transition-opacity duration-150 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-80",
                              )
                              .on("click", BallotDeckMessage.OpenedGrid())
                              .children(
                                filter.kind === "saved"
                                  ? IconBookmarkFilled(h, { size: 12, class: "shrink-0 text-white/80" })
                                  : IconFilter(h, { size: 12, class: "shrink-0 text-white/70" }),
                                h.span.class("truncate font-medium").children(activeFilterLabel),
                                h.span
                                  .class("shrink-0 font-mono text-[0.6875rem] text-white/55 tabular-nums")
                                  .children(`${entries.length}/${allEntries.length}`),
                              ),
                            h.button
                              .attr("type", "button")
                              .attr("aria-label", m.vote_filter_clear())
                              .class(
                                "flex size-6 shrink-0 items-center justify-center rounded-full bg-white/12 text-white/85 transition-[scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.94] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22",
                              )
                              .on("click", BallotDeckMessage.ResetFilters())
                              .children(IconX(h, { size: 13, stroke: 2.4 })),
                          )
                      : null,
                    h.div
                      .class(
                        "pointer-events-auto flex flex-col gap-2.5 rounded-2xl border border-white/12 bg-black/55 p-3 backdrop-blur-xl [corner-shape:squircle]",
                      )
                      .children(
                        isJury
                          ? h.div.class("border-b border-white/10 pb-2").children(
                              StarCullControl(h, {
                                entry: current,
                                stars: currentStars,
                                disabled: locked,
                                dark: true,
                                onChange: (next) => BallotDeckMessage.SetStar({ entryId: current.id, stars: next }),
                              }),
                            )
                          : null,
                        PickControl(h, {
                          entry: current,
                          shortlistSize: ballot.shortlist_size,
                          ranking: ballot.ranking,
                          isJury,
                          vote,
                          votedCount: votes.length,
                          saved,
                          disabled: locked,
                          dark: true,
                          isSeries,
                          onPick: BallotDeckMessage.Voted({ entryId: current.id, body: {} }),
                          onUnpick: BallotDeckMessage.Unvoted({ entryId: current.id }),
                          onToggleFavorite: (favorite) =>
                            BallotDeckMessage.Voted({ entryId: current.id, body: { favorite } }),
                          onToggleSaved: isJury ? undefined : BallotDeckMessage.ToggledSaved({ entryId: current.id }),
                          onRequestSingleSubmit: single ? BallotDeckMessage.RequestedSubmit() : undefined,
                        }),
                      ),
                    !single
                      ? h.div.class("pointer-events-auto flex items-center justify-between gap-2").children(
                          h.div.class("flex items-center gap-2").children(
                            h.button
                              .attr("type", "button")
                              .attr(
                                "aria-label",
                                ballot.ranking === "ranked" ? m.vote_order_label() : m.vote_picks_label(),
                              )
                              .class(
                                "inline-flex h-8 items-center gap-1.5 rounded-full bg-black/45 px-3 font-mono text-xs text-white/85 tabular-nums backdrop-blur-md transition-colors duration-150 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65",
                              )
                              .on("click", BallotDeckMessage.SetPicksOpen({ open: true }))
                              .children(
                                `${padEntry(progress.voted)}/${padEntry(progress.target)}`,
                                h.span
                                  .class("font-sans text-white/65")
                                  .children(ballot.ranking === "ranked" ? m.vote_order_label() : m.vote_picks_label()),
                                IconChevronDown(h, { size: 12, class: "text-white/55" }),
                              ),
                            showNotes && (!locked || Boolean(vote?.note))
                              ? h.button
                                  .attr("type", "button")
                                  .class(
                                    "inline-flex h-8 items-center gap-1.5 rounded-full bg-black/45 px-3 text-xs font-medium text-white backdrop-blur-md transition-colors duration-150 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65",
                                  )
                                  .on("click", BallotDeckMessage.SetNoteOpen({ open: true }))
                                  .children(
                                    IconMessage(h, { size: 14 }),
                                    m.vote_note_label(),
                                    vote?.note
                                      ? h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-golden-hour")
                                      : null,
                                  )
                              : null,
                          ),
                          !locked
                            ? UiButton(h, {
                                variant: "solid",
                                disabled: !progress.canSubmit,
                                onClick: BallotDeckMessage.RequestedSubmit(),
                                class: "h-9 px-4 text-xs",
                                children: m.vote_submit(),
                              })
                            : null,
                        )
                      : null,
                  ),
              )
            : null,
        ),
      model.gridMounted
        ? DeckGridOverlay(h, {
            open: model.gridOpen,
            detail,
            entries,
            allEntries,
            activeIndex,
            votesById,
            starsById,
            savedIds,
            topics,
            filter,
            topicPosition,
            metrics: model.gridMetrics,
            scrollSeq: model.gridScrollSeq,
            onMetricsChange: (metrics) => BallotDeckMessage.GridMetricsChanged({ metrics }),
            onFilterChange: (next) => BallotDeckMessage.ChangedFilter({ filter: next }),
            onTopicChange: (position) => BallotDeckMessage.ChangedTopic({ position }),
            onResetFilters: BallotDeckMessage.ResetFilters(),
            onSelect: (index) => BallotDeckMessage.SelectedFromGrid({ index }),
            onClose: BallotDeckMessage.ClosedGrid(),
          })
        : null,
      ...DeckSheetsFragment(h, { model, isJury, isSeries, single, progress, current, vote, savedIds }),
    );
  },
});
