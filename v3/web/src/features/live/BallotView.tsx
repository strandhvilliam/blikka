import { useMutation } from "@tanstack/react-query";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import { Button } from "@ui-sdk/react/button";
import { DrawerClose } from "@ui-sdk/react/drawer";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { useState } from "react";
import { type Ballot, type BallotDetail, submitBallotMutation, unvoteMutation, voteMutation } from "@/api/ballots.ts";
import type { Caller } from "@/api/caller.ts";
import { errorText } from "@/api/client.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { FormError } from "@/components/FormError.tsx";
import { Sheet } from "@/components/Sheet.tsx";
import { BlikkaMark } from "@/components/Wordmark.tsx";
import { dateLocales } from "@/lib/locale.ts";
import { roundState } from "@/lib/rounds.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import { useMediaQuery } from "@/lib/useMediaQuery.ts";
import { useNow } from "@/lib/useNow.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { BallotDeck } from "./BallotDeck.tsx";
import { BallotFinished } from "./BallotFinished.tsx";
import { BallotLightbox } from "./BallotLightbox.tsx";
import { BallotStudio } from "./BallotStudio.tsx";
import {
  type BallotFilter,
  ballotProgress,
  clampIndex,
  distinctTopics,
  entryPhotoUrl,
  filterEntries,
  isSinglePick,
  parseSavedIds,
  readSavedRaw,
  shouldUseDeck,
  stepScore,
  writeSavedIds,
} from "./BallotView.logic.ts";

const VIEWFINDER_CORNERS = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
] as const;

const voteErrorMessages = () => ({
  VoteLimitReached: m.vote_error_limit(),
  RoundNotOpen: m.vote_error_closed(),
  BallotSubmitted: m.vote_error_submitted(),
});

const rulesText = (rules: RoundRules) => {
  const base =
    rules.method === "rating"
      ? m.vote_rules_rate({ scale: rules.scale })
      : rules.max_votes === 1
        ? m.vote_rules_pick_one()
        : m.vote_rules_pick_many({ max: rules.max_votes });

  return rules.favorite ? `${base}${m.vote_rules_plus_favorite()}` : base;
};

