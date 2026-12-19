import * as Mount from "effect/ui/Mount";
import {
  IconBookmarkFilled,
  IconCheck,
  IconCrownFilled,
  IconFilterOff,
  IconMessage,
  IconStarFilled,
} from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { entryLabelText } from "../BallotControls.ts";
import { coverPhoto, entryImageUrl, isFavoriteVote, padEntry } from "../BallotView.logic.ts";
import { computeVirtualGrid, type GridBreakpoint, ObserveVirtualGrid } from "../virtualGrid.ts";
import { BallotStudioDef, StudioMessage, type StudioViewState } from "./BallotStudio.def.ts";

const DARK_GRID_BREAKPOINTS: ReadonlyArray<GridBreakpoint> = [
  { minWidth: 0, columns: 3 },
  { minWidth: 900, columns: 4 },
  { minWidth: 1200, columns: 5 },
  { minWidth: 1520, columns: 6 },
];

const DARK_GRID_GAP = 10;

export const StudioGridFragment = BallotStudioDef.fragment((h, state: StudioViewState) => {
  const { detail, entries, topics } = h.props;
  const { model, isJury, isSeries, votesById, starsById, savedIds, current } = state;
  const { ranking } = detail.ballot;

  const grid = computeVirtualGrid({
    itemCount: entries.length,
    breakpoints: DARK_GRID_BREAKPOINTS,
    gap: DARK_GRID_GAP,
    estimateRowHeight: (colWidth) => colWidth * 0.75,
    metrics: model.gridMetrics,
    overscan: 3,
  });

  return h.div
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
                      const stars = isJury ? starsById.get(entry.id) : undefined;
                      const saved = !isJury && savedIds.has(entry.id);
                      const isActive = entry.id === current?.id;

                      const isTop =
                        isFavoriteVote(vote, ranking) ||
                        (ranking === "ranked" && vote !== undefined && vote.rank === 1);

                      const photo = coverPhoto(entry);

                      return h.button
                        .key(entry.id)
                        .attr("type", "button")
                        .class(
                          `group relative h-full w-full overflow-hidden rounded-lg bg-white/[0.04] text-start transition-[scale,box-shadow] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-safe:active:scale-[0.985] motion-reduce:transition-[box-shadow] ${
                            isActive
                              ? "ring-2 ring-white"
                              : isTop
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
                            stars !== undefined
                              ? h.span
                                  .class(
                                    "inline-flex items-center gap-0.5 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[0.6875rem] font-semibold text-white tabular-nums backdrop-blur-xs",
                                  )
                                  .children(IconStarFilled(h, { size: 10, class: "text-golden-hour" }), String(stars))
                              : null,
                            vote && ranking === "ranked" && vote.rank !== null
                              ? h.span
                                  .class(
                                    `inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[0.6875rem] font-semibold shadow-xs tabular-nums ${
                                      vote.rank === 1 ? "bg-golden-hour text-black" : "bg-white text-black"
                                    }`,
                                  )
                                  .children(vote.rank === 1 ? IconCrownFilled(h, { size: 10 }) : null, `#${vote.rank}`)
                              : null,
                            vote && ranking === "favorite" && isFavoriteVote(vote, ranking)
                              ? h.span
                                  .class(
                                    "inline-flex items-center gap-1 rounded-full bg-golden-hour px-2 py-0.5 text-[0.6875rem] font-semibold text-black shadow-xs",
                                  )
                                  .children(IconCrownFilled(h, { size: 10 }), m.vote_favorite())
                              : null,
                            vote && ranking !== "ranked" && !isFavoriteVote(vote, ranking)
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
    );
});
