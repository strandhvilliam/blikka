import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { Popover } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import { trustedJson } from "@/api/client.ts";
import type { RoundRules } from "@/api/rounds.ts";
import {
  IconBookmark,
  IconBookmarkFilled,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconCrown,
  IconCrownFilled,
  IconEyeOff,
  IconFilterOff,
  IconKeyboard,
  IconLayoutGrid,
  IconMaximize,
  IconMessage,
  IconPhoto,
  IconStar,
  IconStarFilled,
  IconX,
} from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { UiButton } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { BlikkaMark } from "@/components/Wordmark.ts";
import { m } from "@/paraglide/messages.js";
import { entryLabelText, entryMetaText, NoteField } from "./BallotControls.ts";
import {
  type BallotEntry,
  type BallotFilter,
  type BallotTopic,
  ballotProgress,
  coverPhoto,
  entryImageUrl,
  filterKey,
  isSinglePick,
  padEntry,
  prefetchEntry,
  progressSegments,
} from "./BallotView.logic.ts";
import { computeVirtualGrid, type GridBreakpoint, ObserveVirtualGrid, type VirtualGridMetrics } from "./virtualGrid.ts";

const DARK_GRID_BREAKPOINTS: ReadonlyArray<GridBreakpoint> = [
  { minWidth: 0, columns: 3 },
  { minWidth: 900, columns: 4 },
  { minWidth: 1200, columns: 5 },
  { minWidth: 1520, columns: 6 },
];

const DARK_GRID_GAP = 10;
const FILMSTRIP_HALF_WINDOW = 22;

const darkPopoverSurface =
  "rounded-2xl! border! border-white/12! bg-[#1a1a18]/98! text-white! shadow-[0_18px_48px_-14px_rgb(0_0_0/0.75)]! backdrop-blur-xl!";

const StudioFilmstripMount = Mount.make(
  "BallotStudioFilmstrip",
  {
    args: {
      activeIndex: Schema.Number,
      entries: trustedJson<ReadonlyArray<BallotEntry>>(),
      isSeries: Schema.Boolean,
    },
  },
  (container: HTMLElement, initialArgs, changes) => {
    const sync = (activeIndex: number, entries: ReadonlyArray<BallotEntry>, isSeries: boolean) => {
      for (const offset of [1, -1, 2]) {
        const entry = entries[activeIndex + offset];

        if (entry) {
          prefetchEntry(entry, isSeries);
        }
      }

      const activeEl = container.querySelector<HTMLElement>("[data-active-thumb='true']");

      activeEl?.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" });
    };

    sync(initialArgs.activeIndex, initialArgs.entries, initialArgs.isSeries);

    return Stream.runForEach(changes, ({ activeIndex, entries, isSeries }) =>
      Effect.sync(() => sync(activeIndex, entries, isSeries)),
    ).pipe(Effect.as(Component.noop));
  },
);

const StudioMessage = UiSchema.TaggedEnum({
  SetPicksOpen: { open: Schema.Boolean },
  SetNoteOpen: { open: Schema.Boolean },
  SetShortcutsOpen: { open: Schema.Boolean },
  SetTopicOpen: { open: Schema.Boolean },
  ToggledNoteShortcut: {},
  ToggledGridShortcut: {},
  GridMetricsChanged: { metrics: trustedJson<VirtualGridMetrics>() },
  SelectedEntry: { index: Schema.Number },
  ToggledInspecting: { inspecting: Schema.Boolean },
  JumpedToEntry: { entryId: Schema.String },
  ChangedIndex: { index: Schema.Number },
  ChangedFilter: { filter: trustedJson<BallotFilter>() },
  ChangedTopic: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenedFullscreen: {},
  Voted: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvoted: { entryId: Schema.String },
  ToggledSaved: { entryId: Schema.String },
  RequestedSubmit: {},
  ClickedBackToSummary: {},
});

export const BallotStudioEvents = UiSchema.TaggedEnum({
  SelectEntry: { index: Schema.Number },
  ToggleInspecting: { inspecting: Schema.Boolean },
  JumpToEntry: { entryId: Schema.String },
  IndexChanged: { index: Schema.Number },
  FilterChanged: { filter: trustedJson<BallotFilter>() },
  TopicChanged: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenFullscreen: {},
  Vote: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvote: { entryId: Schema.String },
  ToggleSaved: { entryId: Schema.String },
  RequestSubmit: {},
  BackToSummary: {},
});

export type StateBanner = {
  readonly tone: "leaf" | "muted";
  readonly title: string;
  readonly body: string;
};