export function BallotView({
  caller,
  detail,
  showNotes = true,
  nextBallot,
  onNextBallot,
  onOpenPortal,
}: {
  caller: Caller;
  detail: BallotDetail;
  showNotes?: boolean;
  nextBallot?: Ballot | null;
  onNextBallot?: (ballot: Ballot) => void;
  onOpenPortal?: () => void;
}) {
  const { ballot, entries, votes } = detail;
  const vote = useMutation(voteMutation(caller, ballot.id));
  const unvote = useMutation(unvoteMutation(caller, ballot.id));
  const submit = useMutation(submitBallotMutation(caller, ballot.id));
  const now = useNow();
  const state = roundState(ballot, now);
  const locked = state !== "Open" || ballot.submitted_at !== null;
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [inspecting, setInspecting] = useState(true);
  const [filter, setFilter] = useState<BallotFilter>({ kind: "all" });
  const [topicPosition, setTopicPosition] = useState<number | null>(null);
  const [rawIndex, setRawIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [savedOverrides, setSavedOverrides] = useState<Set<string> | null>(null);

  const savedRaw = useBrowserValue(() => readSavedRaw(ballot.id), "");
  const savedIds = savedOverrides ?? parseSavedIds(savedRaw, entries);
  const single = isSinglePick(ballot.rules);
  const showFinished = ballot.submitted_at !== null && (single || !reviewing);
  const immersive = isDesktop !== null && shouldUseDeck(isDesktop);
  const votesById = new Map(votes.map((item) => [item.submission_id, item]));
  const topics = distinctTopics(entries);
  const visibleEntries = filterEntries(entries, votesById, savedIds, filter, topicPosition);
  const activeIndex = clampIndex(rawIndex, visibleEntries.length);
  const activeEntry = visibleEntries[activeIndex] ?? null;
  const error = vote.error ?? unvote.error ?? submit.error;

  const handleVote = (submissionId: string, body: { value?: number; favorite?: boolean; note?: string | null }) => {
    unvote.reset();
    vote.mutate({ submissionId, ...body });
  };

  const handleUnvote = (submissionId: string) => {
    vote.reset();
    unvote.mutate(submissionId);
  };

  const handleToggleSaved = (submissionId: string) => {
    const next = new Set(savedIds);

    if (next.has(submissionId)) {
      next.delete(submissionId);
    } else {
      next.add(submissionId);
    }

    setSavedOverrides(next);
    writeSavedIds(ballot.id, next);
  };

  const jumpToSubmission = (submissionId: string) => {
    const indexInVisible = visibleEntries.findIndex((entry) => entry.submission_id === submissionId);

    if (indexInVisible >= 0) {
      setRawIndex(indexInVisible);
      setInspecting(true);

      return;
    }

    const indexInAll = entries.findIndex((entry) => entry.submission_id === submissionId);

    if (indexInAll >= 0) {
      setFilter({ kind: "all" });
      setTopicPosition(null);
      setRawIndex(indexInAll);
      setInspecting(true);
    }
  };

  const resetFilters = () => {
    setFilter({ kind: "all" });
    setTopicPosition(null);
    setRawIndex(0);
  };

  const canBrowse = entries.length > 0 && state !== "Draft" && !showFinished;
  const shortcutsLive = canBrowse && visibleEntries.length > 0 && isDesktop !== null && (immersive || inspecting);
  const ratingActive = shortcutsLive && !locked && ballot.rules.method === "rating";
  const pickActive = shortcutsLive && !locked && ballot.rules.method === "pick";

  useShortcut("ArrowLeft", () => setRawIndex((i) => clampIndex(i - 1, visibleEntries.length)), {
    when: () => shortcutsLive && activeIndex > 0,
    description: m.vote_prev_photo(),
  });

  useShortcut("ArrowRight", () => setRawIndex((i) => clampIndex(i + 1, visibleEntries.length)), {
    when: () => shortcutsLive && activeIndex < visibleEntries.length - 1,
    description: m.vote_next_photo(),
  });

  useShortcut("f", () => setFullscreen((open) => !open), {
    when: () => shortcutsLive,
    description: m.vote_shortcut_fullscreen(),
  });

  useShortcut(
    "b",
    () => {
      if (activeEntry) {
        handleToggleSaved(activeEntry.submission_id);
      }
    },
    {
      when: () => shortcutsLive && !locked && activeEntry !== null,
      description: m.vote_shortcut_save(),
    },
  );

  const handleScoreKey = (score: number | null) => {
    if (!activeEntry || locked || ballot.rules.method !== "rating") {
      return;
    }

    const currentValue = votesById.get(activeEntry.submission_id)?.value ?? null;

    if (score === null || score === currentValue) {
      handleUnvote(activeEntry.submission_id);
    } else {
      handleVote(activeEntry.submission_id, { value: score });
    }
  };

  useShortcut("1", () => handleScoreKey(1), { when: () => ratingActive });
  useShortcut("2", () => handleScoreKey(2), { when: () => ratingActive });
  useShortcut("3", () => handleScoreKey(3), { when: () => ratingActive });
  useShortcut("4", () => handleScoreKey(4), { when: () => ratingActive });
  useShortcut("5", () => handleScoreKey(5), { when: () => ratingActive });
  useShortcut("6", () => handleScoreKey(6), {
    when: () => ratingActive && ballot.rules.method === "rating" && ballot.rules.scale === 10,
  });
  useShortcut("7", () => handleScoreKey(7), {
    when: () => ratingActive && ballot.rules.method === "rating" && ballot.rules.scale === 10,
  });
  useShortcut("8", () => handleScoreKey(8), {
    when: () => ratingActive && ballot.rules.method === "rating" && ballot.rules.scale === 10,
  });
  useShortcut("9", () => handleScoreKey(9), {
    when: () => ratingActive && ballot.rules.method === "rating" && ballot.rules.scale === 10,
  });
  useShortcut(
    "0",
    () => {
      if (ballot.rules.method === "rating" && ballot.rules.scale === 10) {
        handleScoreKey(10);
      } else {
        handleScoreKey(null);
      }
    },
    { when: () => ratingActive },
  );
  useShortcut("Backspace", () => handleScoreKey(null), { when: () => ratingActive });
  useShortcut(
    "[",
    () => {
      if (!activeEntry || ballot.rules.method !== "rating") {
        return;
      }

      const next = stepScore(votesById.get(activeEntry.submission_id)?.value ?? null, -1, ballot.rules.scale);

      if (next === null) {
        handleUnvote(activeEntry.submission_id);
      } else {
        handleVote(activeEntry.submission_id, { value: next });
      }
    },
    { when: () => ratingActive },
  );
  useShortcut(
    "]",
    () => {
      if (!activeEntry || ballot.rules.method !== "rating") {
        return;
      }

      const next = stepScore(votesById.get(activeEntry.submission_id)?.value ?? null, 1, ballot.rules.scale);

      if (next !== null) {
        handleVote(activeEntry.submission_id, { value: next });
      }
    },
    { when: () => ratingActive },
  );
  useShortcut(
    "s",
    () => {
      if (!activeEntry || ballot.rules.method !== "pick") {
        return;
      }

      if (single) {
        handleToggleSaved(activeEntry.submission_id);

        return;
      }

      if (votesById.has(activeEntry.submission_id)) {
        handleUnvote(activeEntry.submission_id);
      } else if (votes.length < ballot.rules.max_votes) {
        handleVote(activeEntry.submission_id, {});
      }
    },
    { when: () => pickActive },
  );
  useShortcut(
    "w",
    () => {
      if (!activeEntry || !ballot.rules.favorite) {
        return;
      }

      const existing = votesById.get(activeEntry.submission_id);

      if (ballot.rules.method === "rating") {
        if (!existing) {
          return;
        }
      } else if (!existing && votes.length >= ballot.rules.max_votes) {
        return;
      }

      handleVote(activeEntry.submission_id, { favorite: !(existing?.favorite ?? false) });
    },
    { when: () => shortcutsLive && !locked && activeEntry !== null && ballot.rules.favorite },
  );

  const deadlineText = ballot.closes_at && state === "Open" ? formatDeadline(ballot.closes_at, ballot.time_zone) : null;
  const rulesLabel = rulesText(ballot.rules);

  const stateBanner =
    state === "Open" && ballot.submitted_at !== null
      ? { tone: "leaf" as const, title: m.vote_submitted_title(), body: m.vote_submitted_body() }
      : state === "Closed"
        ? { tone: "muted" as const, title: m.vote_closed_title(), body: m.vote_closed_body() }
        : null;

  if (state === "Draft" || entries.length === 0) {
    return (
      <div className="flex flex-1 flex-col gap-4">
        <header className="rounded-2xl bg-card p-5 ring-1 ring-foreground/[0.06] [corner-shape:squircle]">
          <p className="text-xs font-medium text-muted-foreground">{ballot.competition_name}</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{ballot.round_name}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{rulesLabel}</p>
        </header>
        <ViewfinderNotice
          title={state === "Draft" ? m.vote_draft_title() : ballot.round_name}
          body={state === "Draft" ? m.vote_draft_body() : m.vote_empty()}
        />
      </div>
    );
  }

  if (showFinished) {
    return (
      <BallotFinished
        detail={detail}
        deadlineText={deadlineText}
        nextBallot={nextBallot}
        onNextBallot={onNextBallot}
        onOpenPortal={onOpenPortal}
        onReview={single ? undefined : () => setReviewing(true)}
      />
    );
  }

  if (isDesktop === null) {
    return <BallotDarkroomShell ballot={ballot} firstEntry={entries[0] ?? null} />;
  }

  const errorMessage = error ? errorText(error, voteErrorMessages(), m.vote_error_failed()) : null;

  const confirmBallot = async () => {
    if (single && activeEntry) {
      const other = votes.find((item) => item.submission_id !== activeEntry.submission_id);

      if (other) {
        await unvote.mutateAsync(other.submission_id);
      }

      if (!votesById.has(activeEntry.submission_id)) {
        await vote.mutateAsync({ submissionId: activeEntry.submission_id });
      }
    }

    return submit.mutateAsync();
  };

  return (
    <>
      {immersive ? (
        <BallotDeck
          detail={detail}
          entries={visibleEntries}
          allEntries={entries}
          activeIndex={activeIndex}
          votesById={votesById}
          savedIds={savedIds}
          topics={topics}
          filter={filter}
          topicPosition={topicPosition}
          locked={locked}
          errorMessage={errorMessage}
          stateLabel={stateBanner?.title ?? null}
          rulesLabel={rulesLabel}
          deadlineText={deadlineText}
          showNotes={showNotes && !single}
          onBack={ballot.submitted_at !== null ? () => setReviewing(false) : undefined}
          onIndexChange={(next) => setRawIndex(clampIndex(next, visibleEntries.length))}
          onFilterChange={(next) => {
            setFilter(next);
            setRawIndex(0);
          }}
          onTopicChange={(next) => {
            setTopicPosition(next);
            setRawIndex(0);
          }}
          onResetFilters={resetFilters}
          onOpenFullscreen={() => setFullscreen(true)}
          onVote={handleVote}
          onUnvote={handleUnvote}
          onToggleSaved={handleToggleSaved}
          onRequestSubmit={() => setConfirmOpen(true)}
        />
      ) : (
        <BallotStudio
          detail={detail}
          entries={visibleEntries}
          allEntries={entries}
          activeIndex={activeIndex}
          inspecting={inspecting}
          votesById={votesById}
          savedIds={savedIds}
          topics={topics}
          filter={filter}
          topicPosition={topicPosition}
          locked={locked}
          errorMessage={errorMessage}
          stateBanner={stateBanner}
          rulesLabel={rulesLabel}
          deadlineText={deadlineText}
          showNotes={showNotes && !single}
          submitting={submit.isPending}
          onSelectEntry={(index) => {
            setRawIndex(index);
            setInspecting(true);
          }}
          onToggleInspecting={setInspecting}
          onJumpToSubmission={jumpToSubmission}
          onIndexChange={(next) => setRawIndex(clampIndex(next, visibleEntries.length))}
          onFilterChange={(next) => {
            setFilter(next);
            setRawIndex(0);
          }}
          onTopicChange={(next) => {
            setTopicPosition(next);
            setRawIndex(0);
          }}
          onResetFilters={resetFilters}
          onOpenFullscreen={() => setFullscreen(true)}
          onVote={handleVote}
          onUnvote={handleUnvote}
          onToggleSaved={handleToggleSaved}
          onRequestSubmit={() => setConfirmOpen(true)}
          onBackToSummary={ballot.submitted_at !== null ? () => setReviewing(false) : undefined}
        />
      )}

      <BallotLightbox
        open={fullscreen}
        entries={visibleEntries}
        activeIndex={activeIndex}
        rules={ballot.rules}
        votesById={votesById}
        votedCount={votes.length}
        savedIds={savedIds}
        locked={locked}
        onIndexChange={(next) => setRawIndex(clampIndex(next, visibleEntries.length))}
        onClose={() => setFullscreen(false)}
        onVote={handleVote}
        onUnvote={handleUnvote}
        onToggleSaved={handleToggleSaved}
      />

      <SubmitBallotDialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (!next) {
            vote.reset();
            unvote.reset();
            submit.reset();
          }

          setConfirmOpen(next);
        }}
        detail={detail}
        targetEntry={single ? activeEntry : null}
        isDesktop={isDesktop}
        submitting={submit.isPending || (single && (vote.isPending || unvote.isPending))}
        error={submit.error ?? (single ? (vote.error ?? unvote.error) : null)}
        onConfirm={confirmBallot}
      />
    </>
  );
}

