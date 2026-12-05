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
} from "@tabler/icons-react";
import { Button } from "@ui-sdk/react/button";
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { Toggle } from "@ui-sdk/react/toggle";
import { useEffect, useRef, useState } from "react";
import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { BlikkaMark } from "@/components/Wordmark.tsx";
import { m } from "@/paraglide/messages.js";
import { NoteField, entryLabelText, entryMetaText } from "./BallotControls.tsx";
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
import { type GridBreakpoint, useVirtualGrid } from "./virtualGrid.ts";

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

export function BallotStudio({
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
  onSelectEntry,
  onToggleInspecting,
  onJumpToEntry,
  onIndexChange,
  onFilterChange,
  onTopicChange,
  onResetFilters,
  onOpenFullscreen,
  onVote,
  onUnvote,
  onToggleSaved,
  onRequestSubmit,
  onBackToSummary,
}: {
  detail: BallotDetail;
  entries: ReadonlyArray<BallotEntry>;
  allEntries: ReadonlyArray<BallotEntry>;
  activeIndex: number;
  inspecting: boolean;
  votesById: ReadonlyMap<string, BallotVote>;
  savedIds: ReadonlySet<string>;
  topics: ReadonlyArray<BallotTopic>;
  filter: BallotFilter;
  topicPosition: number | null;
  locked: boolean;
  errorMessage: string | null;
  stateBanner: { tone: "leaf" | "muted"; title: string; body: string } | null;
  rulesLabel: string;
  deadlineText: string | null;
  showNotes: boolean;
  submitting: boolean;
  onSelectEntry: (index: number) => void;
  onToggleInspecting: (inspecting: boolean) => void;
  onJumpToEntry: (entryId: string) => void;
  onIndexChange: (next: number) => void;
  onFilterChange: (next: BallotFilter) => void;
  onTopicChange: (next: number | null) => void;
  onResetFilters: () => void;
  onOpenFullscreen: () => void;
  onVote: (entryId: string, body: { value?: number; favorite?: boolean; note?: string | null }) => void;
  onUnvote: (entryId: string) => void;
  onToggleSaved: (entryId: string) => void;
  onRequestSubmit: () => void;
  onBackToSummary?: () => void;
}) {
  const { ballot, votes } = detail;
  const { rules } = ballot;
  const isSeries = ballot.target === "series";
  const single = isSinglePick(rules);
  const progress = ballotProgress(detail);
  const current = entries[activeIndex] ?? null;
  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex < entries.length - 1;
  const hasActiveFilter = filter.kind !== "all" || topicPosition !== null;

  const [picksOpen, setPicksOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [topicOpen, setTopicOpen] = useState(false);

  const filmstripRef = useRef<HTMLDivElement>(null);
  const gridScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!inspecting) {
      return;
    }

    for (const offset of [1, -1, 2]) {
      const entry = entries[activeIndex + offset];

      if (entry) {
        prefetchEntry(entry, isSeries);
      }
    }
  }, [inspecting, activeIndex, entries, isSeries]);

  useEffect(() => {
    if (!inspecting) {
      return;
    }

    const activeEl = filmstripRef.current?.querySelector<HTMLElement>("[data-active-thumb='true']");

    activeEl?.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" });
  }, [activeIndex, inspecting, entries.length]);

  useShortcut("n", () => setNoteOpen((open) => !open), {
    when: () => inspecting && showNotes && current !== null,
    description: m.vote_note_label(),
  });

  useShortcut("g", () => onToggleInspecting(!inspecting), {
    when: () => !picksOpen && !noteOpen && !shortcutsOpen && !topicOpen,
    description: m.vote_shortcut_grid(),
  });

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
  const activeTopic = topicPosition !== null ? (topics.find((item) => item.position === topicPosition) ?? null) : null;

  // Windowed filmstrip slice keeps 300+ entry rounds instantaneous without rendering hundreds of hidden thumbs.
  const stripStart = Math.max(
    0,
    Math.min(activeIndex - FILMSTRIP_HALF_WINDOW, entries.length - FILMSTRIP_HALF_WINDOW * 2),
  );

  const stripEnd = Math.min(entries.length, stripStart + FILMSTRIP_HALF_WINDOW * 2 + 1);
  const stripEntries = entries.slice(stripStart, stripEnd);

  const grid = useVirtualGrid({
    scrollRef: gridScrollRef,
    itemCount: entries.length,
    breakpoints: DARK_GRID_BREAKPOINTS,
    gap: DARK_GRID_GAP,
    estimateRowHeight: (colWidth) => colWidth * 0.75,
    fallbackWidth: 1360,
    overscan: 3,
  });

  const viewMode = inspecting ? "focus" : "grid";

  return (
    <div className="fixed inset-0 z-10 flex h-dvh w-full flex-col overflow-hidden bg-[#111110] text-[#f3f0e8]">
      {/* Single 48px Darkroom Studio Bar */}
      <header className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#161614] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <BlikkaMark className="h-4 shrink-0 text-white" />

          <span aria-hidden className="h-4 w-px shrink-0 bg-white/12" />

          <div className="flex min-w-0 items-baseline gap-2">
            <h1 className="truncate text-sm font-semibold tracking-tight text-white">{ballot.round_name}</h1>
            <span className="hidden truncate text-xs text-white/45 xl:inline">{ballot.competition_name}</span>
          </div>

          <span
            title={m.vote_blind_note()}
            className="hidden shrink-0 items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[0.6875rem] text-white/55 2xl:inline-flex"
          >
            <IconEyeOff aria-hidden size={11} />
            {m.vote_blind_note()}
          </span>

          {deadlineText && (
            <span
              title={m.vote_status_open_until({ at: deadlineText })}
              className="hidden shrink-0 items-center gap-1 text-[0.6875rem] text-white/45 tabular-nums 2xl:inline-flex"
            >
              <IconClock aria-hidden size={12} />
              {deadlineText}
            </span>
          )}
        </div>

        {/* Center: Focus / Grid switcher + Filters */}
        <div className="flex min-w-0 items-center gap-2">
          <SegmentedControl
            aria-label={m.vote_view_mode()}
            value={viewMode}
            onValueChange={(next) => {
              if (next === "focus" || next === "grid") {
                onToggleInspecting(next === "focus");
              }
            }}
            className="inline-flex h-7.5 shrink-0 items-center rounded-full border border-white/10 bg-white/[0.04] p-0.5"
          >
            <SegmentedControlIndicator className="rounded-full bg-white shadow-xs" />
            <SegmentedControlItem
              value="focus"
              className="inline-flex h-full items-center gap-1 rounded-full px-2.5 text-xs font-medium text-white/65 data-[checked]:text-black"
            >
              <IconPhoto aria-hidden size={13} />
              {isSeries ? m.vote_view_sheet() : m.vote_view_focus()}
            </SegmentedControlItem>
            <SegmentedControlItem
              value="grid"
              className="inline-flex h-full items-center gap-1 rounded-full px-2.5 text-xs font-medium text-white/65 data-[checked]:text-black"
            >
              <IconLayoutGrid aria-hidden size={13} />
              {m.vote_view_grid()}
            </SegmentedControlItem>
          </SegmentedControl>

          <span aria-hidden className="hidden h-4 w-px shrink-0 bg-white/10 lg:block" />

          <div className="hidden min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex">
            {filterPills.map((pill) => {
              const key = filterKey(pill.filter);
              const active = activeKey === key;

              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onFilterChange(active && pill.filter.kind !== "all" ? { kind: "all" } : pill.filter)}
                  className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-[background-color,color,scale] duration-140 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,color] ${
                    active
                      ? "bg-white/16 text-white"
                      : "text-white/55 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.06] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white/90"
                  }`}
                >
                  <span>{pill.label}</span>
                  <span className="font-mono text-[0.6875rem] opacity-65 tabular-nums">{pill.count}</span>
                </button>
              );
            })}

            {topics.length > 1 && (
              <Popover open={topicOpen} onOpenChange={setTopicOpen}>
                <PopoverTrigger
                  data-variant="ghost"
                  className={`h-7! shrink-0 gap-1 rounded-full border! px-2.5! text-xs! font-medium! ${
                    activeTopic
                      ? "border-white/25! bg-white/16! text-white!"
                      : "border-white/12! bg-white/[0.04]! text-white/75! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!"
                  }`}
                >
                  <span className="max-w-32 truncate">
                    {activeTopic ? `${activeTopic.position}. ${activeTopic.name}` : m.vote_filter_all_topics()}
                  </span>
                  <IconChevronDown aria-hidden size={13} className="shrink-0 opacity-65" />
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  sideOffset={8}
                  className={`flex w-56 max-w-[calc(100vw-2rem)] flex-col gap-0.5 p-1.5 ${darkPopoverSurface}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onTopicChange(null);
                      setTopicOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-start text-xs font-medium transition-colors ${
                      topicPosition === null
                        ? "bg-white/14 text-white"
                        : "text-white/70 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.07] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                    }`}
                  >
                    <span>{m.vote_filter_all_topics()}</span>
                    {topicPosition === null && <IconCheck aria-hidden size={13} />}
                  </button>
                  {topics.map((topic) => {
                    const selected = topicPosition === topic.position;

                    return (
                      <button
                        key={topic.position}
                        type="button"
                        onClick={() => {
                          onTopicChange(selected ? null : topic.position);
                          setTopicOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-start text-xs font-medium transition-colors ${
                          selected
                            ? "bg-white/14 text-white"
                            : "text-white/70 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.07] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                        }`}
                      >
                        <span className="truncate">
                          <span className="me-1.5 font-mono text-[0.6875rem] opacity-55">
                            {padEntry(topic.position)}
                          </span>
                          {topic.name}
                        </span>
                        {selected && <IconCheck aria-hidden size={13} className="shrink-0" />}
                      </button>
                    );
                  })}
                </PopoverContent>
              </Popover>
            )}
          </div>
        </div>

        {/* Right: Segmented progress + Shortlist popover + Submit + Language */}
        <div className="flex shrink-0 items-center gap-2.5">
          {!single && (
            <>
              <Popover open={picksOpen} onOpenChange={setPicksOpen}>
                <PopoverTrigger
                  data-variant="ghost"
                  aria-label={rules.method === "rating" ? m.vote_filter_rated() : m.vote_picks_label()}
                  className="h-8! gap-2.5 rounded-full border! border-white/12! bg-white/[0.04]! px-3! text-white! [@media(hover:hover)_and_(pointer:fine)]:hover:border-white/22! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.08]!"
                >
                  <SegmentedProgressPips
                    completed={progress.voted}
                    total={progress.target}
                    complete={progress.complete}
                    className="hidden w-16 sm:flex"
                  />
                  <span className="font-mono text-xs font-medium text-white tabular-nums">
                    {padEntry(progress.voted)}
                    <span className="text-white/40">/{padEntry(progress.target)}</span>
                  </span>
                  {progress.favoriteEntry && (
                    <span className="inline-flex items-center gap-0.5 font-mono text-[0.6875rem] text-golden-hour tabular-nums">
                      {rules.method === "rating" ? (
                        <IconCrownFilled aria-hidden size={11} />
                      ) : (
                        <IconStarFilled aria-hidden size={11} />
                      )}
                      #{padEntry(progress.favoriteEntry.number)}
                    </span>
                  )}
                </PopoverTrigger>

                <PopoverContent
                  align="end"
                  sideOffset={8}
                  className={`flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-3.5 ${darkPopoverSurface}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <PopoverTitle className="text-xs font-semibold text-white">
                        {rules.method === "rating"
                          ? m.vote_progress_rated({ voted: progress.voted, total: progress.target })
                          : m.vote_progress_picked({ voted: progress.voted, max: rules.max_votes })}
                      </PopoverTitle>
                      <p className="mt-0.5 text-[0.6875rem] text-white/50">{rulesLabel}</p>
                    </div>
                    <PopoverClose
                      data-variant="ghost"
                      aria-label={m.live_close()}
                      className="size-6! shrink-0 text-white/55! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!"
                    >
                      <IconX aria-hidden size={14} />
                    </PopoverClose>
                  </div>

                  {votedEntries.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-5 text-center text-xs text-white/50">
                      {m.vote_not_picked()}
                    </p>
                  ) : (
                    <div className="grid max-h-72 grid-cols-3 gap-1.5 overflow-y-auto pe-0.5">
                      {votedEntries.map((entry) => {
                        const entryVote = votesById.get(entry.id);

                        return (
                          <div
                            key={entry.id}
                            className={`group relative aspect-[4/3] overflow-hidden rounded-lg bg-white/5 ring-1 transition-shadow duration-140 ${
                              entryVote?.favorite
                                ? "ring-golden-hour"
                                : "ring-white/12 [@media(hover:hover)_and_(pointer:fine)]:hover:ring-white/40"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToEntry(entry.id);
                                setPicksOpen(false);
                              }}
                              className="block size-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white"
                            >
                              <img
                                src={entryImageUrl(entry, isSeries, "thumb")}
                                alt={entryLabelText(entry, isSeries)}
                                loading="lazy"
                                decoding="async"
                                className="size-full object-cover"
                              />
                            </button>
                            <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/70 px-1 py-px font-mono text-[0.625rem] text-white tabular-nums">
                              #{padEntry(entry.number)}
                            </span>
                            {rules.method === "pick" && entryVote?.favorite && (
                              <span className="pointer-events-none absolute top-1 left-1 flex size-4 items-center justify-center rounded-full bg-golden-hour text-black">
                                <IconStarFilled aria-hidden size={9} />
                              </span>
                            )}
                            {rules.method === "rating" && entryVote && (
                              <span
                                className={`pointer-events-none absolute top-1 left-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-px font-mono text-[0.5625rem] font-semibold ${
                                  entryVote.favorite ? "bg-golden-hour text-black" : "bg-black/75 text-white"
                                }`}
                              >
                                {entryVote.favorite && <IconCrownFilled aria-hidden size={8} />}
                                {entryVote.value}★
                              </span>
                            )}
                            {!locked && (
                              <button
                                type="button"
                                aria-label={m.vote_clear_rating()}
                                onClick={() => onUnvote(entry.id)}
                                className="absolute top-1 right-1 flex size-4.5 items-center justify-center rounded-full bg-black/75 text-white/80 opacity-0 transition-opacity duration-120 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                              >
                                <IconX aria-hidden size={10} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </PopoverContent>
              </Popover>

              {!locked && (
                <Button
                  data-variant="solid"
                  disabled={submitting || votes.length === 0}
                  onClick={onRequestSubmit}
                  className="h-8! px-3.5! text-xs!"
                >
                  <IconCheck aria-hidden size={14} stroke={2.5} />
                  {m.vote_submit()}
                </Button>
              )}
            </>
          )}

          <div className="hidden sm:block">
            <LanguageSelect tone="dark" />
          </div>
        </div>
      </header>

      {/* State & Error Strips */}
      {stateBanner && (
        <div className="flex shrink-0 items-center gap-3 border-b border-white/[0.08] bg-[#1a1a18] px-4 py-2 text-xs">
          <span
            aria-hidden
            className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
              stateBanner.tone === "leaf" ? "bg-leaf/20 text-leaf" : "bg-white/10 text-white/70"
            }`}
          >
            {stateBanner.tone === "leaf" ? (
              <IconCheck aria-hidden size={13} stroke={2.6} />
            ) : (
              <IconClock aria-hidden size={13} />
            )}
          </span>
          <span className="font-medium text-white">{stateBanner.title}</span>
          <span className="text-white/60">{stateBanner.body}</span>
          {onBackToSummary && (
            <button
              type="button"
              onClick={onBackToSummary}
              className="ms-auto rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14"
            >
              {m.vote_back_to_summary()}
            </button>
          )}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-center border-b border-safelight/35 bg-safelight/18 px-4 py-2 text-xs font-medium text-white"
        >
          {errorMessage}
        </div>
      )}

      {inspecting ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Edge-to-Edge Darkroom Photo Stage */}
          <div className="group relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-12 py-4">
            {hasActiveFilter && (
              <div className="absolute top-3.5 left-4 z-10 flex items-center gap-2 rounded-full border border-white/12 bg-black/60 py-1 ps-3 pe-1.5 text-xs text-white/85 backdrop-blur-md">
                <span className="font-mono tabular-nums">
                  {m.vote_showing_count({ shown: entries.length, total: allEntries.length })}
                </span>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="inline-flex h-5 items-center gap-1 rounded-full bg-white/12 px-2 text-[0.6875rem] font-medium text-white transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22"
                >
                  {m.vote_filter_clear()}
                </button>
              </div>
            )}

            {!current ? (
              <div className="flex flex-col items-center gap-3 text-center">
                <IconFilterOff aria-hidden size={24} stroke={1.5} className="text-white/40" />
                <p className="text-sm text-white/60">{m.vote_filter_empty()}</p>
                <Button onClick={onResetFilters}>{m.vote_filter_show_all()}</Button>
              </div>
            ) : (
              <>
                <img
                  key={current.id}
                  src={entryImageUrl(current, isSeries, "full")}
                  alt={entryLabelText(current, isSeries)}
                  decoding="async"
                  fetchPriority="high"
                  onClick={onOpenFullscreen}
                  className="max-h-full max-w-full cursor-zoom-in rounded-md object-contain shadow-[0_24px_64px_-24px_rgb(0_0_0/0.85)] select-none"
                />

                {(currentVote || currentSaved) && (
                  <div className="pointer-events-none absolute top-4 right-5 flex items-center gap-1.5">
                    {currentSaved && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shadow-md ${
                          currentVote
                            ? "bg-black/75 text-white ring-1 ring-white/15 backdrop-blur-md"
                            : "bg-white text-black"
                        }`}
                      >
                        <IconBookmarkFilled aria-hidden size={12} />
                        {m.vote_saved_maybe()}
                      </span>
                    )}
                    {currentVote && rules.method === "pick" && currentFav && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-golden-hour px-2.5 py-1 text-xs font-semibold text-black shadow-md">
                        <IconStarFilled aria-hidden size={12} />
                        {m.vote_favorite()}
                      </span>
                    )}
                    {currentVote && rules.method === "pick" && !currentFav && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-black shadow-md">
                        <IconCheck aria-hidden size={12} stroke={2.6} />
                        {m.vote_picked()}
                      </span>
                    )}
                    {currentVote && rules.method === "rating" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 font-mono text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur-md">
                        <IconStarFilled aria-hidden size={12} className="text-golden-hour" />
                        {currentVote.value}/{rules.scale}
                      </span>
                    )}
                    {currentVote && rules.method === "rating" && currentFav && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-golden-hour px-2.5 py-1 text-xs font-semibold text-black shadow-md">
                        <IconCrownFilled aria-hidden size={12} />
                        {m.vote_favorite()}
                      </span>
                    )}
                  </div>
                )}

                {hasPrev && (
                  <button
                    type="button"
                    aria-label={isSeries ? m.vote_prev_series() : m.vote_prev_photo()}
                    onClick={() => onIndexChange(activeIndex - 1)}
                    className="absolute top-1/2 left-4 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white opacity-0 backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.95] motion-reduce:transition-[opacity,background-color] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/20"
                  >
                    <IconChevronLeft aria-hidden size={20} />
                  </button>
                )}

                {hasNext && (
                  <button
                    type="button"
                    aria-label={isSeries ? m.vote_next_series() : m.vote_next_photo()}
                    onClick={() => onIndexChange(activeIndex + 1)}
                    className="absolute top-1/2 right-4 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white opacity-0 backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.95] motion-reduce:transition-[opacity,background-color] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/20"
                  >
                    <IconChevronRight aria-hidden size={20} />
                  </button>
                )}
              </>
            )}
          </div>

          {/* Slim Docked Studio Action Bar */}
          {current && (
            <div className="relative z-10 flex h-14 shrink-0 items-center justify-between gap-4 border-t border-white/[0.08] bg-[#161614] px-5">
              {/* Left: Photo metadata & stepper */}
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="font-mono text-sm font-semibold text-white tabular-nums">
                  #{padEntry(current.number)}
                </span>
                <span className="truncate text-xs text-white/55">{entryMetaText(current, isSeries)}</span>
                <span aria-hidden className="h-3.5 w-px shrink-0 bg-white/12" />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={isSeries ? m.vote_prev_series() : m.vote_prev_photo()}
                    disabled={!hasPrev}
                    onClick={() => onIndexChange(activeIndex - 1)}
                    className="flex size-7 items-center justify-center rounded-full text-white/65 transition-[scale,background-color,color] duration-130 motion-safe:active:scale-[0.94] disabled:opacity-30 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                  >
                    <IconChevronLeft aria-hidden size={15} />
                  </button>
                  <span className="min-w-12 text-center font-mono text-xs text-white/50 tabular-nums">
                    {padEntry(activeIndex + 1)}/{padEntry(entries.length)}
                  </span>
                  <button
                    type="button"
                    aria-label={isSeries ? m.vote_next_series() : m.vote_next_photo()}
                    disabled={!hasNext}
                    onClick={() => onIndexChange(activeIndex + 1)}
                    className="flex size-7 items-center justify-center rounded-full text-white/65 transition-[scale,background-color,color] duration-130 motion-safe:active:scale-[0.94] disabled:opacity-30 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                  >
                    <IconChevronRight aria-hidden size={15} />
                  </button>
                </div>
              </div>

              {/* Center: Primary decision controls + Note popover */}
              <div className="flex items-center gap-2">
                {rules.method === "rating" ? (
                  <>
                    <DarkroomRatingBar
                      scale={rules.scale}
                      value={currentVote?.value ?? null}
                      disabled={locked}
                      onChange={(next) => (next === null ? onUnvote(current.id) : onVote(current.id, { value: next }))}
                    />
                    {rules.favorite && (
                      <Toggle
                        pressed={currentFav}
                        disabled={locked || !currentPicked}
                        onPressedChange={(next) => onVote(current.id, { favorite: next })}
                        className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-medium transition-[scale,background-color,border-color,color] delay-0 duration-130 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] disabled:opacity-40 ${
                          currentFav
                            ? "border-golden-hour bg-golden-hour text-black"
                            : "border-white/16 bg-white/[0.07] text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14"
                        }`}
                      >
                        {currentFav ? <IconCrownFilled aria-hidden size={14} /> : <IconCrown aria-hidden size={14} />}
                        <span>{currentFav ? m.vote_favorite_marked() : m.vote_mark_favorite()}</span>
                        <KeyCap dark={!currentFav}>W</KeyCap>
                      </Toggle>
                    )}
                  </>
                ) : single ? (
                  <>
                    <Toggle
                      pressed={currentSaved}
                      disabled={locked}
                      aria-label={m.vote_save_for({ entry: m.vote_entry({ n: current.number }) })}
                      onPressedChange={() => onToggleSaved(current.id)}
                      className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-medium transition-[scale,background-color,border-color,color] delay-0 duration-130 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] disabled:opacity-40 ${
                        currentSaved
                          ? "border-white bg-white text-black"
                          : "border-white/16 bg-white/[0.07] text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14"
                      }`}
                    >
                      {currentSaved ? (
                        <IconBookmarkFilled aria-hidden size={14} />
                      ) : (
                        <IconBookmark aria-hidden size={14} />
                      )}
                      <span>{currentSaved ? m.vote_saved_maybe() : m.vote_save_maybe()}</span>
                      <KeyCap dark={!currentSaved}>B</KeyCap>
                    </Toggle>

                    {!locked && (
                      <Button
                        data-variant="solid"
                        disabled={submitting}
                        onClick={onRequestSubmit}
                        className="h-9! px-4! text-xs!"
                      >
                        {isSeries ? m.vote_choose_series() : m.vote_choose_photo()}
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <Toggle
                      pressed={currentPicked}
                      disabled={locked || pickFull}
                      onPressedChange={(next) => (next ? onVote(current.id, {}) : onUnvote(current.id))}
                      className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-medium transition-[scale,background-color,border-color,color] delay-0 duration-130 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] disabled:opacity-40 ${
                        currentPicked
                          ? "border-white bg-white text-black"
                          : "border-white/16 bg-white/[0.07] text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14"
                      }`}
                    >
                      {currentPicked && <IconCheck aria-hidden size={14} stroke={2.6} />}
                      <span>{currentPicked ? m.vote_picked() : m.vote_pick()}</span>
                      <KeyCap dark={!currentPicked}>S</KeyCap>
                    </Toggle>

                    {rules.favorite && (
                      <Toggle
                        pressed={currentFav}
                        disabled={locked || (!currentPicked && pickFull)}
                        onPressedChange={(next) => onVote(current.id, { favorite: next })}
                        className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-medium transition-[scale,background-color,border-color,color] delay-0 duration-130 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] disabled:opacity-40 ${
                          currentFav
                            ? "border-golden-hour bg-golden-hour text-black"
                            : "border-white/16 bg-white/[0.07] text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14"
                        }`}
                      >
                        {currentFav ? <IconStarFilled aria-hidden size={14} /> : <IconStar aria-hidden size={14} />}
                        <span>{currentFav ? m.vote_favorite_marked() : m.vote_mark_favorite()}</span>
                        <KeyCap dark={!currentFav}>W</KeyCap>
                      </Toggle>
                    )}

                    {pickFull && !locked && (
                      <span className="hidden text-xs text-white/55 xl:inline">
                        {m.vote_limit_full_hint({ max: rules.max_votes })}
                      </span>
                    )}
                  </>
                )}

                {!single && !locked && (
                  <Toggle
                    pressed={currentSaved}
                    aria-label={m.vote_save_for({ entry: m.vote_entry({ n: current.number }) })}
                    title={`${currentSaved ? m.vote_saved_maybe() : m.vote_save_maybe()} (B)`}
                    onPressedChange={() => onToggleSaved(current.id)}
                    className={`inline-flex size-9! shrink-0 items-center justify-center rounded-full border p-0! transition-[scale,background-color,border-color,color] delay-0 duration-130 ease-(--ease-snappy) motion-safe:active:scale-[0.95] motion-reduce:transition-[background-color,border-color,color] ${
                      currentSaved
                        ? "border-white bg-white text-black"
                        : "border-white/14 bg-white/[0.05] text-white/75 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/12 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                    }`}
                  >
                    {currentSaved ? (
                      <IconBookmarkFilled aria-hidden size={14} />
                    ) : (
                      <IconBookmark aria-hidden size={14} />
                    )}
                  </Toggle>
                )}

                {showNotes && (
                  <Popover open={noteOpen} onOpenChange={setNoteOpen}>
                    <PopoverTrigger
                      data-variant="ghost"
                      className={`h-9! gap-2 rounded-full border! px-3.5! text-xs! font-medium! ${
                        noteOpen || currentVote?.note
                          ? "border-white/30! bg-white/14! text-white!"
                          : "border-white/12! bg-white/[0.04]! text-white/75! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!"
                      }`}
                    >
                      <IconMessage aria-hidden size={14} />
                      <span>{m.vote_note_label()}</span>
                      {currentVote?.note && <span className="size-1.5 rounded-full bg-golden-hour" />}
                      <KeyCap dark>N</KeyCap>
                    </PopoverTrigger>
                    <PopoverContent
                      side="top"
                      align="center"
                      sideOffset={10}
                      className={`w-84 max-w-[calc(100vw-2rem)] p-3.5 ${darkPopoverSurface}`}
                    >
                      <NoteField
                        entryId={current.id}
                        rules={rules}
                        vote={currentVote}
                        locked={locked}
                        dark
                        onSaveNote={(note) => onVote(current.id, { note })}
                      />
                    </PopoverContent>
                  </Popover>
                )}
              </div>

              {/* Right: Fullscreen & Shortcuts popover */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenFullscreen}
                  title={`${m.vote_fullscreen()} (F)`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-2.5 text-xs text-white/75 transition-[scale,background-color,color] duration-130 motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color,color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                >
                  <IconMaximize aria-hidden size={14} />
                  <KeyCap dark>F</KeyCap>
                </button>

                <Popover open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
                  <PopoverTrigger
                    data-variant="ghost"
                    aria-label={m.vote_shortcuts_title()}
                    className="size-8! rounded-full border! border-white/12! bg-white/[0.04]! text-white/65! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!"
                  >
                    <IconKeyboard aria-hidden size={15} />
                  </PopoverTrigger>
                  <PopoverContent
                    side="top"
                    align="end"
                    sideOffset={10}
                    className={`w-60 p-3.5 text-xs text-white/75 ${darkPopoverSurface}`}
                  >
                    <PopoverTitle className="mb-2.5 text-xs font-semibold text-white">
                      {m.vote_shortcuts_title()}
                    </PopoverTitle>
                    <div className="flex flex-col gap-2">
                      <ShortcutRow label={m.vote_shortcut_navigate()} keys={["←", "→"]} />
                      {rules.method === "rating" ? (
                        <>
                          <ShortcutRow label={m.vote_shortcut_rate()} keys={[rules.scale === 10 ? "1–0" : "1–5"]} />
                          <ShortcutRow label={m.vote_shortcut_step()} keys={["[", "]"]} />
                          <ShortcutRow label={m.vote_shortcut_clear()} keys={[rules.scale === 10 ? "⌫" : "0"]} />
                          {rules.favorite && <ShortcutRow label={m.vote_shortcut_favorite()} keys={["W"]} />}
                        </>
                      ) : single ? null : (
                        <>
                          <ShortcutRow label={m.vote_shortcut_pick()} keys={["S"]} />
                          {rules.favorite && <ShortcutRow label={m.vote_shortcut_favorite()} keys={["W"]} />}
                        </>
                      )}
                      <ShortcutRow label={m.vote_shortcut_save()} keys={["B"]} />
                      {showNotes && <ShortcutRow label={m.vote_note_label()} keys={["N"]} />}
                      <ShortcutRow label={m.vote_shortcut_fullscreen()} keys={["F"]} />
                      <ShortcutRow label={m.vote_shortcut_grid()} keys={["G"]} />
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          )}

          {/* Horizontal Filmstrip */}
          {entries.length > 0 && (
            <div className="shrink-0 border-t border-white/[0.08] bg-[#0c0c0b] px-4 py-2.5">
              <div
                ref={filmstripRef}
                className="flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {stripEntries.map((entry, idx) => {
                  const realIndex = stripStart + idx;
                  const isActive = realIndex === activeIndex;
                  const vote = votesById.get(entry.id);
                  const saved = savedIds.has(entry.id);

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      data-active-thumb={isActive ? "true" : undefined}
                      aria-label={entryLabelText(entry, isSeries)}
                      aria-current={isActive ? "true" : undefined}
                      onClick={() => onIndexChange(realIndex)}
                      className={`relative h-14 shrink-0 aspect-[4/3] overflow-hidden rounded-md bg-white/5 transition-[opacity,box-shadow] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                        isActive
                          ? "opacity-100 ring-2 ring-white"
                          : vote?.favorite
                            ? "opacity-85 ring-1 ring-golden-hour [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-100"
                            : vote || saved
                              ? "opacity-80 ring-1 ring-white/45 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-100"
                              : "opacity-45 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-85"
                      }`}
                    >
                      <img
                        src={entryImageUrl(entry, isSeries, "thumb")}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="size-full object-cover"
                      />
                      <span className="absolute bottom-0.5 left-1 font-mono text-[0.5625rem] font-medium text-white drop-shadow tabular-nums">
                        {padEntry(entry.number)}
                      </span>
                      {vote?.note && (
                        <span
                          aria-hidden
                          className="absolute right-1 bottom-1 size-1.5 rounded-full bg-white/90 shadow-xs"
                        />
                      )}
                      {saved && (
                        <span
                          className={`absolute top-1 flex size-3.5 items-center justify-center rounded-full ${
                            vote ? "left-1 bg-black/75 text-white" : "right-1 bg-white text-black"
                          }`}
                        >
                          <IconBookmarkFilled aria-hidden size={8} />
                        </span>
                      )}
                      {vote && (
                        <span
                          className={`absolute top-1 right-1 flex size-3.5 items-center justify-center rounded-full ${
                            vote.favorite ? "bg-golden-hour text-black" : "bg-white text-black"
                          }`}
                        >
                          {vote.favorite ? (
                            rules.method === "rating" ? (
                              <IconCrownFilled aria-hidden size={8} />
                            ) : (
                              <IconStarFilled aria-hidden size={8} />
                            )
                          ) : rules.method === "rating" ? (
                            <span className="font-mono text-[0.5rem] font-bold">{vote.value}</span>
                          ) : (
                            <IconCheck aria-hidden size={9} stroke={3} />
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Full-Bleed Darkroom Contact Sheet Grid */
        <div ref={gridScrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
          {entries.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <IconFilterOff aria-hidden size={24} stroke={1.5} className="text-white/40" />
              <p className="text-sm text-white/60">{m.vote_filter_empty()}</p>
              <Button onClick={onResetFilters}>{m.vote_filter_show_all()}</Button>
            </div>
          ) : (
            <div className="relative w-full" style={{ height: grid.totalHeight }}>
              {grid.rows.map((row) => (
                <div
                  key={row.rowIndex}
                  className="absolute inset-x-0 grid"
                  style={{
                    height: grid.rowHeight,
                    gap: DARK_GRID_GAP,
                    gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
                    transform: `translateY(${row.top}px)`,
                  }}
                >
                  {entries.slice(row.startIndex, row.endIndex).map((entry, offset) => {
                    const index = row.startIndex + offset;
                    const vote = votesById.get(entry.id);
                    const saved = savedIds.has(entry.id);
                    const isActive = entry.id === current?.id;
                    const photo = coverPhoto(entry);

                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onSelectEntry(index)}
                        className={`group relative h-full w-full overflow-hidden rounded-lg bg-white/[0.04] text-start transition-[scale,box-shadow] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-safe:active:scale-[0.985] motion-reduce:transition-[box-shadow] ${
                          isActive
                            ? "ring-2 ring-white"
                            : vote?.favorite
                              ? "ring-2 ring-golden-hour"
                              : vote || saved
                                ? "ring-1 ring-white/55"
                                : "ring-1 ring-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:ring-white/35"
                        }`}
                      >
                        <img
                          src={entryImageUrl(entry, isSeries, "thumb")}
                          alt={entryLabelText(entry, isSeries)}
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover"
                        />

                        <span className="absolute bottom-2 left-2 rounded-md bg-black/65 px-1.5 py-0.5 font-mono text-[0.6875rem] font-medium text-white tabular-nums backdrop-blur-xs">
                          #{padEntry(entry.number)}
                          {isSeries ? (
                            <span className="ms-1 font-sans font-normal text-white/75">
                              · {m.vote_series_photos({ count: entry.photos.length })}
                            </span>
                          ) : (
                            topics.length > 1 &&
                            photo && (
                              <span className="ms-1 font-sans font-normal text-white/75">· {photo.topic_name}</span>
                            )
                          )}
                        </span>

                        <div className="absolute top-2 right-2 flex items-center gap-1">
                          {vote?.note && (
                            <span
                              title={m.vote_has_note()}
                              className="flex size-6 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-xs"
                            >
                              <IconMessage aria-hidden size={12} />
                            </span>
                          )}

                          {rules.method === "rating" && vote && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[0.6875rem] font-semibold text-white tabular-nums backdrop-blur-xs">
                              <IconStarFilled aria-hidden size={10} className="text-golden-hour" />
                              {rules.scale === 10 ? `${vote.value}/10` : vote.value}
                            </span>
                          )}

                          {rules.method === "rating" && vote?.favorite && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-golden-hour px-2 py-0.5 text-[0.6875rem] font-semibold text-black shadow-xs">
                              <IconCrownFilled aria-hidden size={10} />
                              {m.vote_favorite()}
                            </span>
                          )}

                          {rules.method === "pick" && vote?.favorite && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-golden-hour px-2 py-0.5 text-[0.6875rem] font-semibold text-black shadow-xs">
                              <IconStarFilled aria-hidden size={10} />
                              {m.vote_favorite()}
                            </span>
                          )}

                          {rules.method === "pick" && vote && !vote.favorite && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[0.6875rem] font-semibold text-black shadow-xs">
                              <IconCheck aria-hidden size={10} stroke={2.8} />
                              {m.vote_picked()}
                            </span>
                          )}

                          {saved && (
                            <span
                              title={m.vote_saved_maybe()}
                              className={
                                vote
                                  ? "flex size-6 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-xs"
                                  : "inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[0.6875rem] font-semibold text-black shadow-xs"
                              }
                            >
                              <IconBookmarkFilled aria-hidden size={vote ? 11 : 10} />
                              {!vote && m.vote_saved_maybe()}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function buildFilterPills(
  rules: RoundRules,
  entries: ReadonlyArray<BallotEntry>,
  votesById: ReadonlyMap<string, BallotVote>,
  savedIds: ReadonlySet<string>,
  activeFilterKind: BallotFilter["kind"],
): Array<{ filter: BallotFilter; label: string; count: number }> {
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

  const pills: Array<{ filter: BallotFilter; label: string; count: number }> = [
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
}

function SegmentedProgressPips({
  completed,
  total,
  complete,
  className = "w-16",
}: {
  completed: number;
  total: number;
  complete: boolean;
  className?: string;
}) {
  const { count, filled } = progressSegments(completed, total, 12);

  if (count === 0) {
    return null;
  }

  return (
    <ol aria-hidden className={`flex items-center gap-0.5 ${className}`}>
      {Array.from({ length: count }, (_, idx) => (
        <li
          key={idx}
          className={`h-1 flex-1 rounded-full transition-colors duration-200 ease-(--ease-snappy) ${
            idx < filled ? (complete ? "bg-leaf" : "bg-white/90") : "bg-white/15"
          }`}
        />
      ))}
    </ol>
  );
}

function DarkroomRatingBar({
  scale,
  value,
  disabled,
  onChange,
}: {
  scale: 5 | 10;
  value: number | null;
  disabled: boolean;
  onChange: (next: number | null) => void;
}) {
  const scores = Array.from({ length: scale }, (_, idx) => idx + 1);

  return (
    <div className="flex items-center gap-1.5">
      <div className="flex items-center gap-1">
        {scores.map((score) => {
          const active = value === score;
          const filled = value !== null && score <= value;

          return (
            <button
              key={score}
              type="button"
              disabled={disabled}
              aria-label={m.vote_score_of({ value: score, scale })}
              aria-pressed={active}
              onClick={() => onChange(active ? null : score)}
              className={`flex h-9 min-w-8.5 items-center justify-center rounded-lg border font-mono text-xs font-medium tabular-nums transition-[scale,background-color,border-color,color] duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.95] motion-reduce:transition-[background-color,border-color,color] disabled:opacity-40 ${
                active
                  ? "border-golden-hour bg-golden-hour text-black"
                  : filled
                    ? "border-golden-hour/40 bg-golden-hour/20 text-white"
                    : "border-white/14 bg-white/[0.06] text-white/75 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
              }`}
            >
              {scale === 5 ? (
                <IconStarFilled
                  aria-hidden
                  size={15}
                  className={active ? "text-black" : filled ? "text-golden-hour" : "text-white/30"}
                />
              ) : (
                score
              )}
            </button>
          );
        })}
      </div>

      {value !== null && !disabled && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="rounded-full px-2 py-1 text-xs font-medium text-white/55 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
        >
          {m.vote_clear_rating()}
        </button>
      )}
    </div>
  );
}

function ShortcutRow({ label, keys }: { label: string; keys: ReadonlyArray<string> }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <span className="flex items-center gap-0.5">
        {keys.map((key) => (
          <KeyCap key={key} dark>
            {key}
          </KeyCap>
        ))}
      </span>
    </div>
  );
}

function KeyCap({ children, dark = false }: { children: string; dark?: boolean }) {
  return (
    <kbd
      className={`inline-flex h-4.5 min-w-4.5 items-center justify-center rounded border px-1 font-mono text-[0.625rem] leading-none font-medium ${
        dark ? "border-white/15 bg-white/8 text-white/65" : "border-black/15 bg-black/8 text-black/65"
      }`}
    >
      {children}
    </kbd>
  );
}