export const BallotStudio = Html.component({
  name: "BallotStudio",
  props: Schema.Struct({
    detail: trustedJson<BallotDetail>(),
    entries: trustedJson<ReadonlyArray<BallotEntry>>(),
    allEntries: trustedJson<ReadonlyArray<BallotEntry>>(),
    activeIndex: Schema.Number,
    inspecting: Schema.Boolean,
    votesById: trustedJson<ReadonlyMap<string, BallotVote>>(),
    savedIds: trustedJson<ReadonlySet<string>>(),
    topics: trustedJson<ReadonlyArray<BallotTopic>>(),
    filter: trustedJson<BallotFilter>(),
    topicPosition: Schema.NullOr(Schema.Number),
    locked: Schema.Boolean,
    errorMessage: Schema.NullOr(Schema.String),
    stateBanner: Schema.NullOr(trustedJson<StateBanner>()),
    rulesLabel: Schema.String,
    deadlineText: Schema.NullOr(Schema.String),
    showNotes: Schema.Boolean,
    submitting: Schema.Boolean,
    hasBackToSummary: Schema.Boolean,
  }),
  model: Schema.Struct({
    picksOpen: Schema.Boolean,
    noteOpen: Schema.Boolean,
    shortcutsOpen: Schema.Boolean,
    topicOpen: Schema.Boolean,
    gridMetrics: trustedJson<VirtualGridMetrics>(),
  }),
  message: StudioMessage,
  events: BallotStudioEvents,
}).make({
  init: () => ({
    picksOpen: false,
    noteOpen: false,
    shortcutsOpen: false,
    topicOpen: false,
    gridMetrics: { width: 1360, height: 0, scrollTop: 0 },
  }),
  subscriptions: ({ model, props }) => {
    const current = props.entries[props.activeIndex] ?? null;
    const rows: Array<HtmlKeyboard.Shortcut<typeof StudioMessage.Type>> = [];

    if (props.inspecting && props.showNotes && current !== null) {
      rows.push({ key: "n", message: StudioMessage.ToggledNoteShortcut() });
    }

    if (!model.picksOpen && !model.noteOpen && !model.shortcutsOpen && !model.topicOpen) {
      rows.push({ key: "g", message: StudioMessage.ToggledGridShortcut() });
    }

    return [rows.length > 0 ? HtmlSubscription.keySequences(rows) : false];
  },
  update: {
    SetPicksOpen: ($, { open }) => $.evolve({ picksOpen: open }),
    SetNoteOpen: ($, { open }) => $.evolve({ noteOpen: open }),
    SetShortcutsOpen: ($, { open }) => $.evolve({ shortcutsOpen: open }),
    SetTopicOpen: ($, { open }) => $.evolve({ topicOpen: open }),
    ToggledNoteShortcut: ($) => $.evolve({ noteOpen: !$.model.noteOpen }),
    ToggledGridShortcut: ($) => $.emit(BallotStudioEvents.ToggleInspecting({ inspecting: !$.props.inspecting })),
    GridMetricsChanged: ($, { metrics }) => $.evolve({ gridMetrics: metrics }),
    SelectedEntry: ($, { index }) => $.emit(BallotStudioEvents.SelectEntry({ index })),
    ToggledInspecting: ($, { inspecting }) => $.emit(BallotStudioEvents.ToggleInspecting({ inspecting })),
    JumpedToEntry: ($, { entryId }) => $.evolve({ picksOpen: false }).emit(BallotStudioEvents.JumpToEntry({ entryId })),
    ChangedIndex: ($, { index }) => $.emit(BallotStudioEvents.IndexChanged({ index })),
    ChangedFilter: ($, { filter }) => $.emit(BallotStudioEvents.FilterChanged({ filter })),
    ChangedTopic: ($, { position }) =>
      $.evolve({ topicOpen: false }).emit(BallotStudioEvents.TopicChanged({ position })),
    ResetFilters: ($) => $.emit(BallotStudioEvents.ResetFilters()),
    OpenedFullscreen: ($) => $.emit(BallotStudioEvents.OpenFullscreen()),
    Voted: ($, { entryId, body }) => $.emit(BallotStudioEvents.Vote({ entryId, body })),
    Unvoted: ($, { entryId }) => $.emit(BallotStudioEvents.Unvote({ entryId })),
    ToggledSaved: ($, { entryId }) => $.emit(BallotStudioEvents.ToggleSaved({ entryId })),
    RequestedSubmit: ($) => $.emit(BallotStudioEvents.RequestSubmit()),
    ClickedBackToSummary: ($) => $.emit(BallotStudioEvents.BackToSummary()),
  },
  view: (h, model) => {
    const {
      detail,
      entries,
      allEntries,
      activeIndex,
      inspecting,
      votesById,
      savedIds,
      topics,
      filter,
      topicPosition,
      locked,
      errorMessage,
      stateBanner,
      rulesLabel,
      deadlineText,
      showNotes,
      submitting,
      hasBackToSummary,
    } = h.props;

    const { ballot, votes } = detail;
    const { rules } = ballot;
    const isSeries = ballot.target === "series";
    const single = isSinglePick(rules);
    const progress = ballotProgress(detail);
    const current = entries[activeIndex] ?? null;
    const hasPrev = activeIndex > 0;
    const hasNext = activeIndex < entries.length - 1;
    const hasActiveFilter = filter.kind !== "all" || topicPosition !== null;

    const votedEntries: Array<BallotEntry> = [];

    for (const entry of allEntries) {
      if (votesById.has(entry.id)) {
        votedEntries.push(entry);
      }
    }

    const filterPills = buildFilterPills(rules, allEntries, votesById, savedIds, filter.kind);
    const activeKey = filterKey(filter);
    const currentVote = current ? votesById.get(current.id) : undefined;
    const currentSaved = current !== null && savedIds.has(current.id);
    const currentPicked = currentVote !== undefined;
    const currentFav = currentVote?.favorite === true;
    const pickFull = rules.method === "pick" && !currentPicked && votes.length >= rules.max_votes;

    const activeTopic =
      topicPosition !== null ? (topics.find((item) => item.position === topicPosition) ?? null) : null;

    const stripStart = Math.max(
      0,
      Math.min(activeIndex - FILMSTRIP_HALF_WINDOW, entries.length - FILMSTRIP_HALF_WINDOW * 2),
    );

    const stripEnd = Math.min(entries.length, stripStart + FILMSTRIP_HALF_WINDOW * 2 + 1);
    const stripEntries = entries.slice(stripStart, stripEnd);

    const grid = computeVirtualGrid({
      itemCount: entries.length,
      breakpoints: DARK_GRID_BREAKPOINTS,
      gap: DARK_GRID_GAP,
      estimateRowHeight: (colWidth) => colWidth * 0.75,
      metrics: model.gridMetrics,
      overscan: 3,
    });

    const viewMode = inspecting ? "focus" : "grid";

    return h.div
      .class("fixed inset-0 z-10 flex h-dvh w-full flex-col overflow-hidden bg-[#111110] text-[#f3f0e8]")
      .children(
        // Single 48px Darkroom Studio Bar
        h.header
          .class(
            "relative z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#161614] px-4",
          )
          .children(
            h.div.class("flex min-w-0 items-center gap-2.5").children(
              BlikkaMark(h, { class: "h-4 shrink-0 text-white" }),
              h.span.attr("aria-hidden", "true").class("h-4 w-px shrink-0 bg-white/12"),
              h.div
                .class("flex min-w-0 items-baseline gap-2")
                .children(
                  h.h1.class("truncate text-sm font-semibold tracking-tight text-white").children(ballot.round_name),
                  h.span.class("hidden truncate text-xs text-white/45 xl:inline").children(ballot.competition_name),
                ),
              h.span
                .attr("title", m.vote_blind_note())
                .class(
                  "hidden shrink-0 items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[0.6875rem] text-white/55 2xl:inline-flex",
                )
                .children(IconEyeOff(h, { size: 11 }), m.vote_blind_note()),
              deadlineText
                ? h.span
                    .attr("title", m.vote_status_open_until({ at: deadlineText }))
                    .class(
                      "hidden shrink-0 items-center gap-1 text-[0.6875rem] text-white/45 tabular-nums 2xl:inline-flex",
                    )
                    .children(IconClock(h, { size: 12 }), deadlineText)
                : null,
            ),
            // Center: Focus / Grid switcher + Filters
            h.div.class("flex min-w-0 items-center gap-2").children(
              h.div
                .attr("role", "radiogroup")
                .attr("data-slot", "segmented-control")
                .attr("aria-label", m.vote_view_mode())
                .class(
                  "inline-flex h-7.5 shrink-0 items-center rounded-full border border-white/10 bg-white/[0.04] p-0.5",
                )
                .children(
                  studioModeButton(h, {
                    checked: viewMode === "focus",
                    onClick: StudioMessage.ToggledInspecting({ inspecting: true }),
                    children: [IconPhoto(h, { size: 13 }), isSeries ? m.vote_view_sheet() : m.vote_view_focus()],
                  }),
                  studioModeButton(h, {
                    checked: viewMode === "grid",
                    onClick: StudioMessage.ToggledInspecting({ inspecting: false }),
                    children: [IconLayoutGrid(h, { size: 13 }), m.vote_view_grid()],
                  }),
                ),
              h.span.attr("aria-hidden", "true").class("hidden h-4 w-px shrink-0 bg-white/10 lg:block"),
              h.div
                .class(
                  "hidden min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex",
                )
                .children(
                  ...filterPills.map((pill) => {
                    const key = filterKey(pill.filter);
                    const active = activeKey === key;

                    return h.button
                      .key(key)
                      .attr("type", "button")
                      .attr("aria-pressed", active ? "true" : "false")
                      .class(
                        `inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-[background-color,color,scale] duration-140 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,color] ${
                          active
                            ? "bg-white/16 text-white"
                            : "text-white/55 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.06] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white/90"
                        }`,
                      )
                      .on(
                        "click",
                        StudioMessage.ChangedFilter({
                          filter: active && pill.filter.kind !== "all" ? { kind: "all" } : pill.filter,
                        }),
                      )
                      .children(
                        h.span(pill.label),
                        h.span.class("font-mono text-[0.6875rem] opacity-65 tabular-nums").children(String(pill.count)),
                      );
                  }),
                  topics.length > 1
                    ? Popover(h, {
                        key: "studio-topic-popover",
                        props: { open: model.topicOpen, align: "start", sideOffset: 8 },
                        onEmit: {
                          RequestedOpen: () => StudioMessage.SetTopicOpen({ open: true }),
                          RequestedClose: () => StudioMessage.SetTopicOpen({ open: false }),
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
                                    `h-7! shrink-0 gap-1 rounded-full border! px-2.5! text-xs! font-medium! ${
                                      activeTopic
                                        ? "border-white/25! bg-white/16! text-white!"
                                        : "border-white/12! bg-white/[0.04]! text-white/75! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!"
                                    }`,
                                  ),
                              })
                              .children(
                                h.span
                                  .class("max-w-32 truncate")
                                  .children(
                                    activeTopic
                                      ? `${activeTopic.position}. ${activeTopic.name}`
                                      : m.vote_filter_all_topics(),
                                  ),
                                IconChevronDown(h, { size: 13, class: "shrink-0 opacity-65" }),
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
                                        .class(
                                          `flex w-56 max-w-[calc(100vw-2rem)] flex-col gap-0.5 p-1.5 ${darkPopoverSurface}`,
                                        ),
                                    )
                                    .children(
                                      h.button
                                        .attr("type", "button")
                                        .class(
                                          `flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-start text-xs font-medium transition-colors ${
                                            topicPosition === null
                                              ? "bg-white/14 text-white"
                                              : "text-white/70 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.07] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                                          }`,
                                        )
                                        .on("click", StudioMessage.ChangedTopic({ position: null }))
                                        .children(
                                          h.span(m.vote_filter_all_topics()),
                                          topicPosition === null ? IconCheck(h, { size: 13 }) : null,
                                        ),
                                      ...topics.map((topic) => {
                                        const selected = topicPosition === topic.position;

                                        return h.button
                                          .key(String(topic.position))
                                          .attr("type", "button")
                                          .class(
                                            `flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-start text-xs font-medium transition-colors ${
                                              selected
                                                ? "bg-white/14 text-white"
                                                : "text-white/70 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.07] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                                            }`,
                                          )
                                          .on(
                                            "click",
                                            StudioMessage.ChangedTopic({ position: selected ? null : topic.position }),
                                          )
                                          .children(
                                            h.span
                                              .class("truncate")
                                              .children(
                                                h.span
                                                  .class("me-1.5 font-mono text-[0.6875rem] opacity-55")
                                                  .children(padEntry(topic.position)),
                                                topic.name,
                                              ),
                                            selected ? IconCheck(h, { size: 13, class: "shrink-0" }) : null,
                                          );
                                      }),
                                    ),
                                ),
                            ),
                          ),
                      })
                    : null,
                ),
            ),
            // Right: Segmented progress + Shortlist popover + Submit + Language
            h.div.class("flex shrink-0 items-center gap-2.5").children(
              !single
                ? [
                    Popover(h, {
                      key: "studio-picks-popover",
                      props: { open: model.picksOpen, align: "end", sideOffset: 8 },
                      onEmit: {
                        RequestedOpen: () => StudioMessage.SetPicksOpen({ open: true }),
                        RequestedClose: () => StudioMessage.SetPicksOpen({ open: false }),
                        Settled: () => undefined,
                      },
                      view: (popover) =>
                        h.div.style({ display: "contents" }).children(
                          popover
                            .trigger({
                              element: h.button
                                .attr("data-slot", "popover-trigger")
                                .attr("data-variant", "ghost")
                                .attr(
                                  "aria-label",
                                  rules.method === "rating" ? m.vote_filter_rated() : m.vote_picks_label(),
                                )
                                .class(
                                  "h-8! gap-2.5 rounded-full border! border-white/12! bg-white/[0.04]! px-3! text-white! [@media(hover:hover)_and_(pointer:fine)]:hover:border-white/22! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.08]!",
                                ),
                            })
                            .children(
                              SegmentedProgressPips(h, {
                                completed: progress.voted,
                                total: progress.target,
                                complete: progress.complete,
                                class: "hidden w-16 sm:flex",
                              }),
                              h.span
                                .class("font-mono text-xs font-medium text-white tabular-nums")
                                .children(
                                  padEntry(progress.voted),
                                  h.span.class("text-white/40").children(`/${padEntry(progress.target)}`),
                                ),
                              progress.favoriteEntry
                                ? h.span
                                    .class(
                                      "inline-flex items-center gap-0.5 font-mono text-[0.6875rem] text-golden-hour tabular-nums",
                                    )
                                    .children(
                                      rules.method === "rating"
                                        ? IconCrownFilled(h, { size: 11 })
                                        : IconStarFilled(h, { size: 11 }),
                                      `#${padEntry(progress.favoriteEntry.number)}`,
                                    )
                                : null,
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
                                      .class(
                                        `flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-3.5 ${darkPopoverSurface}`,
                                      ),
                                  )
                                  .children(
                                    h.div.class("flex items-start justify-between gap-2").children(
                                      h.div.class("min-w-0").children(
                                        popover
                                          .title(
                                            h.h2
                                              .attr("data-slot", "popover-title")
                                              .class("text-xs font-semibold text-white"),
                                          )
                                          .children(
                                            rules.method === "rating"
                                              ? m.vote_progress_rated({
                                                  voted: progress.voted,
                                                  total: progress.target,
                                                })
                                              : m.vote_progress_picked({
                                                  voted: progress.voted,
                                                  max: rules.max_votes,
                                                }),
                                          ),
                                        h.p.class("mt-0.5 text-[0.6875rem] text-white/50").children(rulesLabel),
                                      ),
                                      popover
                                        .close(
                                          h.button
                                            .attr("data-slot", "popover-close")
                                            .attr("data-variant", "ghost")
                                            .attr("aria-label", m.live_close())
                                            .class(
                                              "size-6! shrink-0 text-white/55! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!",
                                            ),
                                        )
                                        .children(IconX(h, { size: 14 })),
                                    ),
                                    votedEntries.length === 0
                                      ? h.p
                                          .class(
                                            "rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-5 text-center text-xs text-white/50",
                                          )
                                          .children(m.vote_not_picked())
                                      : h.div
                                          .class("grid max-h-72 grid-cols-3 gap-1.5 overflow-y-auto pe-0.5")
                                          .children(
                                            ...votedEntries.map((entry) => {
                                              const entryVote = votesById.get(entry.id);

                                              return h.div
                                                .key(entry.id)
                                                .class(
                                                  `group relative aspect-[4/3] overflow-hidden rounded-lg bg-white/5 ring-1 transition-shadow duration-140 ${
                                                    entryVote?.favorite
                                                      ? "ring-golden-hour"
                                                      : "ring-white/12 [@media(hover:hover)_and_(pointer:fine)]:hover:ring-white/40"
                                                  }`,
                                                )
                                                .children(
                                                  h.button
                                                    .attr("type", "button")
                                                    .class(
                                                      "block size-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white",
                                                    )
                                                    .on("click", StudioMessage.JumpedToEntry({ entryId: entry.id }))
                                                    .children(
                                                      h.img
                                                        .attrs({
                                                          src: entryImageUrl(entry, isSeries, "thumb"),
                                                          alt: entryLabelText(entry, isSeries),
                                                          loading: "lazy",
                                                          decoding: "async",
                                                        })
                                                        .class("size-full object-cover"),
                                                    ),
                                                  h.span
                                                    .class(
                                                      "pointer-events-none absolute bottom-1 left-1 rounded bg-black/70 px-1 py-px font-mono text-[0.625rem] text-white tabular-nums",
                                                    )
                                                    .children(`#${padEntry(entry.number)}`),
                                                  rules.method === "pick" && entryVote?.favorite
                                                    ? h.span
                                                        .class(
                                                          "pointer-events-none absolute top-1 left-1 flex size-4 items-center justify-center rounded-full bg-golden-hour text-black",
                                                        )
                                                        .children(IconStarFilled(h, { size: 9 }))
                                                    : null,
                                                  rules.method === "rating" && entryVote
                                                    ? h.span
                                                        .class(
                                                          `pointer-events-none absolute top-1 left-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-px font-mono text-[0.5625rem] font-semibold ${
                                                            entryVote.favorite
                                                              ? "bg-golden-hour text-black"
                                                              : "bg-black/75 text-white"
                                                          }`,
                                                        )
                                                        .children(
                                                          entryVote.favorite ? IconCrownFilled(h, { size: 8 }) : null,
                                                          `${entryVote.value}★`,
                                                        )
                                                    : null,
                                                  !locked
                                                    ? h.button
                                                        .attr("type", "button")
                                                        .attr("aria-label", m.vote_clear_rating())
                                                        .class(
                                                          "absolute top-1 right-1 flex size-4.5 items-center justify-center rounded-full bg-black/75 text-white/80 opacity-0 transition-opacity duration-120 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black [@media(hover:hover)_and_(pointer:fine)]:hover:text-white",
                                                        )
                                                        .on("click", StudioMessage.Unvoted({ entryId: entry.id }))
                                                        .children(IconX(h, { size: 10 }))
                                                    : null,
                                                );
                                            }),
                                          ),
                                  ),
                              ),
                          ),
                        ),
                    }),
                    !locked
                      ? UiButton(h, {
                          variant: "solid",
                          disabled: submitting || votes.length === 0,
                          onClick: StudioMessage.RequestedSubmit(),
                          class: "h-8! px-3.5! text-xs!",
                          children: [IconCheck(h, { size: 14, stroke: 2.5 }), m.vote_submit()],
                        })
                      : null,
                  ]
                : null,
              h.div
                .class("hidden sm:block")
                .children(LanguageSelect(h, { key: "studio-language", props: { tone: "dark" } })),
            ),
          ),
        // State & Error Strips
        stateBanner
          ? h.div
              .class("flex shrink-0 items-center gap-3 border-b border-white/[0.08] bg-[#1a1a18] px-4 py-2 text-xs")
              .children(
                h.span
                  .attr("aria-hidden", "true")
                  .class(
                    `flex size-6 shrink-0 items-center justify-center rounded-full ${
                      stateBanner.tone === "leaf" ? "bg-leaf/20 text-leaf" : "bg-white/10 text-white/70"
                    }`,
                  )
                  .children(
                    stateBanner.tone === "leaf" ? IconCheck(h, { size: 13, stroke: 2.6 }) : IconClock(h, { size: 13 }),
                  ),
                h.span.class("font-medium text-white").children(stateBanner.title),
                h.span.class("text-white/60").children(stateBanner.body),
                hasBackToSummary
                  ? h.button
                      .attr("type", "button")
                      .class(
                        "ms-auto rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14",
                      )
                      .on("click", StudioMessage.ClickedBackToSummary())
                      .children(m.vote_back_to_summary())
                  : null,
              )
          : null,
        errorMessage
          ? h.div
              .attr("role", "alert")
              .class(
                "flex shrink-0 items-center justify-center border-b border-safelight/35 bg-safelight/18 px-4 py-2 text-xs font-medium text-white",
              )
              .children(errorMessage)
          : null,
        inspecting
          ? h.div.class("flex min-h-0 flex-1 flex-col").children(
              // Edge-to-Edge Darkroom Photo Stage
              h.div
                .class("group relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-12 py-4")
                .children(
                  hasActiveFilter
                    ? h.div
                        .class(
                          "absolute top-3.5 left-4 z-10 flex items-center gap-2 rounded-full border border-white/12 bg-black/60 py-1 ps-3 pe-1.5 text-xs text-white/85 backdrop-blur-md",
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
                        currentVote || currentSaved
                          ? h.div
                              .class("pointer-events-none absolute top-4 right-5 flex items-center gap-1.5")
                              .children(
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
                                currentVote && rules.method === "pick" && currentFav
                                  ? h.span
                                      .class(
                                        "inline-flex items-center gap-1 rounded-full bg-golden-hour px-2.5 py-1 text-xs font-semibold text-black shadow-md",
                                      )
                                      .children(IconStarFilled(h, { size: 12 }), m.vote_favorite())
                                  : null,
                                currentVote && rules.method === "pick" && !currentFav
                                  ? h.span
                                      .class(
                                        "inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-black shadow-md",
                                      )
                                      .children(IconCheck(h, { size: 12, stroke: 2.6 }), m.vote_picked())
                                  : null,
                                currentVote && rules.method === "rating"
                                  ? h.span
                                      .class(
                                        "inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 font-mono text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur-md",
                                      )
                                      .children(
                                        IconStarFilled(h, { size: 12, class: "text-golden-hour" }),
                                        `${currentVote.value}/${rules.scale}`,
                                      )
                                  : null,
                                currentVote && rules.method === "rating" && currentFav
                                  ? h.span
                                      .class(
                                        "inline-flex items-center gap-1 rounded-full bg-golden-hour px-2.5 py-1 text-xs font-semibold text-black shadow-md",
                                      )
                                      .children(IconCrownFilled(h, { size: 12 }), m.vote_favorite())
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
              // Slim Docked Studio Action Bar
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
                        rules.method === "rating"
                          ? [
                              DarkroomRatingBar(h, {
                                scale: rules.scale,
                                value: currentVote?.value ?? null,
                                disabled: locked,
                                onChange: (next) =>
                                  next === null
                                    ? StudioMessage.Unvoted({ entryId: current.id })
                                    : StudioMessage.Voted({ entryId: current.id, body: { value: next } }),
                              }),
                              rules.favorite
                                ? studioToggle(h, {
                                    pressed: currentFav,
                                    disabled: locked || !currentPicked,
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
                            ]
                          : single
                            ? [
                                studioToggle(h, {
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
                                }),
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
                                      ? "border-white bg-white text-black"
                                      : "border-white/16 bg-white/[0.07] text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14"
                                  }`,
                                  children: [
                                    currentPicked ? IconCheck(h, { size: 14, stroke: 2.6 }) : null,
                                    h.span(currentPicked ? m.vote_picked() : m.vote_pick()),
                                    KeyCap(h, { label: "S", dark: !currentPicked }),
                                  ],
                                }),
                                rules.favorite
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
                                        currentFav ? IconStarFilled(h, { size: 14 }) : IconStar(h, { size: 14 }),
                                        h.span(currentFav ? m.vote_favorite_marked() : m.vote_mark_favorite()),
                                        KeyCap(h, { label: "W", dark: !currentFav }),
                                      ],
                                    })
                                  : null,
                                pickFull && !locked
                                  ? h.span
                                      .class("hidden text-xs text-white/55 xl:inline")
                                      .children(m.vote_limit_full_hint({ max: rules.max_votes }))
                                  : null,
                              ],
                        !single && !locked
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
                              children: [
                                currentSaved ? IconBookmarkFilled(h, { size: 14 }) : IconBookmark(h, { size: 14 }),
                              ],
                            })
                          : null,
                        showNotes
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
                                                rules,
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
                                        h.div.class("flex flex-col gap-2").children(
                                          ShortcutRow(h, { label: m.vote_shortcut_navigate(), keys: ["←", "→"] }),
                                          ...(rules.method === "rating"
                                            ? [
                                                ShortcutRow(h, {
                                                  label: m.vote_shortcut_rate(),
                                                  keys: [rules.scale === 10 ? "1–0" : "1–5"],
                                                }),
                                                ShortcutRow(h, { label: m.vote_shortcut_step(), keys: ["[", "]"] }),
                                                ShortcutRow(h, {
                                                  label: m.vote_shortcut_clear(),
                                                  keys: [rules.scale === 10 ? "⌫" : "0"],
                                                }),
                                                rules.favorite
                                                  ? ShortcutRow(h, { label: m.vote_shortcut_favorite(), keys: ["W"] })
                                                  : null,
                                              ]
                                            : single
                                              ? []
                                              : [
                                                  ShortcutRow(h, { label: m.vote_shortcut_pick(), keys: ["S"] }),
                                                  rules.favorite
                                                    ? ShortcutRow(h, { label: m.vote_shortcut_favorite(), keys: ["W"] })
                                                    : null,
                                                ]),
                                          ShortcutRow(h, { label: m.vote_shortcut_save(), keys: ["B"] }),
                                          showNotes
                                            ? ShortcutRow(h, { label: m.vote_note_label(), keys: ["N"] })
                                            : null,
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
              // Horizontal Filmstrip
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
                          const saved = savedIds.has(entry.id);

                          let thumbBtn = h.button
                            .key(entry.id)
                            .attr("type", "button")
                            .attr("aria-label", entryLabelText(entry, isSeries))
                            .class(
                              `relative aspect-[4/3] h-14 shrink-0 overflow-hidden rounded-md bg-white/5 transition-[opacity,box-shadow] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                                isActive
                                  ? "opacity-100 ring-2 ring-white"
                                  : vote?.favorite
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
                                    `absolute top-1 right-1 flex size-3.5 items-center justify-center rounded-full ${
                                      vote.favorite ? "bg-golden-hour text-black" : "bg-white text-black"
                                    }`,
                                  )
                                  .children(
                                    vote.favorite
                                      ? rules.method === "rating"
                                        ? IconCrownFilled(h, { size: 8 })
                                        : IconStarFilled(h, { size: 8 })
                                      : rules.method === "rating"
                                        ? h.span.class("font-mono text-[0.5rem] font-bold").children(String(vote.value))
                                        : IconCheck(h, { size: 9, stroke: 3 }),
                                  )
                              : null,
                          );
                        }),
                      ),
                  )
                : null,
            )
          : h.div
              .class("min-h-0 flex-1 overflow-y-auto px-4 py-3.5")
              .onMount(
                ObserveVirtualGrid({
                  fallbackWidth: 1360,
                  scrollToTop: null,
                  scrollSeq: 0,
                }).pipe(Mount.map((metrics) => StudioMessage.GridMetricsChanged({ metrics }))),
              )
              .children(
                entries.length === 0
                  ? h.div.class("flex h-full flex-col items-center justify-center gap-3 text-center").children(
                      IconFilterOff(h, { size: 24, stroke: 1.5, class: "text-white/40" }),
                      h.p.class("text-sm text-white/60").children(m.vote_filter_empty()),
                      UiButton(h, {
                        onClick: StudioMessage.ResetFilters(),
                        children: m.vote_filter_show_all(),
                      }),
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
                              gap: `${DARK_GRID_GAP}px`,
                              gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
                              transform: `translateY(${row.top}px)`,
                            })
                            .children(
                              ...entries.slice(row.startIndex, row.endIndex).map((entry, offset) => {
                                const index = row.startIndex + offset;
                                const vote = votesById.get(entry.id);
                                const saved = savedIds.has(entry.id);
                                const isActive = entry.id === current?.id;
                                const photo = coverPhoto(entry);

                                return h.button
                                  .key(entry.id)
                                  .attr("type", "button")
                                  .class(
                                    `group relative h-full w-full overflow-hidden rounded-lg bg-white/[0.04] text-start transition-[scale,box-shadow] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-safe:active:scale-[0.985] motion-reduce:transition-[box-shadow] ${
                                      isActive
                                        ? "ring-2 ring-white"
                                        : vote?.favorite
                                          ? "ring-2 ring-golden-hour"
                                          : vote || saved
                                            ? "ring-1 ring-white/55"
                                            : "ring-1 ring-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:ring-white/35"
                                    }`,
                                  )
                                  .on("click", StudioMessage.SelectedEntry({ index }))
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
                                        "absolute bottom-2 left-2 rounded-md bg-black/65 px-1.5 py-0.5 font-mono text-[0.6875rem] font-medium text-white tabular-nums backdrop-blur-xs",
                                      )
                                      .children(
                                        `#${padEntry(entry.number)}`,
                                        isSeries
                                          ? h.span
                                              .class("ms-1 font-sans font-normal text-white/75")
                                              .children(`· ${m.vote_series_photos({ count: entry.photos.length })}`)
                                          : topics.length > 1 && photo
                                            ? h.span
                                                .class("ms-1 font-sans font-normal text-white/75")
                                                .children(`· ${photo.topic_name}`)
                                            : null,
                                      ),
                                    h.div.class("absolute top-2 right-2 flex items-center gap-1").children(
                                      vote?.note
                                        ? h.span
                                            .attr("title", m.vote_has_note())
                                            .class(
                                              "flex size-6 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-xs",
                                            )
                                            .children(IconMessage(h, { size: 12 }))
                                        : null,
                                      rules.method === "rating" && vote
                                        ? h.span
                                            .class(
                                              "inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[0.6875rem] font-semibold text-white tabular-nums backdrop-blur-xs",
                                            )
                                            .children(
                                              IconStarFilled(h, { size: 10, class: "text-golden-hour" }),
                                              rules.scale === 10 ? `${vote.value}/10` : String(vote.value),
                                            )
                                        : null,
                                      rules.method === "rating" && vote?.favorite
                                        ? h.span
                                            .class(
                                              "inline-flex items-center gap-1 rounded-full bg-golden-hour px-2 py-0.5 text-[0.6875rem] font-semibold text-black shadow-xs",
                                            )
                                            .children(IconCrownFilled(h, { size: 10 }), m.vote_favorite())
                                        : null,
                                      rules.method === "pick" && vote?.favorite
                                        ? h.span
                                            .class(
                                              "inline-flex items-center gap-1 rounded-full bg-golden-hour px-2 py-0.5 text-[0.6875rem] font-semibold text-black shadow-xs",
                                            )
                                            .children(IconStarFilled(h, { size: 10 }), m.vote_favorite())
                                        : null,
                                      rules.method === "pick" && vote && !vote.favorite
                                        ? h.span
                                            .class(
                                              "inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[0.6875rem] font-semibold text-black shadow-xs",
                                            )
                                            .children(IconCheck(h, { size: 10, stroke: 2.8 }), m.vote_picked())
                                        : null,
                                      saved
                                        ? h.span
                                            .attr("title", m.vote_saved_maybe())
                                            .class(
                                              vote
                                                ? "flex size-6 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-xs"
                                                : "inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[0.6875rem] font-semibold text-black shadow-xs",
                                            )
                                            .children(
                                              IconBookmarkFilled(h, { size: vote ? 11 : 10 }),
                                              !vote ? m.vote_saved_maybe() : null,
                                            )
                                        : null,
                                    ),
                                  );
                              }),
                            ),
                        ),
                      ),
              ),
      );
  },
});