function BallotDarkroomShell({
  ballot,
  firstEntry,
}: {
  ballot: Ballot;
  firstEntry: BallotDetail["entries"][number] | null;
}) {
  return (
    <div className="fixed inset-0 z-10 flex h-dvh w-full flex-col overflow-hidden bg-zinc-950 text-[#f3f0e8] lg:bg-[#111110]">
      <header className="hidden h-12 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#161614] px-4 lg:flex">
        <div className="flex min-w-0 items-center gap-2.5">
          <BlikkaMark className="h-4 shrink-0 text-white" />
          <span aria-hidden className="h-4 w-px shrink-0 bg-white/12" />
          <div className="flex min-w-0 items-baseline gap-2">
            <h1 className="truncate text-sm font-semibold tracking-tight text-white">{ballot.round_name}</h1>
            <span className="hidden truncate text-xs text-white/45 xl:inline">{ballot.competition_name}</span>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden lg:px-12 lg:py-4">
        {firstEntry && (
          <img
            src={entryPhotoUrl(firstEntry.submission_id, "full")}
            alt={`${m.vote_entry({ n: firstEntry.number })} · ${firstEntry.topic_name}`}
            fetchPriority="high"
            className="max-h-full max-w-full object-contain select-none lg:rounded-md lg:shadow-[0_24px_64px_-24px_rgb(0_0_0/0.85)]"
          />
        )}
      </div>

      <div aria-hidden className="hidden h-14 shrink-0 border-t border-white/[0.08] bg-[#161614] lg:block" />
      <div aria-hidden className="hidden shrink-0 border-t border-white/[0.08] bg-[#0c0c0b] px-4 py-2.5 lg:block">
        <div className="h-15" />
      </div>
    </div>
  );
}

