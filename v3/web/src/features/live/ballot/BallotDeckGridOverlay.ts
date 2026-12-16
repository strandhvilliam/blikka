import type * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import { IconBookmarkFilled, IconCheck, IconCrownFilled, IconStarFilled, IconX } from "@/components/icons.ts";
import { m } from "@/paraglide/messages.js";
import { entryLabelText } from "../BallotControls.ts";
import {
  type BallotEntry,
  type BallotFilter,
  type BallotTopic,
  entryImageUrl,
  filterKey,
  isSinglePick,
  padEntry,
} from "../BallotView.logic.ts";
import {
  computeVirtualGrid,
  type GridBreakpoint,
  ObserveVirtualGrid,
  rowOffsetForItem,
  type VirtualGridMetrics,
} from "../virtualGrid.ts";

const DECK_GRID_BREAKPOINTS: ReadonlyArray<GridBreakpoint> = [
  { minWidth: 0, columns: 3 },
  { minWidth: 640, columns: 4 },
  { minWidth: 768, columns: 6 },
];

const DECK_GRID_GAP = 6;

export const DeckGridOverlay = <M>(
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