const studioModeButton = <M>(
  h: Html.H<M>,
  opts: {
    readonly checked: boolean;
    readonly onClick: M;
    readonly children: ReadonlyArray<UiChild<M>>;
  },
) => {
  let btn = h.button
    .attr("type", "button")
    .attr("role", "radio")
    .attr("data-slot", "segmented-control-item")
    .attr("aria-checked", opts.checked ? "true" : "false")
    .class(
      `inline-flex h-full items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors ${
        opts.checked ? "bg-white text-black shadow-xs" : "text-white/65"
      }`,
    )
    .on("click", opts.onClick);

  if (opts.checked) {
    btn = btn.attr("data-checked", "");
  }

  return btn.children(...opts.children);
};

const studioToggle = <M>(
  h: Html.H<M>,
  opts: {
    readonly pressed: boolean;
    readonly disabled?: boolean | undefined;
    readonly "aria-label"?: string | undefined;
    readonly title?: string | undefined;
    readonly class: string;
    readonly onClick: M;
    readonly children: ReadonlyArray<UiChild<M>>;
  },
) => {
  let btn = h.button
    .attr("type", "button")
    .attr("data-slot", "toggle")
    .attr("aria-pressed", opts.pressed ? "true" : "false")
    .class(opts.class);

  if (opts.pressed) {
    btn = btn.attr("data-pressed", "");
  }

  if (opts["aria-label"]) {
    btn = btn.attr("aria-label", opts["aria-label"]);
  }

  if (opts.title) {
    btn = btn.attr("title", opts.title);
  }

  if (opts.disabled) {
    btn = btn.disabled(true).attr("data-disabled", "");
  } else {
    btn = btn.on("click", opts.onClick);
  }

  return btn.children(...opts.children);
};