function ViewfinderNotice({ title, body }: { title: string; body: string }) {
  return (
    <div className="relative mx-auto my-auto flex w-full max-w-md flex-col items-center gap-2 px-6 py-10 text-center">
      {VIEWFINDER_CORNERS.map((corner) => (
        <span key={corner} aria-hidden className={`absolute size-3.5 border-foreground/20 ${corner}`} />
      ))}
      <h2 className="text-xl font-semibold tracking-tight text-balance">{title}</h2>
      <p className="text-sm text-balance text-muted-foreground">{body}</p>
    </div>
  );
}

function SubmitBallotDialog({
  open,
  onOpenChange,
  detail,
  targetEntry,
  isDesktop,
  submitting,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: BallotDetail;
  targetEntry: BallotDetail["entries"][number] | null;
  isDesktop: boolean;
  submitting: boolean;
  error: Error | null;
  onConfirm: () => Promise<Ballot>;
}) {
  const { ballot, entries, votes } = detail;
  const single = isSinglePick(ballot.rules);
  const progress = ballotProgress(detail);

  const chosenEntry =
    targetEntry ??
    (single && votes[0] ? (entries.find((entry) => entry.submission_id === votes[0]!.submission_id) ?? null) : null);

  const title = chosenEntry
    ? m.vote_submit_confirm_single_title({ entry: m.vote_entry({ n: chosenEntry.number }) })
    : m.vote_submit_confirm_title();

  const subtitle = chosenEntry ? `${chosenEntry.topic_position}. ${chosenEntry.topic_name}` : undefined;
  const lockedText = chosenEntry ? m.vote_submit_confirm_single_locked() : m.vote_submit_confirm_locked();

  const summaryLines = chosenEntry ? (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-2xl bg-muted ring-1 ring-foreground/[0.06]">
        <img
          src={entryPhotoUrl(chosenEntry.submission_id, "full")}
          alt={`${m.vote_entry({ n: chosenEntry.number })} · ${chosenEntry.topic_name}`}
          className="aspect-[4/3] w-full object-contain"
        />
      </div>
      <p className="text-sm text-pretty text-muted-foreground">{lockedText}</p>
    </div>
  ) : (
    <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
      <span>
        {ballot.rules.method === "rating"
          ? m.vote_submit_confirm_rated({ voted: progress.voted, total: progress.target })
          : m.vote_submit_confirm_picked({ voted: progress.voted, max: ballot.rules.max_votes })}
      </span>
      {ballot.rules.method === "rating" && progress.remaining > 0 && (
        <span>{m.vote_submit_confirm_remaining({ remaining: progress.remaining })}</span>
      )}
      {ballot.rules.favorite && (
        <span>
          {progress.favoriteEntry
            ? m.vote_submit_confirm_favorite({ entry: m.vote_entry({ n: progress.favoriteEntry.number }) })
            : m.vote_submit_confirm_no_favorite()}
        </span>
      )}
      <span>{lockedText}</span>
    </div>
  );

  if (!isDesktop) {
    const confirmFromSheet = async () => {
      try {
        await onConfirm();
        onOpenChange(false);
      } catch {
        // Error is surfaced inline via FormError.
      }
    };

    return (
      <Sheet open={open} onOpenChange={onOpenChange} dismissible={!submitting} title={title} description={subtitle}>
        <div className="flex flex-col gap-5">
          {summaryLines}
          <FormError>{error ? errorText(error, voteErrorMessages(), m.vote_error_failed()) : null}</FormError>
          <div className="grid grid-cols-2 gap-3">
            <DrawerClose disabled={submitting} className="h-12 rounded-full bg-transparent text-base">
              {m.live_cancel()}
            </DrawerClose>
            <Button
              data-variant="solid"
              data-agent-confirm={lockedText}
              className="h-12 rounded-full text-base"
              onClick={confirmFromSheet}
            >
              {m.vote_submit_confirm_action()}
            </Button>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogBackdrop className="bg-black/55! backdrop-blur-xs" />
      <AlertDialogContent className="max-w-md focus-visible:outline-none">
        <div className="flex flex-col gap-1">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>

        {chosenEntry ? (
          <div className="flex flex-col gap-3">
            <div className="overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/[0.06]">
              <img
                src={entryPhotoUrl(chosenEntry.submission_id, "full")}
                alt={`${m.vote_entry({ n: chosenEntry.number })} · ${chosenEntry.topic_name}`}
                className="aspect-[4/3] w-full object-contain"
              />
            </div>
            <AlertDialogDescription className="text-sm text-pretty text-muted-foreground">
              {lockedText}
            </AlertDialogDescription>
          </div>
        ) : (
          <AlertDialogDescription className="flex flex-col gap-1.5 text-sm text-muted-foreground">
            <span>
              {ballot.rules.method === "rating"
                ? m.vote_submit_confirm_rated({ voted: progress.voted, total: progress.target })
                : m.vote_submit_confirm_picked({ voted: progress.voted, max: ballot.rules.max_votes })}
            </span>
            {ballot.rules.method === "rating" && progress.remaining > 0 && (
              <span>{m.vote_submit_confirm_remaining({ remaining: progress.remaining })}</span>
            )}
            {ballot.rules.favorite && (
              <span>
                {progress.favoriteEntry
                  ? m.vote_submit_confirm_favorite({ entry: m.vote_entry({ n: progress.favoriteEntry.number }) })
                  : m.vote_submit_confirm_no_favorite()}
              </span>
            )}
            <span>{lockedText}</span>
          </AlertDialogDescription>
        )}

        <AlertDialogClose
          data-variant="solid"
          data-agent-confirm={lockedText}
          value="confirm"
          action={onConfirm}
          render={(props, state) => (
            <div className="flex flex-col gap-3">
              <FormError>
                {state.error ? errorText(state.error, voteErrorMessages(), m.vote_error_failed()) : null}
              </FormError>
              <div className="flex justify-end gap-2">
                <AlertDialogClose>{m.live_cancel()}</AlertDialogClose>
                <button {...props}>{m.vote_submit_confirm_action()}</button>
              </div>
            </div>
          )}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}

function formatDeadline(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat(dateLocales[getLocale()], {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}
