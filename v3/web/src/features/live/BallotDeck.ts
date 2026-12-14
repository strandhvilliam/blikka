import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import { trustedJson } from "@/api/client.ts";
import {
  IconArrowLeft,
  IconBookmarkFilled,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCrownFilled,
  IconEyeOff,
  IconFilter,
  IconInfoCircle,
  IconLayoutGrid,
  IconMaximize,
  IconMessage,
  IconStarFilled,
  IconX,
} from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { entryLabelText, entryMetaText, NoteField, PickControl, ScoreControl } from "./BallotControls.ts";
import {
  type BallotEntry,
  type BallotFilter,
  type BallotTopic,
  ballotProgress,
  coverPhoto,
  entryImageUrl,
  filterKey,
  initialWheelPagerState,
  isSinglePick,
  padEntry,
  prefetchEntry,
  progressSegments,
  stepWheelPager,
} from "./BallotView.logic.ts";
import {
  computeVirtualGrid,
  type GridBreakpoint,
  ObserveVirtualGrid,
  rowOffsetForItem,
  type VirtualGridMetrics,
} from "./virtualGrid.ts";

const DECK_GRID_BREAKPOINTS: ReadonlyArray<GridBreakpoint> = [
  { minWidth: 0, columns: 3 },
  { minWidth: 640, columns: 4 },
  { minWidth: 768, columns: 6 },
];

const DECK_GRID_GAP = 6;

const glassButton =
  "flex size-11 shrink-0 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65";

type StageOutput = { readonly kind: "toggleChrome" } | { readonly kind: "step"; readonly delta: -1 | 1 };