const buildFilterPills = (
  rules: RoundRules,
  entries: ReadonlyArray<BallotEntry>,
  votesById: ReadonlyMap<string, BallotVote>,
  savedIds: ReadonlySet<string>,
  activeFilterKind: BallotFilter["kind"],
): Array<{ readonly filter: BallotFilter; readonly label: string; readonly count: number }> => {
  if (isSinglePick(rules)) {
    return [
      { filter: { kind: "all" }, label: m.vote_filter_all(), count: entries.length },
      { filter: { kind: "saved" }, label: m.vote_filter_saved(), count: savedIds.size },
    ];
  }

  let unvoted = 0;
  let voted = 0;
  let favorite = 0;

  for (const entry of entries) {
    const vote = votesById.get(entry.id);

    if (!vote) {
      unvoted++;
    } else {
      voted++;

      if (vote.favorite) {
        favorite++;
      }
    }
  }

  const pills: Array<{ readonly filter: BallotFilter; readonly label: string; readonly count: number }> = [
    { filter: { kind: "all" }, label: m.vote_filter_all(), count: entries.length },
    {
      filter: { kind: "unvoted" },
      label: rules.method === "rating" ? m.vote_filter_unrated() : m.vote_filter_unvoted(),
      count: unvoted,
    },
    {
      filter: { kind: "voted" },
      label: rules.method === "rating" ? m.vote_filter_rated() : m.vote_filter_picked(),
      count: voted,
    },
  ];

  if (rules.favorite) {
    pills.push({ filter: { kind: "favorite" }, label: m.vote_filter_favorite(), count: favorite });
  }

  if (savedIds.size > 0 || activeFilterKind === "saved") {
    pills.push({ filter: { kind: "saved" }, label: m.vote_filter_saved(), count: savedIds.size });
  }

  if (rules.method === "rating" && rules.scale === 5) {
    for (const score of [5, 4, 3, 2, 1]) {
      let scoreCount = 0;

      for (const entry of entries) {
        if (votesById.get(entry.id)?.value === score) {
          scoreCount++;
        }
      }

      if (scoreCount > 0) {
        pills.push({ filter: { kind: "score", value: score }, label: `${score}★`, count: scoreCount });
      }
    }
  }

  return pills;
};

