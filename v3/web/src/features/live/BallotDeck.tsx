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
} from "@tabler/icons-react";
import { Button } from "@ui-sdk/react/button";
import { Progress } from "@ui-sdk/react/progress";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { Sheet } from "@/components/Sheet.tsx";
import { m } from "@/paraglide/messages.js";
import { NoteField, PickControl, ScoreControl } from "./BallotControls.tsx";
import {
  type BallotEntry,
  type BallotFilter,
  type BallotTopic,
  ballotProgress,
  entryPhotoUrl,
  filterKey,
  initialWheelPagerState,
  isSinglePick,
  padEntry,
  prefetchEntryPhoto,
  progressSegments,
  stepWheelPager,
} from "./BallotView.logic.ts";
import { type GridBreakpoint, useVirtualGrid } from "./virtualGrid.ts";

const DECK_GRID_BREAKPOINTS: ReadonlyArray<GridBreakpoint> = [
  { minWidth: 0, columns: 3 },
  { minWidth: 640, columns: 4 },
  { minWidth: 768, columns: 6 },
];

const DECK_GRID_GAP = 6;

const glassButton =
  "flex size-11 shrink-0 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65";

export function BallotDeck({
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
  onBack,
  onIndexChange,
  onFilterChange,
  onTopicChange,
  onResetFilters,
  onOpenFullscreen,
  onVote,
  onUnvote,
  onToggleSaved,
  onRequestSubmit,
}: {
  detail: BallotDetail;
  entries: ReadonlyArray<BallotEntry>;
  allEntries: ReadonlyArray<BallotEntry>;
  activeIndex: number;
  votesById: ReadonlyMap<string, BallotVote>;
  savedIds: ReadonlySet<string>;
  topics: ReadonlyArray<BallotTopic>;
  filter: BallotFilter;
  topicPosition: number | null;
  locked: boolean;
  errorMessage: string | null;
  stateLabel: string | null;
  rulesLabel: string;
  deadlineText: string | null;
  showNotes: boolean;
  onBack?: () => void;
  onIndexChange: (next: number) => void;
  onFilterChange: (next: BallotFilter) => void;
  onTopicChange: (next: number | null) => void;
  onResetFilters: () => void;
  onOpenFullscreen: () => void;
  onVote: (submissionId: string, body: { value?: number; favorite?: boolean; note?: string | null }) => void;
  onUnvote: (submissionId: string) => void;
  onToggleSaved: (submissionId: string) => void;
  onRequestSubmit: () => void;
}) {
  const { ballot, votes } = detail;
  const { rules } = ballot;
  const single = isSinglePick(rules);
  const progress = ballotProgress(detail);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [gridOpen, setGridOpen] = useState(false);
  const [gridMounted, setGridMounted] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startOffset: number;
    axis: "pending" | "x" | "y";
    moved: boolean;
    samples: Array<{ x: number; t: number }>;
  } | null>(null);

  const settleRef = useRef<{
    timer: number;
    cleanup: () => void;
  } | null>(null);

  const current = entries[activeIndex] ?? null;
  const prevEntry = activeIndex > 0 ? (entries[activeIndex - 1] ?? null) : null;
  const nextEntry = activeIndex < entries.length - 1 ? (entries[activeIndex + 1] ?? null) : null;
  const vote = current ? votesById.get(current.submission_id) : undefined;
  const saved = current ? savedIds.has(current.submission_id) : false;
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

  const clearSettle = useCallback(() => {
    const active = settleRef.current;

    if (!active) {
      return;
    }

    window.clearTimeout(active.timer);
    active.cleanup();
    settleRef.current = null;
  }, []);

  // Reset track synchronously before paint whenever activeIndex changes so the incoming slot
  // (already mounted with the same React key) stays pixel-identical at 0px with zero blink.
  useLayoutEffect(() => {
    clearSettle();
    const track = trackRef.current;

    if (track) {
      track.style.transition = "none";
      track.style.transform = "translate3d(0px, 0, 0)";
    }
  }, [activeIndex, entries, clearSettle]);

  useEffect(() => clearSettle, [clearSettle]);

  // Prefetch 2-3 photos ahead and 2 behind in the browser cache (prev/next are already live in the 3-slot track).
  useEffect(() => {
    for (const offset of [2, 3, -2]) {
      const entry = entries[activeIndex + offset];

      if (entry) {
        prefetchEntryPhoto(entry.submission_id, "full");
      }
    }
  }, [activeIndex, entries]);

  const animateStep = useCallback(
    (requested: -1 | 0 | 1) => {
      const track = trackRef.current;
      const step: -1 | 0 | 1 = (requested === -1 && !hasPrev) || (requested === 1 && !hasNext) ? 0 : requested;

      clearSettle();

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (!track || reducedMotion) {
        if (track) {
          track.style.transition = "none";
          track.style.transform = "translate3d(0px, 0, 0)";
        }

        if (step !== 0) {
          onIndexChange(activeIndex + step);
        }

        return;
      }

      const width = stageRef.current?.clientWidth ?? window.innerWidth;
      const targetX = -step * width;

      const finish = () => {
        clearSettle();

        if (step !== 0) {
          onIndexChange(activeIndex + step);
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

      settleRef.current = {
        timer,
        cleanup: () => track.removeEventListener("transitionend", onEnd),
      };

      track.style.transition = "transform 220ms var(--ease-snappy)";
      track.style.transform = `translate3d(${targetX}px, 0, 0)`;
    },
    [activeIndex, hasPrev, hasNext, onIndexChange, clearSettle],
  );

  // Intercept horizontal trackpad/wheel gestures so even a hard flick steps strictly one photo at a time.
  useEffect(() => {
    const stage = stageRef.current;

    if (!stage) {
      return;
    }

    const pager = initialWheelPagerState();

    const onWheel = (event: WheelEvent) => {
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      const delta = horizontal ? event.deltaX : event.shiftKey ? event.deltaY : 0;

      if (delta === 0) {
        return;
      }

      event.preventDefault();
      const step = stepWheelPager(pager, delta, event.timeStamp);

      if (step !== 0 && settleRef.current === null) {
        animateStep(step);
      }
    };

    stage.addEventListener("wheel", onWheel, { passive: false });

    return () => stage.removeEventListener("wheel", onWheel);
  }, [animateStep]);

  const openGrid = () => {
    setGridMounted(true);
    setGridOpen(true);
  };

  const slots: Array<{ entry: BallotEntry; offset: -1 | 0 | 1 }> = [];

  if (prevEntry) {
    slots.push({ entry: prevEntry, offset: -1 });
  }

  if (current) {
    slots.push({ entry: current, offset: 0 });
  }

  if (nextEntry) {
    slots.push({ entry: nextEntry, offset: 1 });
  }

  return (
    <div className="fixed inset-0 z-10 flex h-dvh w-full flex-col overflow-hidden bg-zinc-950 text-white">
      {entries.length > 0 && current ? (
        <section
          ref={stageRef}
          aria-label={ballot.round_name}
          onPointerDown={(event) => {
            if (event.button !== 0 || dragRef.current) {
              return;
            }

            let startOffset = 0;
            const track = trackRef.current;

            if (track && settleRef.current) {
              startOffset = new DOMMatrix(window.getComputedStyle(track).transform).m41;
              clearSettle();
              track.style.transition = "none";
              track.style.transform = `translate3d(${startOffset}px, 0, 0)`;
            }

            dragRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              startOffset,
              axis: startOffset !== 0 ? "x" : "pending",
              moved: startOffset !== 0,
              samples: [{ x: event.clientX, t: performance.now() }],
            };
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;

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
                  event.currentTarget.setPointerCapture(event.pointerId);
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

            const track = trackRef.current;

            if (!track) {
              return;
            }

            const width = stageRef.current?.clientWidth ?? window.innerWidth;
            const raw = drag.startOffset + dx;
            const atEdge = (raw > 0 && !hasPrev) || (raw < 0 && !hasNext);

            const clamped = atEdge
              ? Math.sign(raw) * (1 - 1 / (1 + Math.abs(raw) / 160)) * 84
              : Math.max(-width, Math.min(width, raw));

            track.style.transition = "none";
            track.style.transform = `translate3d(${clamped}px, 0, 0)`;
          }}
          onPointerUp={(event) => {
            const drag = dragRef.current;

            if (!drag || drag.pointerId !== event.pointerId) {
              return;
            }

            dragRef.current = null;

            if (!drag.moved) {
              setChromeVisible((visible) => !visible);

              return;
            }

            if (drag.axis !== "x") {
              return;
            }

            const width = stageRef.current?.clientWidth ?? window.innerWidth;
            const totalDx = drag.startOffset + (event.clientX - drag.startX);
            const first = drag.samples[0];
            const last = drag.samples[drag.samples.length - 1];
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
          }}
          onPointerCancel={(event) => {
            if (dragRef.current?.pointerId === event.pointerId) {
              dragRef.current = null;
              animateStep(0);
            }
          }}
          className="relative h-full w-full touch-none overflow-hidden bg-zinc-950 select-none"
        >
          <div ref={trackRef} className="relative h-full w-full will-change-transform">
            {slots.map(({ entry, offset }) => {
              const entryLabel = m.vote_entry({ n: entry.number });

              return (
                <div
                  key={entry.submission_id}
                  aria-hidden={offset !== 0 || undefined}
                  style={{ transform: `translate3d(${offset * 100}%, 0, 0)` }}
                  className="absolute inset-0 flex h-full w-full items-center justify-center bg-zinc-950"
                >
                  <img
                    src={entryPhotoUrl(entry.submission_id, "full")}
                    alt={`${entryLabel} · ${entry.topic_name}`}
                    draggable={false}
                    decoding="async"
                    fetchPriority={offset >= 0 ? "high" : "low"}
                    className="pointer-events-none h-full w-full object-contain select-none"
                  />
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
          <p className="text-base font-medium text-white">{m.vote_filter_empty()}</p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={onResetFilters}
              className="rounded-full bg-white/12 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22"
            >
              {m.vote_filter_show_all()}
            </button>
          )}
        </div>
      )}

      {/* Top and bottom gradient scrims + floating chrome */}
      <div
        className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-180 ease-(--ease-snappy) ${
          chromeVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-black/75 via-black/35 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-56 bg-linear-to-t from-black/85 via-black/45 to-transparent" />

        {/* Segmented progress along the top edge (matches v3 EntryPage / LiveRoll) */}
        {browseSegments.count > 0 && (
          <div className="absolute inset-x-0 top-0 px-3 pt-[max(env(safe-area-inset-top),8px)]">
            <Progress
              value={activeIndex + 1}
              max={entries.length}
              aria-label={m.vote_reviewed_of({ voted: activeIndex + 1, total: entries.length })}
              className={`flex w-full ${browseSegments.count > 18 ? "gap-0.5" : "gap-1"}`}
            >
              {Array.from({ length: browseSegments.count }, (_, index) => (
                <span key={index} aria-hidden className="h-1 flex-1 overflow-hidden rounded-full bg-white/18">
                  <span
                    data-done={index < browseSegments.filled ? "" : undefined}
                    className="block size-full origin-left scale-x-0 rounded-full bg-white/90 transition-transform duration-200 ease-(--ease-snappy) data-done:scale-x-100 rtl:origin-right motion-reduce:scale-x-100 motion-reduce:opacity-0 motion-reduce:transition-opacity motion-reduce:data-done:opacity-100"
                  />
                </span>
              ))}
            </Progress>
          </div>
        )}

        {/* Floating top bar */}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 px-3 pt-[max(calc(env(safe-area-inset-top)+18px),20px)]">
          <div className="pointer-events-auto flex items-center gap-1.5">
            {onBack && (
              <button type="button" onClick={onBack} aria-label={m.vote_back()} className={glassButton}>
                <IconArrowLeft aria-hidden size={20} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              aria-label={m.vote_info_title()}
              className={glassButton}
            >
              <IconInfoCircle aria-hidden size={20} />
            </button>
          </div>

          <div className="pointer-events-auto flex min-w-0 items-center">
            <div className="flex min-w-0 items-center gap-2 rounded-full bg-black/45 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-md">
              <span className="shrink-0 font-mono tabular-nums">
                {entries.length > 0 ? padEntry(activeIndex + 1) : "00"}
                <span className="mx-0.5 text-white/45">/</span>
                {padEntry(entries.length)}
              </span>
              {current && (
                <>
                  <span aria-hidden className="text-white/30">
                    ·
                  </span>
                  <span className="truncate text-white/85">{current.topic_name}</span>
                </>
              )}
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            {current && (
              <button
                type="button"
                onClick={onOpenFullscreen}
                aria-label={m.vote_fullscreen()}
                className={`${glassButton} hidden sm:flex`}
              >
                <IconMaximize aria-hidden size={18} />
              </button>
            )}
            <button type="button" onClick={openGrid} aria-label={m.vote_view_grid()} className={glassButton}>
              <IconLayoutGrid aria-hidden size={20} />
            </button>
          </div>
        </div>

        {/* Desktop side chevrons */}
        {entries.length > 1 && (
          <div className="absolute inset-x-4 top-1/2 hidden -translate-y-1/2 items-center justify-between sm:flex">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() => animateStep(-1)}
              aria-label={m.vote_prev_photo()}
              className="pointer-events-auto flex size-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[opacity,background-color] disabled:pointer-events-none disabled:opacity-25 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65"
            >
              <IconChevronLeft aria-hidden size={24} />
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={() => animateStep(1)}
              aria-label={m.vote_next_photo()}
              className="pointer-events-auto flex size-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[opacity,background-color] disabled:pointer-events-none disabled:opacity-25 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65"
            >
              <IconChevronRight aria-hidden size={24} />
            </button>
          </div>
        )}

        {/* Floating bottom action dock */}
        {current && (
          <div className="absolute inset-x-0 bottom-0">
            <div className="mx-auto flex w-full max-w-md flex-col items-stretch gap-2.5 px-4 pb-[max(env(safe-area-inset-bottom),18px)]">
              {errorMessage && (
                <div
                  role="alert"
                  className="pointer-events-auto mx-auto rounded-full bg-safelight px-3.5 py-1.5 text-center text-xs font-medium text-white shadow-lg"
                >
                  {errorMessage}
                </div>
              )}

              {stateLabel && (
                <div className="pointer-events-auto mx-auto inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur-md">
                  <IconCheck aria-hidden size={14} className="text-leaf" />
                  {stateLabel}
                </div>
              )}

              {hasActiveFilter && activeFilterLabel && (
                <div className="pointer-events-auto mx-auto inline-flex max-w-full items-center gap-1 rounded-full border border-white/14 bg-black/60 py-1 ps-3 pe-1 text-xs text-white shadow-[0_6px_20px_rgb(0_0_0/0.35)] backdrop-blur-xl transition-[opacity,transform] duration-180 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5">
                  <button
                    type="button"
                    onClick={openGrid}
                    className="flex min-w-0 items-center gap-1.5 pe-1 text-white transition-opacity duration-150 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-80"
                  >
                    {filter.kind === "saved" ? (
                      <IconBookmarkFilled aria-hidden size={12} className="shrink-0 text-white/80" />
                    ) : (
                      <IconFilter aria-hidden size={12} className="shrink-0 text-white/70" />
                    )}
                    <span className="truncate font-medium">{activeFilterLabel}</span>
                    <span className="shrink-0 font-mono text-[0.6875rem] text-white/55 tabular-nums">
                      {entries.length}/{allEntries.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onResetFilters}
                    aria-label={m.vote_filter_clear()}
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/12 text-white/85 transition-[scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.94] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22"
                  >
                    <IconX aria-hidden size={13} stroke={2.4} />
                  </button>
                </div>
              )}

              <div className="pointer-events-auto rounded-2xl border border-white/12 bg-black/55 p-3 backdrop-blur-xl [corner-shape:squircle]">
                {rules.method === "rating" ? (
                  <ScoreControl
                    entry={current}
                    scale={rules.scale}
                    value={vote?.value ?? null}
                    favoriteAllowed={rules.favorite}
                    isFavorite={vote?.favorite === true}
                    saved={saved}
                    disabled={locked}
                    dark
                    compact
                    onChange={(next) =>
                      next === null ? onUnvote(current.submission_id) : onVote(current.submission_id, { value: next })
                    }
                    onToggleFavorite={(favorite) => onVote(current.submission_id, { favorite })}
                    onToggleSaved={() => onToggleSaved(current.submission_id)}
                  />
                ) : (
                  <PickControl
                    entry={current}
                    rules={rules}
                    vote={vote}
                    votedCount={votes.length}
                    saved={saved}
                    disabled={locked}
                    dark
                    onPick={() => onVote(current.submission_id, {})}
                    onUnpick={() => onUnvote(current.submission_id)}
                    onToggleFavorite={(favorite) => onVote(current.submission_id, { favorite })}
                    onToggleSaved={() => onToggleSaved(current.submission_id)}
                    onRequestSingleSubmit={single ? onRequestSubmit : undefined}
                  />
                )}
              </div>

              {!single && (
                <div className="pointer-events-auto flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-black/45 px-3 py-1.5 font-mono text-xs text-white/80 tabular-nums backdrop-blur-md">
                      {padEntry(progress.voted)}/{padEntry(progress.target)}
                    </span>
                    {showNotes && (!locked || Boolean(vote?.note)) && (
                      <button
                        type="button"
                        onClick={() => setNoteOpen(true)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/45 px-3 text-xs font-medium text-white backdrop-blur-md transition-colors duration-150 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65"
                      >
                        <IconMessage aria-hidden size={14} />
                        {m.vote_note_label()}
                        {vote?.note && <span aria-hidden className="size-1.5 rounded-full bg-golden-hour" />}
                      </button>
                    )}
                  </div>

                  {!locked && (
                    <Button
                      data-variant="solid"
                      disabled={votes.length === 0}
                      onClick={onRequestSubmit}
                      className="h-9 px-4 text-xs"
                    >
                      {m.vote_submit()}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Slide-up dense Grid Overlay (interruptible GPU transition once mounted) */}
      {gridMounted && (
        <DeckGridOverlay
          open={gridOpen}
          detail={detail}
          entries={entries}
          allEntries={allEntries}
          activeIndex={activeIndex}
          votesById={votesById}
          savedIds={savedIds}
          topics={topics}
          filter={filter}
          topicPosition={topicPosition}
          onFilterChange={onFilterChange}
          onTopicChange={onTopicChange}
          onResetFilters={onResetFilters}
          onSelect={(index) => {
            onIndexChange(index);
            setGridOpen(false);
          }}
          onClose={() => setGridOpen(false)}
        />
      )}

      {/* Info & Session bottom sheet */}
      <Sheet open={infoOpen} onOpenChange={setInfoOpen} title={ballot.round_name} description={ballot.competition_name}>
        <div className="flex flex-col gap-5">
          {!single && (
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium">
                  {m.vote_reviewed_of({ voted: progress.voted, total: progress.target })}
                </span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {Math.round(progress.ratio * 100)}%
                </span>
              </div>
              <ol aria-hidden className={`flex ${voteSegments.count > 16 ? "gap-0.5" : "gap-1"}`}>
                {Array.from({ length: voteSegments.count }, (_, index) => (
                  <li
                    key={index}
                    className={`h-1 flex-1 rounded-full transition-colors duration-200 ease-(--ease-snappy) ${
                      index < voteSegments.filled
                        ? progress.complete
                          ? "bg-leaf"
                          : "bg-foreground"
                        : "bg-foreground/12"
                    }`}
                  />
                ))}
              </ol>
            </div>
          )}

          <dl className="divide-y divide-dashed divide-foreground/12 rounded-2xl bg-muted/55 px-4 [corner-shape:squircle]">
            <div className="flex items-baseline justify-between gap-4 py-3 text-sm">
              <dt className="shrink-0 text-muted-foreground">{m.vote_info_rules()}</dt>
              <dd className="min-w-0 text-end font-medium text-pretty">{rulesLabel}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3 text-sm">
              <dt className="shrink-0 text-muted-foreground">{m.vote_info_photos()}</dt>
              <dd className="font-mono font-medium tabular-nums">{allEntries.length}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3 text-sm">
              <dt className="shrink-0 text-muted-foreground">{m.vote_info_anonymity()}</dt>
              <dd className="inline-flex items-center gap-1.5 font-medium">
                <IconEyeOff aria-hidden size={14} className="text-muted-foreground" />
                {m.vote_blind_note()}
              </dd>
            </div>
            {deadlineText && (
              <div className="flex items-baseline justify-between gap-4 py-3 text-sm">
                <dt className="shrink-0 text-muted-foreground">{m.vote_info_closes()}</dt>
                <dd className="font-medium tabular-nums">{deadlineText}</dd>
              </div>
            )}
            {!locked && savedIds.size > 0 && (
              <div className="flex items-baseline justify-between gap-4 py-3 text-sm">
                <dt className="shrink-0 text-muted-foreground">{m.vote_filter_saved()}</dt>
                <dd className="font-mono font-medium tabular-nums">{savedIds.size}</dd>
              </div>
            )}
          </dl>

          {!locked && (single || savedIds.size > 0) && (
            <p className="px-1 text-xs leading-relaxed text-pretty text-muted-foreground">{m.vote_saved_only_hint()}</p>
          )}

          <div className="flex items-center justify-between gap-4 px-1">
            <span className="text-sm font-medium text-muted-foreground">{m.live_language()}</span>
            <LanguageSelect />
          </div>

          {!locked && !single && votes.length > 0 && (
            <Button
              data-variant="solid"
              className="h-12 w-full text-base"
              onClick={() => {
                setInfoOpen(false);
                onRequestSubmit();
              }}
            >
              {m.vote_submit()}
            </Button>
          )}
        </div>
      </Sheet>

      {/* Notes bottom sheet */}
      {current && showNotes && (
        <Sheet
          open={noteOpen}
          onOpenChange={setNoteOpen}
          title={`${m.vote_note_label()} · #${padEntry(current.number)}`}
          description={`${current.topic_position}. ${current.topic_name}`}
        >
          <NoteField
            submissionId={current.submission_id}
            rules={rules}
            vote={vote}
            locked={locked}
            onSaveNote={(note) => onVote(current.submission_id, { note })}
          />
        </Sheet>
      )}
    </div>
  );
}

function DeckGridOverlay({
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
  onFilterChange,
  onTopicChange,
  onResetFilters,
  onSelect,
  onClose,
}: {
  open: boolean;
  detail: BallotDetail;
  entries: ReadonlyArray<BallotEntry>;
  allEntries: ReadonlyArray<BallotEntry>;
  activeIndex: number;
  votesById: ReadonlyMap<string, BallotVote>;
  savedIds: ReadonlySet<string>;
  topics: ReadonlyArray<BallotTopic>;
  filter: BallotFilter;
  topicPosition: number | null;
  onFilterChange: (next: BallotFilter) => void;
  onTopicChange: (next: number | null) => void;
  onResetFilters: () => void;
  onSelect: (index: number) => void;
  onClose: () => void;
}) {
  const { rules } = detail.ballot;
  const single = isSinglePick(rules);
  const activeKey = filterKey(filter);
  const unvotedCount = allEntries.filter((entry) => !votesById.has(entry.submission_id)).length;
  const votedCount = allEntries.filter((entry) => votesById.has(entry.submission_id)).length;
  const favoriteCount = allEntries.filter((entry) => votesById.get(entry.submission_id)?.favorite).length;

  const scrollRef = useRef<HTMLDivElement>(null);

  const grid = useVirtualGrid({
    scrollRef,
    itemCount: entries.length,
    breakpoints: DECK_GRID_BREAKPOINTS,
    gap: DECK_GRID_GAP,
    estimateRowHeight: (columnWidth) => columnWidth,
    fallbackWidth: 358,
    overscan: 3,
  });

  const { scrollToItem } = grid;

  useEffect(() => {
    if (open) {
      scrollToItem(activeIndex);
    }
  }, [open, activeIndex, scrollToItem]);

  const pills: Array<{ filter: BallotFilter; label: string; count: number }> = [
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
        const count = allEntries.filter((entry) => votesById.get(entry.submission_id)?.value === score).length;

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

  return (
    <div
      aria-hidden={!open}
      inert={!open}
      className={`absolute inset-0 z-30 flex flex-col bg-zinc-950/95 text-white backdrop-blur-xl transition-[opacity,transform] duration-220 ease-(--ease-snappy) motion-reduce:transition-opacity motion-reduce:duration-150 ${
        open
          ? "pointer-events-auto translate-y-0 opacity-100 starting:opacity-0 motion-safe:starting:translate-y-4"
          : "pointer-events-none opacity-0 motion-safe:translate-y-4"
      }`}
    >
      <div className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)] pb-2">
        <h2 className="text-base font-semibold">
          {m.vote_view_grid()}
          <span className="ms-2 font-mono text-xs font-normal text-white/55 tabular-nums">
            {entries.length}/{allEntries.length}
          </span>
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={m.live_close()}
          className="flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition-[scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/20"
        >
          <IconX aria-hidden size={18} />
        </button>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto px-4 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {pills.map((pill) => {
          const key = filterKey(pill.filter);
          const active = activeKey === key;

          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(active && pill.filter.kind !== "all" ? { kind: "all" } : pill.filter)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
                active
                  ? "bg-white text-zinc-950"
                  : "bg-white/10 text-white/75 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/20"
              }`}
            >
              <span>{pill.label}</span>
              <span className="font-mono text-[0.6875rem] opacity-65 tabular-nums">{pill.count}</span>
            </button>
          );
        })}
      </div>

      {topics.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto px-4 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            aria-pressed={topicPosition === null}
            onClick={() => onTopicChange(null)}
            className={`inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
              topicPosition === null
                ? "bg-white/20 text-white"
                : "text-white/55 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
            }`}
          >
            {m.vote_filter_all_topics()}
          </button>
          {topics.map((topic) => {
            const active = topicPosition === topic.position;

            return (
              <button
                key={topic.position}
                type="button"
                aria-pressed={active}
                onClick={() => onTopicChange(active ? null : topic.position)}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
                  active
                    ? "bg-white/20 text-white"
                    : "text-white/55 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                }`}
              >
                <span className="font-mono text-[0.6875rem] opacity-55">{padEntry(topic.position)}</span>
                {topic.name}
              </button>
            );
          })}
        </div>
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 pt-0.5 pb-[max(env(safe-area-inset-bottom),16px)]">
        {entries.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-white/65">{m.vote_filter_empty()}</p>
            <button
              type="button"
              onClick={onResetFilters}
              className="rounded-full bg-white/12 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22"
            >
              {m.vote_filter_show_all()}
            </button>
          </div>
        ) : (
          <div className="relative w-full" style={{ height: grid.totalHeight }}>
            {grid.rows.map((row) => (
              <div
                key={row.rowIndex}
                className="absolute inset-x-0 grid"
                style={{
                  height: grid.rowHeight,
                  gap: DECK_GRID_GAP,
                  gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
                  transform: `translateY(${row.top}px)`,
                }}
              >
                {entries.slice(row.startIndex, row.endIndex).map((entry, offset) => {
                  const index = row.startIndex + offset;
                  const vote = votesById.get(entry.submission_id);
                  const isActive = index === activeIndex;
                  const isSaved = savedIds.has(entry.submission_id);

                  return (
                    <button
                      key={entry.submission_id}
                      type="button"
                      onClick={() => onSelect(index)}
                      className={`relative h-full w-full overflow-hidden rounded-lg bg-white/8 transition-transform duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-none ${
                        isActive
                          ? "ring-2 ring-white"
                          : vote?.favorite
                            ? "ring-2 ring-golden-hour"
                            : vote
                              ? "ring-1 ring-white/55"
                              : ""
                      }`}
                    >
                      <img
                        src={entryPhotoUrl(entry.submission_id, "thumb")}
                        alt={`${m.vote_entry({ n: entry.number })} · ${entry.topic_name}`}
                        loading="lazy"
                        decoding="async"
                        className="size-full object-cover"
                      />
                      <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[0.625rem] leading-none text-white tabular-nums backdrop-blur-xs">
                        #{padEntry(entry.number)}
                      </span>

                      {rules.method === "rating" && vote && (
                        <span
                          className={`absolute top-1 right-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold tabular-nums backdrop-blur-xs ${
                            vote.favorite ? "bg-golden-hour text-black" : "bg-black/70 text-golden-hour"
                          }`}
                        >
                          {vote.favorite ? (
                            <IconCrownFilled aria-hidden size={9} />
                          ) : (
                            <IconStarFilled aria-hidden size={9} />
                          )}
                          {vote.value}
                        </span>
                      )}

                      {rules.method === "pick" && vote?.favorite && (
                        <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-golden-hour text-black">
                          <IconStarFilled aria-hidden size={11} />
                        </span>
                      )}

                      {rules.method === "pick" && vote && !vote.favorite && (
                        <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-white text-black">
                          <IconCheck aria-hidden size={11} stroke={3} />
                        </span>
                      )}

                      {isSaved && (
                        <span
                          className={`absolute top-1 flex size-5 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-xs ${
                            vote ? "left-1" : "right-1"
                          }`}
                        >
                          <IconBookmarkFilled aria-hidden size={11} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