const BallotDeckStageMount = Mount.makeStream(
  "BallotDeckStage",
  {
    args: {
      activeIndex: Schema.Number,
      hasPrev: Schema.Boolean,
      hasNext: Schema.Boolean,
      entries: trustedJson<ReadonlyArray<BallotEntry>>(),
      isSeries: Schema.Boolean,
      stepSeq: Schema.Number,
      stepDir: Schema.Literals([-1, 0, 1]),
    },
  },
  (stage: HTMLElement, initialArgs, changes) =>
    Stream.callback<StageOutput>((queue) =>
      Effect.gen(function* () {
        let activeIndex = initialArgs.activeIndex;
        let hasPrev = initialArgs.hasPrev;
        let hasNext = initialArgs.hasNext;
        let entries = initialArgs.entries;
        let isSeries = initialArgs.isSeries;
        let lastStepSeq = initialArgs.stepSeq;

        let drag: {
          pointerId: number;
          startX: number;
          startY: number;
          startOffset: number;
          axis: "pending" | "x" | "y";
          moved: boolean;
          samples: Array<{ x: number; t: number }>;
        } | null = null;

        let settle: { timer: number; cleanup: () => void } | null = null;

        const getTrack = (): HTMLElement | null => {
          const child = stage.firstElementChild;

          return child instanceof HTMLElement ? child : null;
        };

        const clearSettle = () => {
          if (!settle) {
            return;
          }

          window.clearTimeout(settle.timer);
          settle.cleanup();
          settle = null;
        };

        const resetTrack = () => {
          clearSettle();
          const track = getTrack();

          if (track) {
            track.style.transition = "none";
            track.style.transform = "translate3d(0px, 0, 0)";
          }
        };

        const prefetchNeighbors = () => {
          for (const offset of [2, 3, -2]) {
            const entry = entries[activeIndex + offset];

            if (entry) {
              prefetchEntry(entry, isSeries);
            }
          }
        };

        const animateStep = (requested: -1 | 0 | 1) => {
          const track = getTrack();
          const step: -1 | 0 | 1 = (requested === -1 && !hasPrev) || (requested === 1 && !hasNext) ? 0 : requested;

          clearSettle();

          const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

          if (!track || reducedMotion) {
            if (track) {
              track.style.transition = "none";
              track.style.transform = "translate3d(0px, 0, 0)";
            }

            if (step !== 0) {
              Queue.offerUnsafe(queue, { kind: "step", delta: step });
            }

            return;
          }

          const width = stage.clientWidth || window.innerWidth;
          const targetX = -step * width;

          const finish = () => {
            clearSettle();

            if (step !== 0) {
              Queue.offerUnsafe(queue, { kind: "step", delta: step });
            } else {
              track.style.transition = "none";
              track.style.transform = "translate3d(0px, 0, 0)";
            }
          };

          const onEnd = (event: TransitionEvent) => {
            if (event.target === track && event.propertyName === "transform") {
              finish();
            }
          };

          track.addEventListener("transitionend", onEnd);
          const timer = window.setTimeout(finish, 260);

          settle = {
            timer,
            cleanup: () => track.removeEventListener("transitionend", onEnd),
          };

          track.style.transition = "transform 220ms var(--ease-snappy)";
          track.style.transform = `translate3d(${targetX}px, 0, 0)`;
        };

        const pager = initialWheelPagerState();

        const onWheel = (event: WheelEvent) => {
          const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
          const delta = horizontal ? event.deltaX : event.shiftKey ? event.deltaY : 0;

          if (delta === 0) {
            return;
          }

          event.preventDefault();
          const step = stepWheelPager(pager, delta, event.timeStamp);

          if (step !== 0 && settle === null) {
            animateStep(step);
          }
        };

        const onPointerDown = (event: PointerEvent) => {
          if (event.button !== 0 || drag) {
            return;
          }

          let startOffset = 0;
          const track = getTrack();

          if (track && settle) {
            startOffset = new DOMMatrix(window.getComputedStyle(track).transform).m41;
            clearSettle();
            track.style.transition = "none";
            track.style.transform = `translate3d(${startOffset}px, 0, 0)`;
          }

          drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startOffset,
            axis: startOffset !== 0 ? "x" : "pending",
            moved: startOffset !== 0,
            samples: [{ x: event.clientX, t: performance.now() }],
          };
        };

        const onPointerMove = (event: PointerEvent) => {
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }

          const dx = event.clientX - drag.startX;
          const dy = event.clientY - drag.startY;

          if (drag.axis === "pending") {
            if (Math.hypot(dx, dy) < 8) {
              return;
            }

            drag.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";

            if (drag.axis === "x") {
              try {
                stage.setPointerCapture(event.pointerId);
              } catch {
                // Synthetic or non-capturable pointer events still track inside the stage.
              }
            }
          }

          if (drag.axis !== "x") {
            return;
          }

          drag.moved = true;
          const now = performance.now();

          drag.samples.push({ x: event.clientX, t: now });

          while (drag.samples.length > 2 && now - drag.samples[0]!.t > 80) {
            drag.samples.shift();
          }

          const track = getTrack();

          if (!track) {
            return;
          }

          const width = stage.clientWidth || window.innerWidth;
          const raw = drag.startOffset + dx;
          const atEdge = (raw > 0 && !hasPrev) || (raw < 0 && !hasNext);

          const clamped = atEdge
            ? Math.sign(raw) * (1 - 1 / (1 + Math.abs(raw) / 160)) * 84
            : Math.max(-width, Math.min(width, raw));

          track.style.transition = "none";
          track.style.transform = `translate3d(${clamped}px, 0, 0)`;
        };

        const onPointerUp = (event: PointerEvent) => {
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }

          const currentDrag = drag;

          drag = null;

          if (!currentDrag.moved) {
            Queue.offerUnsafe(queue, { kind: "toggleChrome" });

            return;
          }

          if (currentDrag.axis !== "x") {
            return;
          }

          const width = stage.clientWidth || window.innerWidth;
          const totalDx = currentDrag.startOffset + (event.clientX - currentDrag.startX);
          const first = currentDrag.samples[0];
          const last = currentDrag.samples[currentDrag.samples.length - 1];
          const dt = first && last ? Math.max(1, last.t - first.t) : 1;
          const velocity = first && last ? (last.x - first.x) / dt : 0;
          const threshold = Math.min(120, Math.max(48, width * 0.18));

          if (totalDx > 0 && hasPrev && (totalDx >= threshold || velocity > 0.22)) {
            animateStep(-1);
          } else if (totalDx < 0 && hasNext && (-totalDx >= threshold || velocity < -0.22)) {
            animateStep(1);
          } else {
            animateStep(0);
          }
        };

        const onPointerCancel = (event: PointerEvent) => {
          if (drag?.pointerId === event.pointerId) {
            drag = null;
            animateStep(0);
          }
        };

        stage.addEventListener("wheel", onWheel, { passive: false });
        stage.addEventListener("pointerdown", onPointerDown);
        stage.addEventListener("pointermove", onPointerMove);
        stage.addEventListener("pointerup", onPointerUp);
        stage.addEventListener("pointercancel", onPointerCancel);
        prefetchNeighbors();

        yield* Effect.forkScoped(
          Stream.runForEach(changes, (next) =>
            Effect.sync(() => {
              const indexChanged = next.activeIndex !== activeIndex || next.entries !== entries;

              activeIndex = next.activeIndex;
              hasPrev = next.hasPrev;
              hasNext = next.hasNext;
              entries = next.entries;
              isSeries = next.isSeries;

              if (indexChanged) {
                resetTrack();
                prefetchNeighbors();
              }

              if (next.stepSeq !== lastStepSeq) {
                lastStepSeq = next.stepSeq;

                if (next.stepDir !== 0) {
                  animateStep(next.stepDir);
                }
              }
            }),
          ),
        );

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            clearSettle();
            stage.removeEventListener("wheel", onWheel);
            stage.removeEventListener("pointerdown", onPointerDown);
            stage.removeEventListener("pointermove", onPointerMove);
            stage.removeEventListener("pointerup", onPointerUp);
            stage.removeEventListener("pointercancel", onPointerCancel);
          }),
        );
      }),
    ),
);