const SegmentedProgressPips = <M>(
  h: Html.H<M>,
  opts: {
    readonly completed: number;
    readonly total: number;
    readonly complete: boolean;
    readonly class?: string | undefined;
  },
) => {
  const { count, filled } = progressSegments(opts.completed, opts.total, 12);

  if (count === 0) {
    return null;
  }

  return h.ol
    .attr("aria-hidden", "true")
    .class(`flex items-center gap-0.5 ${opts.class ?? "w-16"}`)
    .children(
      ...Array.from({ length: count }, (_, idx) =>
        h.li
          .key(String(idx))
          .class(
            `h-1 flex-1 rounded-full transition-colors duration-200 ease-(--ease-snappy) ${
              idx < filled ? (opts.complete ? "bg-leaf" : "bg-white/90") : "bg-white/15"
            }`,
          ),
      ),
    );
};

const DarkroomRatingBar = <M>(
  h: Html.H<M>,
  opts: {
    readonly scale: 5 | 10;
    readonly value: number | null;
    readonly disabled: boolean;
    readonly onChange: (next: number | null) => M;
  },
) => {
  const { scale, value, disabled, onChange } = opts;
  const scores = Array.from({ length: scale }, (_, idx) => idx + 1);

  return h.div.class("flex items-center gap-1.5").children(
    h.div.class("flex items-center gap-1").children(
      ...scores.map((score) => {
        const active = value === score;
        const filled = value !== null && score <= value;

        let btn = h.button
          .key(String(score))
          .attr("type", "button")
          .attr("aria-label", m.vote_score_of({ value: score, scale }))
          .attr("aria-pressed", active ? "true" : "false")
          .class(
            `flex h-9 min-w-8.5 items-center justify-center rounded-lg border font-mono text-xs font-medium tabular-nums transition-[scale,background-color,border-color,color] duration-120 ease-(--ease-snappy) disabled:opacity-40 motion-safe:active:scale-[0.95] motion-reduce:transition-[background-color,border-color,color] ${
              active
                ? "border-golden-hour bg-golden-hour text-black"
                : filled
                  ? "border-golden-hour/40 bg-golden-hour/20 text-white"
                  : "border-white/14 bg-white/[0.06] text-white/75 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
            }`,
          );

        if (disabled) {
          btn = btn.disabled(true);
        } else {
          btn = btn.on("click", onChange(active ? null : score));
        }

        return btn.children(
          scale === 5
            ? IconStarFilled(h, {
                size: 15,
                class: active ? "text-black" : filled ? "text-golden-hour" : "text-white/30",
              })
            : String(score),
        );
      }),
    ),
    value !== null && !disabled
      ? h.button
          .attr("type", "button")
          .class(
            "rounded-full px-2 py-1 text-xs font-medium text-white/55 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white",
          )
          .on("click", onChange(null))
          .children(m.vote_clear_rating())
      : null,
  );
};

const ShortcutRow = <M>(h: Html.H<M>, opts: { readonly label: string; readonly keys: ReadonlyArray<string> }) =>
  h.div
    .class("flex items-center justify-between gap-3")
    .children(
      h.span(opts.label),
      h.span
        .class("flex items-center gap-0.5")
        .children(...opts.keys.map((key) => KeyCap(h, { label: key, dark: true }))),
    );

const KeyCap = <M>(h: Html.H<M>, opts: { readonly label: string; readonly dark?: boolean | undefined }) =>
  h.kbd
    .key(opts.label)
    .class(
      `inline-flex h-4.5 min-w-4.5 items-center justify-center rounded border px-1 font-mono text-[0.625rem] leading-none font-medium ${
        opts.dark ? "border-white/15 bg-white/8 text-white/65" : "border-black/15 bg-black/8 text-black/65"
      }`,
    )
    .children(opts.label);