const BallotDeckMessage = UiSchema.TaggedEnum({
  StageEvent: { event: trustedJson<StageOutput>() },
  RequestedAnimatedStep: { delta: Schema.Literals([-1, 1]) },
  OpenedGrid: {},
  ClosedGrid: {},
  GridMetricsChanged: { metrics: trustedJson<VirtualGridMetrics>() },
  SelectedFromGrid: { index: Schema.Number },
  SetInfoOpen: { open: Schema.Boolean },
  SetNoteOpen: { open: Schema.Boolean },
  ClickedBack: {},
  ChangedFilter: { filter: trustedJson<BallotFilter>() },
  ChangedTopic: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenedFullscreen: {},
  Voted: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvoted: { entryId: Schema.String },
  ToggledSaved: { entryId: Schema.String },
  RequestedSubmit: {},
  RequestedSubmitFromInfo: {},
});

export const BallotDeckEvents = UiSchema.TaggedEnum({
  Back: {},
  IndexChanged: { index: Schema.Number },
  FilterChanged: { filter: trustedJson<BallotFilter>() },
  TopicChanged: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenFullscreen: {},
  Vote: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvote: { entryId: Schema.String },
  ToggleSaved: { entryId: Schema.String },
  RequestSubmit: {},
});

export const BallotDeck = Html.component({
  name: "BallotDeck",
  props: Schema.Struct({
    detail: trustedJson<BallotDetail>(),
    entries: trustedJson<ReadonlyArray<BallotEntry>>(),
    allEntries: trustedJson<ReadonlyArray<BallotEntry>>(),
    activeIndex: Schema.Number,
    votesById: trustedJson<ReadonlyMap<string, BallotVote>>(),
    savedIds: trustedJson<ReadonlySet<string>>(),
    topics: trustedJson<ReadonlyArray<BallotTopic>>(),
    filter: trustedJson<BallotFilter>(),
    topicPosition: Schema.NullOr(Schema.Number),
    locked: Schema.Boolean,
    errorMessage: Schema.NullOr(Schema.String),
    stateLabel: Schema.NullOr(Schema.String),
    rulesLabel: Schema.String,
    deadlineText: Schema.NullOr(Schema.String),
    showNotes: Schema.Boolean,
    hasBack: Schema.Boolean,
  }),
  model: Schema.Struct({
    chromeVisible: Schema.Boolean,
    gridOpen: Schema.Boolean,
    gridMounted: Schema.Boolean,
    gridMetrics: trustedJson<VirtualGridMetrics>(),
    gridScrollSeq: Schema.Number,
    infoOpen: Schema.Boolean,
    noteOpen: Schema.Boolean,
    stepSeq: Schema.Number,
    stepDir: Schema.Literals([-1, 0, 1]),
  }),
  message: BallotDeckMessage,
  events: BallotDeckEvents,
}).make({
  init: () => ({
    chromeVisible: true,
    gridOpen: false,
    gridMounted: false,
    gridMetrics: { width: 358, height: 0, scrollTop: 0 },
    gridScrollSeq: 0,
    infoOpen: false,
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
      }),
    ClosedGrid: ($) => $.evolve({ gridOpen: false }),
    GridMetricsChanged: ($, { metrics }) => $.evolve({ gridMetrics: metrics }),
    SelectedFromGrid: ($, { index }) => $.evolve({ gridOpen: false }).emit(BallotDeckEvents.IndexChanged({ index })),
    SetInfoOpen: ($, { open }) => $.evolve({ infoOpen: open }),
    SetNoteOpen: ($, { open }) => $.evolve({ noteOpen: open }),
    ClickedBack: ($) => $.emit(BallotDeckEvents.Back()),
    ChangedFilter: ($, { filter }) => $.emit(BallotDeckEvents.FilterChanged({ filter })),
    ChangedTopic: ($, { position }) => $.emit(BallotDeckEvents.TopicChanged({ position })),
    ResetFilters: ($) => $.emit(BallotDeckEvents.ResetFilters()),
    OpenedFullscreen: ($) => $.emit(BallotDeckEvents.OpenFullscreen()),
    Voted: ($, { entryId, body }) => $.emit(BallotDeckEvents.Vote({ entryId, body })),
    Unvoted: ($, { entryId }) => $.emit(BallotDeckEvents.Unvote({ entryId })),
    ToggledSaved: ($, { entryId }) => $.emit(BallotDeckEvents.ToggleSaved({ entryId })),
    RequestedSubmit: ($) => $.emit(BallotDeckEvents.RequestSubmit()),
    RequestedSubmitFromInfo: ($) => $.evolve({ infoOpen: false }).emit(BallotDeckEvents.RequestSubmit()),
  },
  view: (h, model) => {
    const {
      detail,
      entries,
      allEntries,
      activeIndex,
      votesById,
      savedIds,
      topics,
      filter,
      topicPosition,
      locked,
      errorMessage,
      stateLabel,
      rulesLabel,
      deadlineText,
      showNotes,
      hasBack,
    } = h.props;

    const { ballot, votes } = detail;
    const { rules } = ballot;
    const isSeries = ballot.target === "series";
    const single = isSinglePick(rules);
    const progress = ballotProgress(detail);
    const current = entries[activeIndex] ?? null;
    const prevEntry = activeIndex > 0 ? (entries[activeIndex - 1] ?? null) : null;
    const nextEntry = activeIndex < entries.length - 1 ? (entries[activeIndex + 1] ?? null) : null;
    const vote = current ? votesById.get(current.id) : undefined;
    const saved = current ? savedIds.has(current.id) : false;
    const hasPrev = prevEntry !== null;
    const hasNext = nextEntry !== null;
    const hasActiveFilter = filter.kind !== "all" || topicPosition !== null;
    const browseSegments = progressSegments(entries.length > 0 ? activeIndex + 1 : 0, entries.length, 30);
    const voteSegments = progressSegments(progress.voted, progress.target, 24);

    const activeFilterParts: Array<string> = [];

    if (filter.kind === "saved") {
      activeFilterParts.push(m.vote_filter_saved());
    } else if (filter.kind === "unvoted") {
      activeFilterParts.push(rules.method === "rating" ? m.vote_filter_unrated() : m.vote_filter_unvoted());
    } else if (filter.kind === "voted") {
      activeFilterParts.push(rules.method === "rating" ? m.vote_filter_rated() : m.vote_filter_picked());
    } else if (filter.kind === "favorite") {
      activeFilterParts.push(m.vote_filter_favorite());
    } else if (filter.kind === "score") {
      activeFilterParts.push(`${filter.value}★`);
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
            .attr("aria-label", ballot.round_name)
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
                    h.img
                      .attrs({
                        src: entryImageUrl(entry, isSeries, "full"),
                        alt: entryLabelText(entry, isSeries),
                        draggable: "false",
                        decoding: "async",
                        fetchpriority: offset >= 0 ? "high" : "low",
                      })
                      .class("pointer-events-none h-full w-full object-contain select-none"),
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
                    stateLabel
                      ? h.div
                          .class(
                            "pointer-events-auto mx-auto inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur-md",
                          )
                          .children(IconCheck(h, { size: 14, class: "text-leaf" }), stateLabel)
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
                        "pointer-events-auto rounded-2xl border border-white/12 bg-black/55 p-3 backdrop-blur-xl [corner-shape:squircle]",
                      )
                      .children(
                        rules.method === "rating"
                          ? ScoreControl(h, {
                              entry: current,
                              scale: rules.scale,
                              value: vote?.value ?? null,
                              favoriteAllowed: rules.favorite,
                              isFavorite: vote?.favorite === true,
                              saved,
                              disabled: locked,
                              dark: true,
                              compact: true,
                              onChange: (next) =>
                                next === null
                                  ? BallotDeckMessage.Unvoted({ entryId: current.id })
                                  : BallotDeckMessage.Voted({ entryId: current.id, body: { value: next } }),
                              onToggleFavorite: (favorite) =>
                                BallotDeckMessage.Voted({ entryId: current.id, body: { favorite } }),
                              onToggleSaved: BallotDeckMessage.ToggledSaved({ entryId: current.id }),
                            })
                          : PickControl(h, {
                              entry: current,
                              rules,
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
                              onToggleSaved: BallotDeckMessage.ToggledSaved({ entryId: current.id }),
                              onRequestSingleSubmit: single ? BallotDeckMessage.RequestedSubmit() : undefined,
                            }),
                      ),
                    !single
                      ? h.div.class("pointer-events-auto flex items-center justify-between gap-2").children(
                          h.div.class("flex items-center gap-2").children(
                            h.span
                              .class(
                                "rounded-full bg-black/45 px-3 py-1.5 font-mono text-xs text-white/80 tabular-nums backdrop-blur-md",
                              )
                              .children(`${padEntry(progress.voted)}/${padEntry(progress.target)}`),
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
                                disabled: votes.length === 0,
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
      SheetView(h, {
        key: "deck-info-sheet",
        open: model.infoOpen,
        onOpenChange: (open) => BallotDeckMessage.SetInfoOpen({ open }),
        title: ballot.round_name,
        description: ballot.competition_name,
        children: h.div.class("flex flex-col gap-5").children(
          !single
            ? h.div.class("flex flex-col gap-2").children(
                h.div
                  .class("flex items-baseline justify-between gap-3")
                  .children(
                    h.span
                      .class("text-sm font-medium")
                      .children(m.vote_reviewed_of({ voted: progress.voted, total: progress.target })),
                    h.span
                      .class("font-mono text-xs text-muted-foreground tabular-nums")
                      .children(`${Math.round(progress.ratio * 100)}%`),
                  ),
                h.ol
                  .attr("aria-hidden", "true")
                  .class(`flex ${voteSegments.count > 16 ? "gap-0.5" : "gap-1"}`)
                  .children(
                    ...Array.from({ length: voteSegments.count }, (_, index) =>
                      h.li
                        .key(String(index))
                        .class(
                          `h-1 flex-1 rounded-full transition-colors duration-200 ease-(--ease-snappy) ${
                            index < voteSegments.filled
                              ? progress.complete
                                ? "bg-leaf"
                                : "bg-foreground"
                              : "bg-foreground/12"
                          }`,
                        ),
                    ),
                  ),
              )
            : null,
          h.dl
            .class("divide-y divide-dashed divide-foreground/12 rounded-2xl bg-muted/55 px-4 [corner-shape:squircle]")
            .children(
              h.div
                .class("flex items-baseline justify-between gap-4 py-3 text-sm")
                .children(
                  h.dt.class("shrink-0 text-muted-foreground").children(m.vote_info_rules()),
                  h.dd.class("min-w-0 text-end font-medium text-pretty").children(rulesLabel),
                ),
              h.div
                .class("flex items-baseline justify-between gap-4 py-3 text-sm")
                .children(
                  h.dt
                    .class("shrink-0 text-muted-foreground")
                    .children(isSeries ? m.vote_info_series() : m.vote_info_photos()),
                  h.dd.class("font-mono font-medium tabular-nums").children(String(allEntries.length)),
                ),
              h.div
                .class("flex items-baseline justify-between gap-4 py-3 text-sm")
                .children(
                  h.dt.class("shrink-0 text-muted-foreground").children(m.vote_info_anonymity()),
                  h.dd
                    .class("inline-flex items-center gap-1.5 font-medium")
                    .children(IconEyeOff(h, { size: 14, class: "text-muted-foreground" }), m.vote_blind_note()),
                ),
              deadlineText
                ? h.div
                    .class("flex items-baseline justify-between gap-4 py-3 text-sm")
                    .children(
                      h.dt.class("shrink-0 text-muted-foreground").children(m.vote_info_closes()),
                      h.dd.class("font-medium tabular-nums").children(deadlineText),
                    )
                : null,
              !locked && savedIds.size > 0
                ? h.div
                    .class("flex items-baseline justify-between gap-4 py-3 text-sm")
                    .children(
                      h.dt.class("shrink-0 text-muted-foreground").children(m.vote_filter_saved()),
                      h.dd.class("font-mono font-medium tabular-nums").children(String(savedIds.size)),
                    )
                : null,
            ),
          !locked && (single || savedIds.size > 0)
            ? h.p
                .class("px-1 text-xs leading-relaxed text-pretty text-muted-foreground")
                .children(m.vote_saved_only_hint())
            : null,
          h.div
            .class("flex items-center justify-between gap-4 px-1")
            .children(
              h.span.class("text-sm font-medium text-muted-foreground").children(m.live_language()),
              LanguageSelect(h, { key: "deck-info-language", props: {} }),
            ),
          !locked && !single && votes.length > 0
            ? UiButton(h, {
                variant: "solid",
                class: "h-12 w-full text-base",
                onClick: BallotDeckMessage.RequestedSubmitFromInfo(),
                children: m.vote_submit(),
              })
            : null,
        ),
      }),
      current && showNotes
        ? SheetView(h, {
            key: "deck-note-sheet",
            open: model.noteOpen,
            onOpenChange: (open) => BallotDeckMessage.SetNoteOpen({ open }),
            title: `${m.vote_note_label()} · #${padEntry(current.number)}`,
            description: entryMetaText(current, isSeries),
            children: NoteField(h, {
              key: `deck-note-${current.id}`,
              props: { entryId: current.id, rules, vote, locked },
              onEmit: {
                SavedNote: ({ note }) => BallotDeckMessage.Voted({ entryId: current.id, body: { note } }),
              },
            }),
          })
        : null,
    );
  },
});

const DeckGridOverlay = <M>(
  h: Html.H<M>,
  opts: {
    readonly open: boolean;
    readonly detail: BallotDetail;
    readonly entries: ReadonlyArray<BallotEntry>;
    readonly allEntries: ReadonlyArray<BallotEntry>;
    readonly activeIndex: number;
    readonly votesById: ReadonlyMap<string, BallotVote>;
    readonly savedIds: ReadonlySet<string>;
    readonly topics: ReadonlyArray<BallotTopic>;
    readonly filter: BallotFilter;
    readonly topicPosition: number | null;
    readonly metrics: VirtualGridMetrics;
    readonly scrollSeq: number;
    readonly onMetricsChange: (metrics: VirtualGridMetrics) => M;
    readonly onFilterChange: (next: BallotFilter) => M;
    readonly onTopicChange: (next: number | null) => M;
    readonly onResetFilters: M;
    readonly onSelect: (index: number) => M;
    readonly onClose: M;
  },
) => {
  const {
    open,
    detail,
    entries,
    allEntries,
    activeIndex,
    votesById,
    savedIds,
    topics,
    filter,
    topicPosition,
    metrics,
    scrollSeq,
  } = opts;

  const { rules } = detail.ballot;
  const isSeries = detail.ballot.target === "series";
  const single = isSinglePick(rules);
  const activeKey = filterKey(filter);
  const unvotedCount = allEntries.filter((entry) => !votesById.has(entry.id)).length;
  const votedCount = allEntries.filter((entry) => votesById.has(entry.id)).length;
  const favoriteCount = allEntries.filter((entry) => votesById.get(entry.id)?.favorite).length;

  const grid = computeVirtualGrid({
    itemCount: entries.length,
    breakpoints: DECK_GRID_BREAKPOINTS,
    gap: DECK_GRID_GAP,
    estimateRowHeight: (columnWidth) => columnWidth,
    metrics,
    overscan: 3,
  });

  const scrollTarget = open
    ? Math.max(0, rowOffsetForItem(activeIndex, grid.columns, grid.rowHeight, DECK_GRID_GAP) - grid.rowHeight)
    : null;

  const pills: Array<{ readonly filter: BallotFilter; readonly label: string; readonly count: number }> = [
    { filter: { kind: "all" }, label: m.vote_filter_all(), count: allEntries.length },
    {
      filter: { kind: "unvoted" },
      label: rules.method === "rating" ? m.vote_filter_unrated() : m.vote_filter_unvoted(),
      count: unvotedCount,
    },
  ];

  if (rules.method === "rating") {
    pills.push({ filter: { kind: "voted" }, label: m.vote_filter_rated(), count: votedCount });

    if (rules.favorite) {
      pills.push({ filter: { kind: "favorite" }, label: m.vote_filter_favorite(), count: favoriteCount });
    }

    if (savedIds.size > 0 || filter.kind === "saved") {
      pills.push({ filter: { kind: "saved" }, label: m.vote_filter_saved(), count: savedIds.size });
    }

    if (rules.scale === 5) {
      for (const score of [5, 4, 3, 2, 1]) {
        const count = allEntries.filter((entry) => votesById.get(entry.id)?.value === score).length;

        pills.push({ filter: { kind: "score", value: score }, label: `${score}★`, count });
      }
    }
  } else if (single) {
    if (savedIds.size > 0 || filter.kind === "saved") {
      pills.push({ filter: { kind: "saved" }, label: m.vote_filter_saved(), count: savedIds.size });
    }

    if (votedCount > 0 || filter.kind === "voted") {
      pills.push({ filter: { kind: "voted" }, label: m.vote_filter_picked(), count: votedCount });
    }
  } else {
    pills.push({ filter: { kind: "voted" }, label: m.vote_filter_picked(), count: votedCount });

    if (rules.favorite) {
      pills.push({ filter: { kind: "favorite" }, label: m.vote_filter_favorite(), count: favoriteCount });
    }

    if (savedIds.size > 0 || filter.kind === "saved") {
      pills.push({ filter: { kind: "saved" }, label: m.vote_filter_saved(), count: savedIds.size });
    }
  }

  let overlay = h.div
    .attr("aria-hidden", open ? "false" : "true")
    .class(
      `absolute inset-0 z-30 flex flex-col bg-zinc-950/95 text-white backdrop-blur-xl transition-[opacity,transform] duration-220 ease-(--ease-snappy) motion-reduce:transition-opacity motion-reduce:duration-150 ${
        open
          ? "pointer-events-auto translate-y-0 opacity-100 starting:opacity-0 motion-safe:starting:translate-y-4"
          : "pointer-events-none opacity-0 motion-safe:translate-y-4"
      }`,
    );

  if (!open) {
    overlay = overlay.attr("inert", "");
  }

  return overlay.children(
    h.div.class("flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)] pb-2").children(
      h.h2
        .class("text-base font-semibold")
        .children(
          m.vote_view_grid(),
          h.span
            .class("ms-2 font-mono text-xs font-normal text-white/55 tabular-nums")
            .children(`${entries.length}/${allEntries.length}`),
        ),
      h.button
        .attr("type", "button")
        .attr("aria-label", m.live_close())
        .class(
          "flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition-[scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/20",
        )
        .on("click", opts.onClose)
        .children(IconX(h, { size: 18 })),
    ),
    h.div
      .class(
        "flex items-center gap-1.5 overflow-x-auto px-4 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
      )
      .children(
        ...pills.map((pill) => {
          const key = filterKey(pill.filter);
          const active = activeKey === key;

          return h.button
            .key(key)
            .attr("type", "button")
            .attr("aria-pressed", active ? "true" : "false")
            .class(
              `inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
                active
                  ? "bg-white text-zinc-950"
                  : "bg-white/10 text-white/75 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/20"
              }`,
            )
            .on("click", opts.onFilterChange(active && pill.filter.kind !== "all" ? { kind: "all" } : pill.filter))
            .children(
              h.span(pill.label),
              h.span.class("font-mono text-[0.6875rem] opacity-65 tabular-nums").children(String(pill.count)),
            );
        }),
      ),
    topics.length > 1
      ? h.div
          .class(
            "flex items-center gap-1.5 overflow-x-auto px-4 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          )
          .children(
            h.button
              .attr("type", "button")
              .attr("aria-pressed", topicPosition === null ? "true" : "false")
              .class(
                `inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
                  topicPosition === null
                    ? "bg-white/20 text-white"
                    : "text-white/55 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                }`,
              )
              .on("click", opts.onTopicChange(null))
              .children(m.vote_filter_all_topics()),
            ...topics.map((topic) => {
              const active = topicPosition === topic.position;

              return h.button
                .key(String(topic.position))
                .attr("type", "button")
                .attr("aria-pressed", active ? "true" : "false")
                .class(
                  `inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
                    active
                      ? "bg-white/20 text-white"
                      : "text-white/55 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                  }`,
                )
                .on("click", opts.onTopicChange(active ? null : topic.position))
                .children(
                  h.span.class("font-mono text-[0.6875rem] opacity-55").children(padEntry(topic.position)),
                  topic.name,
                );
            }),
          )
      : null,
    h.div
      .class("flex-1 overflow-y-auto px-4 pt-0.5 pb-[max(env(safe-area-inset-bottom),16px)]")
      .onMount(
        ObserveVirtualGrid({
          fallbackWidth: 358,
          scrollToTop: scrollTarget,
          scrollSeq,
        }).pipe(Mount.map(opts.onMetricsChange)),
      )
      .children(
        entries.length === 0
          ? h.div
              .class("flex h-full flex-col items-center justify-center gap-3 text-center")
              .children(
                h.p.class("text-sm text-white/65").children(m.vote_filter_empty()),
                h.button
                  .attr("type", "button")
                  .class(
                    "rounded-full bg-white/12 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22",
                  )
                  .on("click", opts.onResetFilters)
                  .children(m.vote_filter_show_all()),
              )
          : h.div
              .class("relative w-full")
              .style({ height: `${grid.totalHeight}px` })
              .children(
                ...grid.rows.map((row) =>
                  h.div
                    .key(String(row.rowIndex))
                    .class("absolute inset-x-0 grid")
                    .style({
                      height: `${grid.rowHeight}px`,
                      gap: `${DECK_GRID_GAP}px`,
                      gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
                      transform: `translateY(${row.top}px)`,
                    })
                    .children(
                      ...entries.slice(row.startIndex, row.endIndex).map((entry, offset) => {
                        const index = row.startIndex + offset;
                        const vote = votesById.get(entry.id);
                        const isActive = index === activeIndex;
                        const isSaved = savedIds.has(entry.id);

                        return h.button
                          .key(entry.id)
                          .attr("type", "button")
                          .class(
                            `relative h-full w-full overflow-hidden rounded-lg bg-white/8 transition-transform duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-none ${
                              isActive
                                ? "ring-2 ring-white"
                                : vote?.favorite
                                  ? "ring-2 ring-golden-hour"
                                  : vote
                                    ? "ring-1 ring-white/55"
                                    : ""
                            }`,
                          )
                          .on("click", opts.onSelect(index))
                          .children(
                            h.img
                              .attrs({
                                src: entryImageUrl(entry, isSeries, "thumb"),
                                alt: entryLabelText(entry, isSeries),
                                loading: "lazy",
                                decoding: "async",
                              })
                              .class("size-full object-cover"),
                            h.span
                              .class(
                                "absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[0.625rem] leading-none text-white tabular-nums backdrop-blur-xs",
                              )
                              .children(`#${padEntry(entry.number)}`),
                            rules.method === "rating" && vote
                              ? h.span
                                  .class(
                                    `absolute top-1 right-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold tabular-nums backdrop-blur-xs ${
                                      vote.favorite ? "bg-golden-hour text-black" : "bg-black/70 text-golden-hour"
                                    }`,
                                  )
                                  .children(
                                    vote.favorite ? IconCrownFilled(h, { size: 9 }) : IconStarFilled(h, { size: 9 }),
                                    String(vote.value),
                                  )
                              : null,
                            rules.method === "pick" && vote?.favorite
                              ? h.span
                                  .class(
                                    "absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-golden-hour text-black",
                                  )
                                  .children(IconStarFilled(h, { size: 11 }))
                              : null,
                            rules.method === "pick" && vote && !vote.favorite
                              ? h.span
                                  .class(
                                    "absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-white text-black",
                                  )
                                  .children(IconCheck(h, { size: 11, stroke: 3 }))
                              : null,
                            isSaved
                              ? h.span
                                  .class(
                                    `absolute top-1 flex size-5 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-xs ${
                                      vote ? "left-1" : "right-1"
                                    }`,
                                  )
                                  .children(IconBookmarkFilled(h, { size: 11 }))
                              : null,
                          );
                      }),
                    ),
                ),
              ),
      ),
  );
};
