import {
  IconCheck,
  IconChevronRight,
  IconClock,
  IconCopy,
  IconDots,
  IconPlayerPlay,
  IconPlayerStop,
  IconTrophy,
} from "@tabler/icons-react";
import { queryOptions, useMutation, useSuspenseQueries } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDistanceStrict, formatDistanceToNow } from "date-fns";
import { QRCodeSVG } from "qrcode.react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import { toast } from "@ui-sdk/react/toast";
import { type Class, classesQuery } from "@/api/classes.ts";
import { type Competition, updateCompetitionMutation } from "@/api/competitions.ts";
import { type Division, divisionsQuery } from "@/api/divisions.ts";
import { tryAsGuest } from "@/api/live.ts";
import { type Participant, participantsQuery } from "@/api/participants.ts";
import { roundsQuery } from "@/api/rounds.ts";
import { type Topic, updateTopicMutation } from "@/api/topics.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { Counter } from "@/components/Counter.tsx";
import { StatusPill, type StatusTone } from "@/components/StatusPill.tsx";
import { duration, plural, position } from "@/lib/format.ts";
import { whileAnyOpen, whileLive } from "@/lib/live.ts";
import { fullName } from "@/lib/names.ts";
import { formatReference } from "@/lib/reference.ts";
import { describeRules, voterLabels } from "@/lib/rounds.ts";
import { clock, formatIn, zoneName } from "@/lib/timeZone.ts";
import type { TopicOrder } from "@/lib/topicOrder.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import { useNow } from "@/lib/useNow.ts";
import {
  extendDeadline,
  type OverviewSummary,
  segmentFill,
  segmentStatusCounts,
  summarizeOverview,
  type TopicProgress,
  type WindowState,
} from "./PublishedOverview.logic.ts";

type ConfirmAction =
  | { kind: "open-early" }
  | { kind: "close-event" }
  | { kind: "reopen-event" }
  | { kind: "close-topic"; topic: Topic };

// Surface hierarchy: crisp bordered card for active work, quiet muted surface for ambient controls & inspector rail.
const pane = "rounded-2xl border border-border/80 bg-card";
const quietPane = "rounded-2xl bg-muted/45";

const pressablePane =
  "transition-[background-color,transform] duration-150 ease-out hover:bg-muted/30 active:scale-[0.995] motion-reduce:transition-none motion-reduce:active:scale-100";

const stripeColors: Record<Participant["topics"][number], string> = {
  done: "var(--color-blue-hour)",
  open: "color-mix(in oklab, var(--color-blue-hour) 40%, transparent)",
  missed: "color-mix(in oklab, var(--color-muted-foreground) 40%, transparent)",
  locked: "color-mix(in oklab, var(--color-muted-foreground) 18%, transparent)",
};

function topicStripe(statuses: ReadonlyArray<Participant["topics"][number]>, gap = "2px") {
  if (statuses.length === 0) {
    return undefined;
  }

  const step = `(100% + ${gap}) / ${statuses.length}`;

  const stops = statuses.map(
    (status, index) =>
      `${stripeColors[status]} calc(${index} * ${step}) calc(${index + 1} * ${step} - ${gap}), transparent 0 calc(${index + 1} * ${step})`,
  );

  return `linear-gradient(to right, ${stops.join(", ")})`;
}

function topicsSummaryLabel(topicsCount: number, order: TopicOrder, minutesPerTopic: number | null) {
  if (topicsCount <= 1) {
    return "1 topic";
  }

  if (order === "sequence") {
    return minutesPerTopic
      ? `${topicsCount} · One by one (${duration(minutesPerTopic)})`
      : `${topicsCount} · One by one`;
  }

  return order === "separately" ? `${topicsCount} · Scheduled` : `${topicsCount} · All at once`;
}

function closingCopy(iso: string | null, timeZone: string, now: Date) {
  if (!iso) {
    return { short: "No deadline", detail: null };
  }

  const target = new Date(iso);
  const diffMin = Math.max(1, Math.ceil((target.getTime() - now.getTime()) / 60_000));

  if (diffMin < 24 * 60) {
    return { short: `${duration(diffMin)} left`, detail: `closes ${clock(iso, timeZone)}` };
  }

  return {
    short: `Closes ${formatDistanceToNow(target, { addSuffix: true })}`,
    detail: formatIn(iso, timeZone),
  };
}

export function PublishedOverview({
  competition,
  topics,
  canWrite,
}: {
  competition: Competition;
  topics: ReadonlyArray<Topic>;
  canWrite: boolean;
}) {
  const now = useNow();
  const [confirm, setConfirm] = useState<ConfirmAction>();
  const updateCompetition = useMutation(updateCompetitionMutation(competition.id));
  const updateTopic = useMutation(updateTopicMutation(competition.id));

  const [{ data: participants }, { data: classes }, { data: divisions }, { data: rounds }] = useSuspenseQueries({
    queries: [
      queryOptions({
        ...participantsQuery(competition.id, { sorting: "-last_submitted_at" }),
        refetchInterval: () => whileLive(competition),
      }),
      queryOptions({ ...classesQuery(competition.id), refetchInterval: () => whileLive(competition) }),
      queryOptions({ ...divisionsQuery(competition.id), refetchInterval: () => whileLive(competition) }),
      queryOptions({ ...roundsQuery(competition.id), refetchInterval: (query) => whileAnyOpen(query.state.data) }),
    ],
  });

  const summary = summarizeOverview({ competition, topics, classes, participants, rounds, now });
  const { windowState, order } = summary;
  const busy = updateCompetition.isPending || updateTopic.isPending;
  const hasRounds = rounds.length > 0;
  const isSingleTopic = topics.length <= 1;

  const openSubmissionsNow = () => {
    if (competition.opens_at && new Date(competition.opens_at) > now) {
      setConfirm({ kind: "open-early" });

      return;
    }

    updateCompetition.mutate(
      { opens_at: new Date().toISOString() },
      {
        onSuccess: () => toast.success("Submissions opened"),
        onError: () => toast.error("Couldn't open submissions. Try again."),
      },
    );
  };

  const extendBy15 = () => {
    if (!competition.closes_at) {
      return;
    }

    updateCompetition.mutate(
      { closes_at: extendDeadline(competition.closes_at, 15, new Date()) },
      {
        onSuccess: () => toast.success("Deadline extended by 15 minutes"),
        onError: () => toast.error("Couldn't extend the deadline. Try again."),
      },
    );
  };

  const openTopicNow = (topic: Topic) => {
    updateTopic.mutate(
      { id: topic.id, opens_at: new Date().toISOString() },
      {
        onSuccess: () => toast.success(`Opened ${position(topic.position)} ${topic.name}`),
        onError: () => toast.error("Couldn't open the topic. Try again."),
      },
    );
  };

  const showTopicsCoverage =
    !isSingleTopic &&
    order !== "separately" &&
    ((windowState === "live" && summary.registered > 0) || (windowState === "closed" && summary.totalPhotos > 0));

  const showShare = windowState === "before" || (windowState === "live" && summary.registered === 0);
  const showLatest = windowState === "live" && summary.recent.length > 0;

  return (
    <>
      <h1 className="sr-only">Overview</h1>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19.5rem] xl:gap-6">
        {/* Left column: ambient window strip -> primary focus pane -> supporting panes */}
        <div className="flex min-w-0 flex-col gap-4 xl:gap-5">
          {windowState === "before" && (
            <>
              <UpcomingPane
                competition={competition}
                summary={summary}
                canWrite={canWrite}
                busy={busy}
                onOpenSubmissions={openSubmissionsNow}
              />
              {hasRounds && <JudgingPane competition={competition} summary={summary} now={now} />}
              {showShare && <SharePane competition={competition} />}
            </>
          )}

          {windowState === "live" && (
            <>
              <EventWindowStrip
                competition={competition}
                summary={summary}
                now={now}
                canWrite={canWrite}
                busy={busy}
                onExtendBy15={extendBy15}
                onRequestClose={() => setConfirm({ kind: "close-event" })}
                onRequestReopen={() => setConfirm({ kind: "reopen-event" })}
              />

              {order === "separately" ? (
                <RunOfShowPane
                  competition={competition}
                  summary={summary}
                  now={now}
                  canWrite={canWrite}
                  busy={busy}
                  onOpenTopic={openTopicNow}
                  onRequestCloseTopic={(topic) => setConfirm({ kind: "close-topic", topic })}
                />
              ) : summary.registered === 0 ? (
                <WaitingForRegistrationsPane />
              ) : isSingleTopic ? (
                <SingleTopicProgressPane competition={competition} summary={summary} />
              ) : (
                <ParticipationPane competition={competition} summary={summary} />
              )}

              {showTopicsCoverage && <TopicsCoveragePane competition={competition} summary={summary} />}

              {hasRounds && <JudgingPane competition={competition} summary={summary} now={now} />}

              {showShare && <SharePane competition={competition} />}
              {!showShare && showLatest && (
                <LatestSubmissionsPane
                  competition={competition}
                  summary={summary}
                  now={now}
                  showStripe={!isSingleTopic}
                />
              )}
            </>
          )}

          {windowState === "closed" && (
            <>
              {hasRounds ? (
                <>
                  <EventWindowStrip
                    competition={competition}
                    summary={summary}
                    now={now}
                    canWrite={canWrite}
                    busy={busy}
                    onExtendBy15={extendBy15}
                    onRequestClose={() => setConfirm({ kind: "close-event" })}
                    onRequestReopen={() => setConfirm({ kind: "reopen-event" })}
                  />
                  <JudgingPane competition={competition} summary={summary} now={now} featured />
                </>
              ) : (
                <ClosedSummaryPane
                  competition={competition}
                  summary={summary}
                  isSingleTopic={isSingleTopic}
                  canWrite={canWrite}
                  busy={busy}
                  onRequestReopen={() => setConfirm({ kind: "reopen-event" })}
                />
              )}

              {showTopicsCoverage && <TopicsCoveragePane competition={competition} summary={summary} />}
            </>
          )}
        </div>

        {/* Right sticky Timeline & Inspector rail */}
        <EventTimelineRail
          competition={competition}
          summary={summary}
          classes={classes}
          divisions={divisions}
          now={now}
        />
      </div>

      <ConfirmDialog
        open={confirm !== undefined}
        onOpenChange={(open) => !open && setConfirm(undefined)}
        title={confirmTitle(confirm)}
        description={confirmDescription(confirm, competition)}
        action={confirmActionLabel(confirm)}
        variant={confirm?.kind === "open-early" || confirm?.kind === "reopen-event" ? "solid" : "destructive"}
        failure="Couldn't update the event. Try again."
        onConfirm={async () => {
          if (!confirm) {
            return;
          }

          if (confirm.kind === "open-early") {
            await updateCompetition.mutateAsync({ opens_at: new Date().toISOString() });
            toast.success("Submissions opened");
          } else if (confirm.kind === "close-event") {
            await updateCompetition.mutateAsync({ closes_at: new Date().toISOString() });
            toast.success("Submissions closed");
          } else if (confirm.kind === "reopen-event") {
            await updateCompetition.mutateAsync({ closes_at: null });
            toast.success("Submissions reopened");
          } else {
            await updateTopic.mutateAsync({ id: confirm.topic.id, closes_at: new Date().toISOString() });
            toast.success(`Closed ${position(confirm.topic.position)} ${confirm.topic.name}`);
          }
        }}
      />
    </>
  );
}

function confirmTitle(confirm: ConfirmAction | undefined) {
  if (!confirm) {
    return "";
  }

  if (confirm.kind === "open-early") {
    return "Open submissions now?";
  }

  if (confirm.kind === "close-event") {
    return "Close submissions now?";
  }

  if (confirm.kind === "reopen-event") {
    return "Reopen submissions?";
  }

  return `Close ${position(confirm.topic.position)} ${confirm.topic.name}?`;
}

function confirmDescription(confirm: ConfirmAction | undefined, competition: Competition) {
  if (!confirm) {
    return "";
  }

  if (confirm.kind === "open-early") {
    return competition.opens_at
      ? `Scheduled for ${formatIn(competition.opens_at, competition.time_zone)}. Opening now lets participants start uploading right away and locks the topic structure.`
      : "Opening lets participants start uploading right away and locks the topic structure.";
  }

  if (confirm.kind === "close-event") {
    return "Participants will no longer be able to upload or replace photos. You can reopen submissions later if needed.";
  }

  if (confirm.kind === "reopen-event") {
    return "Removes the closing time so participants can upload again until you close submissions or set a new deadline.";
  }

  return "Participants will no longer be able to upload or replace photos for this topic.";
}

function confirmActionLabel(confirm: ConfirmAction | undefined) {
  if (!confirm) {
    return "Confirm";
  }

  if (confirm.kind === "open-early") {
    return "Open submissions";
  }

  if (confirm.kind === "close-event") {
    return "Close submissions";
  }

  if (confirm.kind === "reopen-event") {
    return "Reopen submissions";
  }

  return "Close topic";
}

function SegmentedBar({ done, total, maxSegments = 24 }: { done: number; total: number; maxSegments?: number }) {
  const { segments, filled } = segmentFill(done, total, maxSegments);
  const complete = total > 0 && done >= total;

  return (
    <ol aria-hidden className="flex gap-1">
      {Array.from({ length: segments }, (_, index) => (
        <li
          key={index}
          className={`h-1 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-300 ${
            index < filled ? (complete ? "bg-leaf" : "bg-foreground") : "bg-foreground/10"
          }`}
        />
      ))}
    </ol>
  );
}

function SegmentedStatusBar({ summary }: { summary: OverviewSummary }) {
  const { segments, finished, working } = segmentStatusCounts({
    finished: summary.finished,
    working: summary.working,
    rest: summary.notStarted + summary.notRegistered,
  });

  return (
    <ol aria-hidden className="flex gap-1">
      {Array.from({ length: segments }, (_, index) => {
        const tone = index < finished ? "bg-leaf" : index < finished + working ? "bg-blue-hour" : "bg-foreground/10";

        return (
          <li
            key={index}
            className={`h-1.5 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-300 ${tone}`}
          />
        );
      })}
    </ol>
  );
}

// Quiet ambient strip for event-level window status and rare controls, visually subordinate to the main work pane.
function EventWindowStrip({
  competition,
  summary,
  now,
  canWrite,
  busy,
  onExtendBy15,
  onRequestClose,
  onRequestReopen,
}: {
  competition: Competition;
  summary: OverviewSummary;
  now: Date;
  canWrite: boolean;
  busy: boolean;
  onExtendBy15: () => void;
  onRequestClose: () => void;
  onRequestReopen: () => void;
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const closeInfo = closingCopy(competition.closes_at, competition.time_zone, now);

  if (summary.windowState === "live") {
    const timing = closeInfo.detail ? `${closeInfo.short} · ${closeInfo.detail}` : closeInfo.short;

    return (
      <div className={`${quietPane} flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-5`}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <StatusPill tone="live">Live</StatusPill>
          <span className="font-mono text-xs text-muted-foreground">{timing}</span>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {canWrite && competition.closes_at && (
            <Button
              data-variant="ghost"
              className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              disabled={busy}
              onClick={onExtendBy15}
            >
              <IconClock aria-hidden size={14} />
              +15 min
            </Button>
          )}
          {canWrite && (
            <Button
              data-variant="ghost"
              className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              disabled={busy}
              onClick={onRequestClose}
            >
              <IconPlayerStop aria-hidden size={14} />
              Close submissions
            </Button>
          )}
          <EventOverflowMenu
            competition={competition}
            windowState={summary.windowState}
            canWrite={canWrite}
            onRequestReopen={onRequestReopen}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={`${quietPane} flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-5`}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <StatusPill tone="closed">Submissions closed</StatusPill>
        <span className="font-mono text-xs text-muted-foreground">
          {plural(summary.totalPhotos, "photo")} · {plural(summary.registered, "participant")}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Link
          to="/dashboard/$organizationId/events/$competitionId/participants"
          params={params}
          className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs text-muted-foreground no-underline hover:bg-muted hover:text-foreground"
        >
          Participants <IconChevronRight aria-hidden size={13} />
        </Link>
        <EventOverflowMenu
          competition={competition}
          windowState={summary.windowState}
          canWrite={canWrite}
          onRequestReopen={onRequestReopen}
        />
      </div>
    </div>
  );
}

function UpcomingPane({
  competition,
  summary,
  canWrite,
  busy,
  onOpenSubmissions,
}: {
  competition: Competition;
  summary: OverviewSummary;
  canWrite: boolean;
  busy: boolean;
  onOpenSubmissions: () => void;
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const invitedTotal = summary.registered + summary.notRegistered;
  const isScheduled = competition.opens_at !== null;
  const hasRoster = summary.notRegistered > 0;

  return (
    <section className={`${pane} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 px-6 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <StatusPill tone="upcoming">Upcoming</StatusPill>
          {competition.opens_at && (
            <span className="font-mono text-xs text-muted-foreground">
              {formatIn(competition.opens_at, competition.time_zone)} · {zoneName(competition.time_zone)}
            </span>
          )}
        </div>
        <EventOverflowMenu
          competition={competition}
          windowState={summary.windowState}
          canWrite={canWrite}
          onRequestReopen={() => undefined}
        />
      </div>

      <div className="flex flex-col gap-5 p-6">
        <div className="flex flex-col gap-1.5">
          <h2 className="text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.03em]">
            {competition.opens_at
              ? `Opens ${formatDistanceToNow(new Date(competition.opens_at), { addSuffix: true })}`
              : "Ready to open by hand"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {hasRoster ? (
              <>
                <Counter value={summary.registered} /> of <Counter value={invitedTotal} /> checked in (
                <Counter value={summary.notRegistered} /> waiting).
              </>
            ) : summary.registered > 0 ? (
              <>
                <Counter value={summary.registered} /> {summary.registered === 1 ? "person has" : "people have"}{" "}
                registered.
              </>
            ) : (
              "No one has registered yet. Share the link below so participants can sign up."
            )}
          </p>
        </div>

        {hasRoster && <SegmentedBar done={summary.registered} total={invitedTotal} />}

        <div className="flex flex-wrap items-center gap-2">
          {!isScheduled && canWrite && (
            <Button data-variant="solid" disabled={busy} onClick={onOpenSubmissions}>
              <IconPlayerPlay aria-hidden size={15} />
              Open submissions
            </Button>
          )}
          <Button
            className="no-underline"
            render={<Link to="/dashboard/$organizationId/events/$competitionId/settings" params={params} />}
          >
            {isScheduled ? "Change schedule" : "Set schedule"}
          </Button>
          {isScheduled && canWrite && (
            <Button data-variant="outline" disabled={busy} onClick={onOpenSubmissions}>
              <IconPlayerPlay aria-hidden size={15} />
              Open submissions
            </Button>
          )}
          {invitedTotal > 0 && (
            <Button
              data-variant="ghost"
              className="text-muted-foreground no-underline hover:text-foreground"
              render={<Link to="/dashboard/$organizationId/events/$competitionId/participants" params={params} />}
            >
              View participants
              <IconChevronRight aria-hidden size={15} />
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

function WaitingForRegistrationsPane() {
  return (
    <section className={`${pane} flex flex-col gap-1.5 p-6`}>
      <h2 className="text-[1.625rem] leading-[1.15] font-semibold tracking-[-0.03em]">Submissions are open</h2>
      <p className="text-sm text-muted-foreground">
        No one has registered yet. Registrations and uploads show up here as soon as people join.
      </p>
    </section>
  );
}

function SingleTopicProgressPane({ competition, summary }: { competition: Competition; summary: OverviewSummary }) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const topic = summary.topicProgress[0];
  const topicLabel = topic && topic.topic.name.trim().toLowerCase() !== "open" ? topic.topic.name : null;

  return (
    <section className={`${pane} flex flex-col gap-4 p-6`}>
      <div className="flex flex-col gap-1">
        {topicLabel && <span className="text-xs font-medium text-muted-foreground">{topicLabel}</span>}
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.03em] tabular-nums">
            <Counter value={summary.finished} /> of <Counter value={summary.registered} /> submitted
          </h2>
          <span className="font-mono text-sm tabular-nums text-muted-foreground">{summary.finishPct}%</span>
        </div>
      </div>

      <SegmentedBar done={summary.finished} total={summary.registered} />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
        <Link
          to="/dashboard/$organizationId/events/$competitionId/participants"
          params={params}
          search={{ status: "finished" }}
          className="inline-flex items-center gap-1.5 text-foreground no-underline hover:underline"
        >
          <span
            aria-hidden
            className={`size-1.5 rounded-full ${summary.finishPct === 100 ? "bg-leaf" : "bg-foreground"}`}
          />
          <span className="font-mono tabular-nums">{summary.finished}</span> submitted
        </Link>
        {summary.notStarted > 0 && (
          <Link
            to="/dashboard/$organizationId/events/$competitionId/participants"
            params={params}
            search={{ status: "not_started" }}
            className="inline-flex items-center gap-1.5 text-muted-foreground no-underline hover:text-foreground"
          >
            <span aria-hidden className="size-1.5 rounded-full bg-muted-foreground/35" />
            <span className="font-mono tabular-nums">{summary.notStarted}</span> not started
          </Link>
        )}
        {summary.notRegistered > 0 && (
          <Link
            to="/dashboard/$organizationId/events/$competitionId/participants"
            params={params}
            search={{ status: "not_registered" }}
            className="inline-flex items-center gap-1.5 text-muted-foreground no-underline hover:text-foreground"
          >
            <span className="font-mono tabular-nums">{summary.notRegistered}</span> waiting to check in
          </Link>
        )}
      </div>
    </section>
  );
}

function ParticipationPane({ competition, summary }: { competition: Competition; summary: OverviewSummary }) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  return (
    <section className={`${pane} flex flex-col gap-4 p-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.03em] tabular-nums">
            <Counter value={summary.finished} /> of <Counter value={summary.registered} /> finished
          </h2>
          {summary.order === "sequence" && competition.minutes_per_topic && (
            <span className="font-mono text-xs text-muted-foreground">
              {duration(competition.minutes_per_topic)} per topic
            </span>
          )}
        </div>
        <span className="font-mono text-sm tabular-nums text-muted-foreground">{summary.finishPct}%</span>
      </div>

      <SegmentedStatusBar summary={summary} />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
        <Link
          to="/dashboard/$organizationId/events/$competitionId/participants"
          params={params}
          search={{ status: "finished" }}
          className="inline-flex items-center gap-1.5 text-foreground no-underline hover:underline"
        >
          <span aria-hidden className="size-1.5 rounded-full bg-leaf" />
          <span className="font-mono tabular-nums">{summary.finished}</span> finished
        </Link>
        <Link
          to="/dashboard/$organizationId/events/$competitionId/participants"
          params={params}
          search={{ status: "working" }}
          className="inline-flex items-center gap-1.5 text-foreground no-underline hover:underline"
        >
          <span aria-hidden className="size-1.5 rounded-full bg-blue-hour" />
          <span className="font-mono tabular-nums">{summary.working}</span>{" "}
          {summary.order === "sequence" ? "in progress" : "shooting"}
        </Link>
        {summary.notStarted > 0 && (
          <Link
            to="/dashboard/$organizationId/events/$competitionId/participants"
            params={params}
            search={{ status: "not_started" }}
            className="inline-flex items-center gap-1.5 text-muted-foreground no-underline hover:text-foreground"
          >
            <span aria-hidden className="size-1.5 rounded-full bg-muted-foreground/35" />
            <span className="font-mono tabular-nums">{summary.notStarted}</span> not started
          </Link>
        )}
        {summary.notRegistered > 0 && (
          <Link
            to="/dashboard/$organizationId/events/$competitionId/participants"
            params={params}
            search={{ status: "not_registered" }}
            className="inline-flex items-center gap-1.5 text-muted-foreground no-underline hover:text-foreground"
          >
            <span className="font-mono tabular-nums">{summary.notRegistered}</span> waiting to check in
          </Link>
        )}
      </div>
    </section>
  );
}

// Unified run-of-show for scheduled/by-hand topic drops (e.g. By Camera): active topic(s) spotlighted in place
// between closed and upcoming topics so the full arc of the event stays visible in one pane.
function RunOfShowPane({
  competition,
  summary,
  now,
  canWrite,
  busy,
  onOpenTopic,
  onRequestCloseTopic,
}: {
  competition: Competition;
  summary: OverviewSummary;
  now: Date;
  canWrite: boolean;
  busy: boolean;
  onOpenTopic: (topic: Topic) => void;
  onRequestCloseTopic: (topic: Topic) => void;
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const topics = summary.topicProgress;
  const closedCount = topics.filter((entry) => entry.timing.state === "closed").length;
  const noneOpen = summary.openTopics.length === 0;
  const nextId = summary.nextHeldTopic?.topic.id;

  // Keep long schedules scannable by collapsing earlier closed topics when there are more than 8 topics.
  let collapsedEarlier: ReadonlyArray<TopicProgress> = [];
  let visible = topics;

  if (topics.length > 8) {
    const firstNonClosed = topics.findIndex((entry) => entry.timing.state !== "closed");
    const splitAt = firstNonClosed === -1 ? Math.max(0, topics.length - 2) : Math.max(0, firstNonClosed - 1);

    if (splitAt >= 2) {
      collapsedEarlier = topics.slice(0, splitAt);
      visible = topics.slice(splitAt);
    }
  }

  const collapsedPhotos = collapsedEarlier.reduce((sum, entry) => sum + entry.done, 0);

  return (
    <section className={`${pane} overflow-hidden`}>
      <div className="flex items-center justify-between gap-3 px-6 py-3.5">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-sm font-semibold tracking-[-0.01em]">Run of show</h2>
          <span className="font-mono text-xs text-muted-foreground">
            {closedCount} of {topics.length} done
          </span>
        </div>
        <Link
          to="/dashboard/$organizationId/events/$competitionId/topics"
          params={params}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground no-underline hover:text-foreground"
        >
          All {topics.length} topics <IconChevronRight aria-hidden size={14} />
        </Link>
      </div>

      <ol className="divide-y divide-border/70 border-t border-border/70">
        {collapsedEarlier.length > 0 && (
          <li>
            <Link
              to="/dashboard/$organizationId/events/$competitionId/topics"
              params={params}
              className="flex items-center gap-3 bg-muted/25 px-6 py-2.5 text-xs text-muted-foreground no-underline hover:text-foreground"
            >
              <IconCheck aria-hidden size={13} className="shrink-0 opacity-65" />
              <span className="flex-1">{plural(collapsedEarlier.length, "earlier topic")} closed</span>
              <span className="font-mono tabular-nums">{plural(collapsedPhotos, "photo")}</span>
            </Link>
          </li>
        )}

        {visible.map((entry) => {
          const isOpen = entry.timing.state === "open";
          const isClosed = entry.timing.state === "closed";
          const isNext = entry.topic.id === nextId;
          const spotlightNext = noneOpen && isNext;

          if (isOpen) {
            const topicClose = entry.topic.closes_at
              ? closingCopy(entry.topic.closes_at, competition.time_zone, now)
              : null;

            return (
              <li key={entry.topic.id} className="flex flex-col gap-3.5 bg-safelight/[0.03] px-6 py-5">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <span aria-hidden className="grid size-4 shrink-0 place-items-center">
                      <span data-live className="size-2 rounded-full bg-safelight" />
                    </span>
                    <span className="font-mono text-sm text-muted-foreground">{position(entry.topic.position)}</span>
                    <span className="truncate text-[1.5rem] leading-[1.15] font-semibold tracking-[-0.025em]">
                      {entry.topic.name}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono text-base font-medium tabular-nums">
                      <Counter value={entry.done} />
                      <span className="text-muted-foreground">/{entry.eligible}</span>
                    </span>
                    {canWrite && (
                      <Button
                        className="h-8 px-3 text-xs"
                        disabled={busy}
                        onClick={() => onRequestCloseTopic(entry.topic)}
                      >
                        <IconPlayerStop aria-hidden size={14} />
                        Close topic
                      </Button>
                    )}
                  </div>
                </div>

                <SegmentedBar done={entry.done} total={entry.eligible} />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-mono">
                    {topicClose
                      ? topicClose.detail
                        ? `${topicClose.short} · ${topicClose.detail}`
                        : topicClose.short
                      : "Open until you close it"}
                  </span>
                  {summary.registered === 0 && <span>Waiting for participants to register</span>}
                </div>
              </li>
            );
          }

          if (spotlightNext) {
            return (
              <li key={entry.topic.id} className="flex flex-col gap-3 px-6 py-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-xs font-medium text-muted-foreground">Next up</span>
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono text-sm text-muted-foreground">{position(entry.topic.position)}</span>
                      <span className="text-[1.375rem] leading-[1.2] font-semibold tracking-[-0.025em]">
                        {entry.topic.name}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {entry.topic.opens_at
                        ? `Scheduled for ${formatIn(entry.topic.opens_at, competition.time_zone)}`
                        : "Opens by hand"}
                    </p>
                  </div>
                  {canWrite && (
                    <Button data-variant="solid" disabled={busy} onClick={() => onOpenTopic(entry.topic)}>
                      <IconPlayerPlay aria-hidden size={15} />
                      Open {position(entry.topic.position)} now
                    </Button>
                  )}
                </div>
              </li>
            );
          }

          if (isClosed) {
            return (
              <li key={entry.topic.id} className="flex items-center gap-3 px-6 py-2.5 text-sm text-muted-foreground">
                <span aria-hidden className="grid size-4 shrink-0 place-items-center">
                  <IconCheck size={13} stroke={2.25} className="text-muted-foreground/70" />
                </span>
                <span className="font-mono text-xs">{position(entry.topic.position)}</span>
                <span className="min-w-0 flex-1 truncate">{entry.topic.name}</span>
                <span className="shrink-0 font-mono text-xs tabular-nums">
                  {entry.done}/{entry.eligible}
                </span>
              </li>
            );
          }

          return (
            <li key={entry.topic.id} className="flex items-center gap-3 px-6 py-3 text-sm">
              <span aria-hidden className="grid size-4 shrink-0 place-items-center">
                <span className="size-1.5 rounded-full border border-muted-foreground/50" />
              </span>
              <span className="font-mono text-xs text-muted-foreground">{position(entry.topic.position)}</span>
              <span className={`min-w-0 flex-1 truncate ${isNext ? "font-medium" : "text-muted-foreground"}`}>
                {entry.topic.name}
              </span>
              <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                {entry.topic.opens_at ? clock(entry.topic.opens_at, competition.time_zone) : "By hand"}
              </span>
              {canWrite && entry.timing.held && isNext && (
                <Button className="h-7 px-2.5 text-xs" disabled={busy} onClick={() => onOpenTopic(entry.topic)}>
                  Open now
                </Button>
              )}
              {canWrite && entry.timing.held && !isNext && (
                <Button
                  data-variant="ghost"
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                  disabled={busy}
                  onClick={() => onOpenTopic(entry.topic)}
                >
                  Open
                </Button>
              )}
            </li>
          );
        })}
      </ol>

      {noneOpen && !summary.nextHeldTopic && (
        <div className="border-t border-border/70 bg-muted/25 px-6 py-3.5 text-xs text-muted-foreground">
          All {topics.length} topics have closed. Close submissions above when you are ready to wrap up.
        </div>
      )}
    </section>
  );
}

function ClosedSummaryPane({
  competition,
  summary,
  isSingleTopic,
  canWrite,
  busy,
  onRequestReopen,
}: {
  competition: Competition;
  summary: OverviewSummary;
  isSingleTopic: boolean;
  canWrite: boolean;
  busy: boolean;
  onRequestReopen: () => void;
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  return (
    <section className={`${pane} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 px-6 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <StatusPill tone="closed">Submissions closed</StatusPill>
          {competition.closes_at && (
            <span className="font-mono text-xs text-muted-foreground">
              Closed {formatDistanceToNow(new Date(competition.closes_at), { addSuffix: true })}
            </span>
          )}
        </div>
        <EventOverflowMenu
          competition={competition}
          windowState={summary.windowState}
          canWrite={canWrite}
          onRequestReopen={onRequestReopen}
        />
      </div>

      {summary.totalPhotos === 0 ? (
        <div className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-1.5">
            <h2 className="text-[1.625rem] leading-[1.15] font-semibold tracking-[-0.03em]">
              No photos were submitted
            </h2>
            <p className="text-sm text-muted-foreground">
              Submissions closed with zero uploads. Reopen submissions or adjust the event dates in Settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <Button data-variant="solid" disabled={busy} onClick={onRequestReopen}>
                Reopen submissions
              </Button>
            )}
            <Button
              className="no-underline"
              render={<Link to="/dashboard/$organizationId/events/$competitionId/settings" params={params} />}
            >
              Settings
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-1.5">
            <h2 className="text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.03em]">
              {plural(summary.totalPhotos, "photo")} from {plural(summary.registered, "participant")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {isSingleTopic
                ? `${summary.finished} of ${summary.registered} registered submitted.`
                : `${summary.finishPct}% finished all topics.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              data-variant="solid"
              className="no-underline"
              render={<Link to="/dashboard/$organizationId/events/$competitionId/judging" params={params} />}
            >
              <IconTrophy aria-hidden size={15} />
              Set up judging
            </Button>
            <Button
              className="no-underline"
              render={<Link to="/dashboard/$organizationId/events/$competitionId/participants" params={params} />}
            >
              Review participants
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

// Independent judging pane: appears whenever rounds exist (including live peer voting) and promotes to hero after close.
function JudgingPane({
  competition,
  summary,
  now,
  featured = false,
}: {
  competition: Competition;
  summary: OverviewSummary;
  now: Date;
  featured?: boolean;
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const hasOpen = summary.openRounds.length > 0;
  const hasDraft = summary.draftRounds.length > 0;
  const isComplete = !hasOpen && !hasDraft && summary.closedRounds.length > 0 && summary.windowState === "closed";

  const pill: { label: string; tone: StatusTone } = hasOpen
    ? { label: "Judging open", tone: "live" }
    : isComplete
      ? { label: "Complete", tone: "success" }
      : { label: hasDraft ? "Judging ready" : "Judging", tone: "upcoming" };

  const activeList = hasOpen ? summary.openRounds : hasDraft ? summary.draftRounds : summary.closedRounds;
  const visible = activeList.slice(0, featured ? 5 : 3);
  const otherParts: Array<string> = [];

  if (activeList.length > visible.length) {
    const label = hasOpen ? "open" : hasDraft ? "draft" : "closed";
    otherParts.push(`${activeList.length - visible.length} more ${label}`);
  }

  if (hasOpen && hasDraft) {
    otherParts.push(`${summary.draftRounds.length} draft`);
  }

  if ((hasOpen || hasDraft) && summary.closedRounds.length > 0) {
    otherParts.push(`${summary.closedRounds.length} closed`);
  }

  return (
    <section className={`${pane} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 px-6 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          {featured ? (
            <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
          ) : (
            <h2 className="text-sm font-semibold tracking-[-0.01em]">Judging</h2>
          )}
          <span className="font-mono text-xs text-muted-foreground">
            {hasOpen
              ? plural(summary.openRounds.length, "active round")
              : hasDraft
                ? `${plural(summary.draftRounds.length, "draft round")} ready`
                : plural(summary.closedRounds.length, "completed round")}
          </span>
        </div>
        <Link
          to="/dashboard/$organizationId/events/$competitionId/judging"
          params={params}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground no-underline hover:text-foreground"
        >
          All rounds <IconChevronRight aria-hidden size={14} />
        </Link>
      </div>

      {isComplete && featured && (
        <div className="flex flex-col gap-1 border-b border-border/70 p-6">
          <h2 className="text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.03em]">Judging is done</h2>
          <p className="text-sm text-muted-foreground">
            {plural(summary.totalPhotos, "photo")} · {plural(summary.registered, "participant")} ·{" "}
            {plural(summary.closedRounds.length, "completed round")}.
          </p>
        </div>
      )}

      <ul className="divide-y divide-border/70">
        {visible.map((round) => {
          const roundClose = closingCopy(round.closes_at, competition.time_zone, now);

          return (
            <li key={round.id}>
              <Link
                to="/dashboard/$organizationId/events/$competitionId/judging/$roundId"
                params={{ ...params, roundId: round.id }}
                className="flex items-center gap-4 px-6 py-3.5 no-underline transition-colors hover:bg-muted/35"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium">{round.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {voterLabels[round.voters]} · {describeRules(round.rules)}
                    {round.entries > 0 ? ` · ${plural(round.entries, "photo")}` : ""}
                  </span>
                </div>
                {hasOpen ? (
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="font-mono text-sm font-medium tabular-nums">
                      <Counter value={round.voted} /> voted
                    </span>
                    {round.closes_at && (
                      <span className="font-mono text-[11px] text-muted-foreground">{roundClose.short}</span>
                    )}
                  </div>
                ) : hasDraft ? (
                  <span className="shrink-0 text-xs text-muted-foreground">Open</span>
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">Results</span>
                )}
                <IconChevronRight aria-hidden size={15} className="shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>

      {otherParts.length > 0 && (
        <Link
          to="/dashboard/$organizationId/events/$competitionId/judging"
          params={params}
          className="flex items-center justify-between border-t border-border/70 bg-muted/25 px-6 py-2.5 text-xs text-muted-foreground no-underline hover:text-foreground"
        >
          <span>{otherParts.join(" · ")}</span>
          <span className="inline-flex items-center gap-1">
            View all <IconChevronRight aria-hidden size={13} />
          </span>
        </Link>
      )}
    </section>
  );
}

function EventOverflowMenu({
  competition,
  windowState,
  canWrite,
  onRequestReopen,
}: {
  competition: Competition;
  windowState: WindowState;
  canWrite: boolean;
  onRequestReopen: () => void;
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  return (
    <Menu>
      <MenuTrigger data-variant="ghost" aria-label="More event actions" className="size-7 p-0 text-muted-foreground">
        <IconDots aria-hidden size={16} />
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem
          onSelect={() => {
            tryAsGuest(competition.id);
            window.open(`/e/${competition.slug}`, "_blank", "noopener,noreferrer");
          }}
        >
          Try as a guest
        </MenuItem>
        {canWrite && windowState === "closed" && <MenuItem onSelect={onRequestReopen}>Reopen submissions</MenuItem>}
        <MenuSeparator />
        <MenuItem
          render={
            <Link
              to="/dashboard/$organizationId/events/$competitionId/settings"
              params={params}
              className="no-underline"
            />
          }
        >
          Settings &amp; schedule
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

function TopicsCoveragePane({ competition, summary }: { competition: Competition; summary: OverviewSummary }) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const topics = summary.topicProgress;
  const isSequence = summary.order === "sequence";

  if (topics.length <= 5) {
    return (
      <Link
        to="/dashboard/$organizationId/events/$competitionId/topics"
        params={params}
        className={`group ${pane} ${pressablePane} flex flex-col gap-3.5 p-6 no-underline`}
      >
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              {isSequence ? "Sequence progress" : "Topics"}
            </h2>
            <span className="font-mono text-xs text-muted-foreground">
              <Counter value={summary.totalPhotos} />/{summary.expectedPhotos} photos
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground group-hover:text-foreground">
            Manage <IconChevronRight aria-hidden size={14} />
          </span>
        </div>
        <ol className="flex flex-col gap-2.5">
          {topics.map((entry) => {
            const complete = entry.eligible > 0 && entry.done >= entry.eligible;

            return (
              <li key={entry.topic.id} className="flex items-center gap-3 text-sm">
                <span className="w-5 shrink-0 font-mono text-xs text-muted-foreground">
                  {position(entry.topic.position)}
                </span>
                <span className="min-w-0 flex-1 truncate">{entry.topic.name}</span>
                <span aria-hidden className="h-1.5 w-32 shrink-0 overflow-hidden rounded-full bg-muted">
                  <span
                    className={`block h-full rounded-full ${complete ? "bg-leaf" : "bg-foreground/75"}`}
                    style={{ width: `${entry.pct}%` }}
                  />
                </span>
                <span className="w-16 shrink-0 text-end font-mono text-xs tabular-nums text-muted-foreground">
                  {entry.done}/{entry.eligible}
                </span>
              </li>
            );
          })}
        </ol>
      </Link>
    );
  }

  return (
    <Link
      to="/dashboard/$organizationId/events/$competitionId/topics"
      params={params}
      className={`group ${pane} ${pressablePane} flex flex-col gap-3.5 p-6 no-underline`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
            {isSequence ? "Sequence progress" : "Topics"}
          </h2>
          <span className="font-mono text-xs text-muted-foreground">
            <Counter value={summary.totalPhotos} />/{summary.expectedPhotos} photos
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground group-hover:text-foreground">
          All {topics.length} <IconChevronRight aria-hidden size={14} />
        </span>
      </div>

      <div aria-hidden className="flex items-end gap-1.5">
        {topics.map((entry) => {
          const complete = entry.eligible > 0 && entry.done >= entry.eligible;
          const barHeight = entry.done === 0 ? 6 : Math.max(14, entry.pct);

          return (
            <div
              key={entry.topic.id}
              title={`${position(entry.topic.position)} ${entry.topic.name} · ${entry.done}/${entry.eligible} (${entry.pct}%)`}
              className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
            >
              <span className="flex h-12 w-full items-end rounded-md bg-muted/65">
                <span
                  className={`w-full rounded-md transition-[height] duration-300 ${
                    complete ? "bg-leaf" : entry.done === 0 ? "bg-muted-foreground/20" : "bg-foreground/75"
                  }`}
                  style={{ height: `${barHeight}%` }}
                />
              </span>
              {topics.length <= 24 && (
                <span
                  className={`font-mono text-[10px] leading-none tabular-nums max-md:hidden ${
                    entry.done > 0 ? "text-foreground" : "text-muted-foreground/55"
                  }`}
                >
                  {position(entry.topic.position)}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {!isSequence && summary.slowestTopic ? (
        <p className="text-xs text-muted-foreground">
          Lowest right now:{" "}
          <span className="font-mono text-foreground">{position(summary.slowestTopic.topic.position)}</span>{" "}
          <span className="text-foreground">{summary.slowestTopic.topic.name}</span>{" "}
          <span className="font-mono">
            ({summary.slowestTopic.done}/{summary.slowestTopic.eligible})
          </span>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {summary.topicsWithUploads === topics.length
            ? isSequence
              ? "Every topic has been reached."
              : "Every topic has uploads."
            : `${summary.topicsWithUploads} of ${topics.length} topics ${isSequence ? "reached" : "with uploads"}.`}
        </p>
      )}
    </Link>
  );
}

function SharePane({ competition }: { competition: Competition }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useBrowserValue(() => window.location.origin, "");
  const path = `/e/${competition.slug}`;

  useEffect(
    () => () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied(true);
      toast.success("Event link copied");

      if (timer.current !== null) {
        clearTimeout(timer.current);
      }

      timer.current = setTimeout(() => {
        timer.current = null;
        setCopied(false);
      }, 1500);
    } catch {
      toast.error("Couldn't copy the event link.");
    }
  };

  return (
    <section className={`${pane} flex flex-col gap-4 p-6`}>
      <h2 className="text-sm font-semibold tracking-[-0.01em]">Share event</h2>
      <div className="flex flex-wrap items-center gap-5">
        <div className="grid size-24 shrink-0 place-items-center rounded-xl border border-border/80 bg-white p-1.5">
          {origin && <QRCodeSVG value={origin + path} size={84} marginSize={0} title="Event page QR code" />}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <a
            href={path}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-xs wrap-anywhere text-muted-foreground"
          >
            {origin.replace(/^https?:\/\//, "")}
            {path}
          </a>
          <div className="flex flex-wrap gap-2 pt-0.5">
            <Button className="h-7 px-2.5 text-xs" onClick={() => void copy()}>
              {copied ? <IconCheck aria-hidden size={13} /> : <IconCopy aria-hidden size={13} />}
              {copied ? "Copied" : "Copy link"}
            </Button>
            <Button
              className="h-7 px-2.5 text-xs no-underline"
              title="Open the event page as a participant would, without your account"
              render={
                <a
                  href={path}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => tryAsGuest(competition.id)}
                  onAuxClick={(e) => e.button === 1 && tryAsGuest(competition.id)}
                />
              }
            >
              Try as guest
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function LatestSubmissionsPane({
  competition,
  summary,
  now,
  showStripe,
}: {
  competition: Competition;
  summary: OverviewSummary;
  now: Date;
  showStripe: boolean;
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  return (
    <section className={`${pane} flex flex-col overflow-hidden`}>
      <div className="flex items-center justify-between px-6 py-3.5">
        <h2 className="text-sm font-semibold tracking-[-0.01em]">Latest submissions</h2>
        <Link
          to="/dashboard/$organizationId/events/$competitionId/participants"
          params={params}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground no-underline hover:text-foreground"
        >
          All {summary.registered} <IconChevronRight aria-hidden size={14} />
        </Link>
      </div>
      <ul className="divide-y divide-border/70 border-t border-border/70 text-sm">
        {summary.recent.map((person) => (
          <li key={person.id}>
            <Link
              to="/dashboard/$organizationId/events/$competitionId/participants/$participantId"
              params={{ ...params, participantId: person.id }}
              className="flex items-center gap-3 px-6 py-3 no-underline transition-colors hover:bg-muted/35"
            >
              <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                {formatReference(competition, person.reference)}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{fullName(person) || person.email}</span>
              {showStripe && (
                <span
                  aria-hidden
                  className="h-1 w-20 shrink-0 rounded-[1px] max-sm:hidden"
                  style={{ backgroundImage: topicStripe(person.topics) }}
                />
              )}
              <span className="shrink-0 text-end font-mono text-[11px] whitespace-nowrap tabular-nums text-muted-foreground">
                {person.last_submitted_at
                  ? formatDistanceStrict(new Date(person.last_submitted_at), now, { addSuffix: true })
                  : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

type SpineState = "done" | "now" | "later";

const spineMark: Record<SpineState, string> = {
  done: "bg-leaf text-white",
  now: "bg-blue-hour text-white",
  later: "border-[1.5px] border-dashed border-muted-foreground/50",
};

function SpineStep({
  title,
  state,
  liveDot,
  last,
  children,
}: {
  title: string;
  state: SpineState;
  liveDot?: boolean;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0">
      {!last && <span aria-hidden className="absolute top-6 bottom-1 left-[0.6rem] w-px bg-border" />}
      <span
        aria-hidden
        className={`mt-0.5 grid size-5 place-items-center rounded-full ${liveDot ? "bg-safelight text-white" : spineMark[state]}`}
      >
        {state === "done" && <IconCheck size={12} stroke={3} />}
        {state === "now" && <span className="size-1.5 rounded-full bg-white" />}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className={`text-sm font-medium ${state === "later" ? "text-muted-foreground" : ""}`}>{title}</span>
        <div className="text-xs text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

function EventTimelineRail({
  competition,
  summary,
  classes,
  divisions,
  now,
}: {
  competition: Competition;
  summary: OverviewSummary;
  classes: ReadonlyArray<Class>;
  divisions: ReadonlyArray<Division>;
  now: Date;
}) {
  const { stage, windowState, order } = summary;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const hasOpenRounds = summary.openRounds.length > 0;
  const hasGroups = classes.length > 0 || divisions.length > 0;
  const closeInfo = closingCopy(competition.closes_at, competition.time_zone, now);
  const topicsCount = summary.topicProgress.length;
  const totalParticipants = summary.registered + summary.notRegistered;

  const regState: SpineState =
    windowState === "before" || (windowState === "live" && summary.notRegistered > 0) ? "now" : "done";

  const subState: SpineState = windowState === "before" ? "later" : windowState === "live" ? "now" : "done";

  const judgeState: SpineState = hasOpenRounds
    ? "now"
    : windowState === "closed" && summary.draftRounds.length > 0
      ? "now"
      : stage === "after"
        ? "done"
        : "later";

  const resultsState: SpineState = stage === "after" ? "done" : "later";

  const groupsHeading =
    classes.length > 0 && divisions.length > 0 ? "Classes & divisions" : classes.length > 0 ? "Classes" : "Divisions";

  return (
    <aside className={`${quietPane} flex flex-col gap-6 p-6 lg:sticky lg:top-6`}>
      <section className="flex flex-col gap-4">
        <h2 className="text-xs font-medium text-muted-foreground">Event progress</h2>
        <ol className="flex flex-col">
          <SpineStep title={summary.notRegistered > 0 ? "Check-in" : "Registration"} state={regState}>
            {summary.notRegistered > 0 ? (
              <span>
                <Counter value={summary.registered} /> of <Counter value={totalParticipants} /> checked in
              </span>
            ) : summary.registered > 0 ? (
              <span>
                <Counter value={summary.registered} /> registered
              </span>
            ) : (
              <span>Open for sign-ups</span>
            )}
          </SpineStep>

          <SpineStep title="Submissions" state={subState} liveDot={windowState === "live"}>
            {windowState === "before" ? (
              <span>
                {competition.opens_at
                  ? `Opens ${formatIn(competition.opens_at, competition.time_zone)}`
                  : "Opens by hand"}
              </span>
            ) : windowState === "live" ? (
              <span>
                {closeInfo.short} · {plural(summary.totalPhotos, "photo")}
              </span>
            ) : (
              <span>
                {plural(summary.totalPhotos, "photo")} · {summary.finishPct}%{" "}
                {topicsCount <= 1 ? "submitted" : "finished"}
              </span>
            )}
          </SpineStep>

          <SpineStep title="Judging" state={judgeState} liveDot={hasOpenRounds}>
            {hasOpenRounds ? (
              <Link
                to="/dashboard/$organizationId/events/$competitionId/judging"
                params={params}
                className="text-foreground no-underline hover:underline"
              >
                {plural(summary.openRounds.length, "round")} open now
              </Link>
            ) : summary.draftRounds.length > 0 ? (
              <Link
                to="/dashboard/$organizationId/events/$competitionId/judging"
                params={params}
                className="text-foreground no-underline hover:underline"
              >
                {plural(summary.draftRounds.length, "round")} {windowState === "closed" ? "ready to open" : "prepared"}
              </Link>
            ) : stage === "after" ? (
              <span>{plural(summary.closedRounds.length, "round")} completed</span>
            ) : windowState === "closed" ? (
              <Link
                to="/dashboard/$organizationId/events/$competitionId/judging"
                params={params}
                className="text-foreground no-underline hover:underline"
              >
                Set up a round
              </Link>
            ) : (
              <span>Optional · after close</span>
            )}
          </SpineStep>

          <SpineStep title="Results" state={resultsState} last>
            {stage === "after" ? (
              <Link
                to="/dashboard/$organizationId/events/$competitionId/judging"
                params={params}
                className="text-foreground no-underline hover:underline"
              >
                {plural(summary.closedRounds.length, "round")} finalized
              </Link>
            ) : (
              <span>Once judging closes</span>
            )}
          </SpineStep>
        </ol>
      </section>

      {hasGroups && (
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium text-muted-foreground">{groupsHeading}</h2>
            <Link
              to="/dashboard/$organizationId/events/$competitionId/classes"
              params={params}
              className="inline-flex items-center gap-0.5 text-xs text-muted-foreground no-underline hover:text-foreground"
            >
              Manage <IconChevronRight aria-hidden size={13} />
            </Link>
          </div>
          <div className="flex flex-col gap-3.5 rounded-xl bg-card/80 px-4 py-3.5">
            {classes.length > 0 && (
              <RailGroupList
                heading={divisions.length > 0 ? "Classes" : undefined}
                items={classes}
                total={totalParticipants}
                competition={competition}
                filterKey="class_id"
              />
            )}
            {divisions.length > 0 && (
              <RailGroupList
                heading={classes.length > 0 ? "Divisions" : undefined}
                items={divisions}
                total={totalParticipants}
                competition={competition}
                filterKey="division_id"
              />
            )}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2.5">
        <h2 className="text-xs font-medium text-muted-foreground">Details</h2>
        <dl className="divide-y divide-dashed divide-foreground/12 rounded-xl bg-card/80 px-4 text-[13px]">
          <div className="flex items-baseline justify-between gap-3 py-2.5">
            <dt className="text-muted-foreground">Topics</dt>
            <dd className="text-end">{topicsSummaryLabel(topicsCount, order, competition.minutes_per_topic)}</dd>
          </div>
          {competition.reference_mode === "typed" && (
            <div className="flex items-baseline justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Numbers</dt>
              <dd className="text-end font-mono text-xs">
                Typed · {formatReference(competition, competition.reference_digits ? 42 : 142)}
              </dd>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3 py-2.5">
            <dt className="text-muted-foreground">Time zone</dt>
            <dd className="text-end">{zoneName(competition.time_zone)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-2.5">
            <dt className="text-muted-foreground">Opens</dt>
            <dd className="text-end font-mono text-xs">
              {competition.opens_at ? formatIn(competition.opens_at, competition.time_zone) : "By hand"}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-2.5">
            <dt className="text-muted-foreground">Closes</dt>
            <dd className="text-end font-mono text-xs">
              {competition.closes_at ? formatIn(competition.closes_at, competition.time_zone) : "No deadline"}
            </dd>
          </div>
        </dl>
      </section>
    </aside>
  );
}

function RailGroupList({
  heading,
  items,
  total,
  competition,
  filterKey,
}: {
  heading?: string;
  items: ReadonlyArray<{ id: string; name: string; participants: number }>;
  total: number;
  competition: Competition;
  filterKey: "class_id" | "division_id";
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const denominator = Math.max(1, total, ...items.map((item) => item.participants));

  return (
    <div className="flex flex-col gap-2">
      {heading && <h3 className="text-[11px] font-medium text-muted-foreground">{heading}</h3>}
      <ul className="flex flex-col gap-2">
        {items.map((item) => {
          const pct = Math.round((item.participants / denominator) * 100);

          return (
            <li key={item.id}>
              <Link
                to="/dashboard/$organizationId/events/$competitionId/participants"
                params={params}
                search={filterKey === "class_id" ? { class_id: item.id } : { division_id: item.id }}
                className="group flex items-center gap-2.5 text-[13px] no-underline"
              >
                <span className="min-w-0 flex-1 truncate text-foreground group-hover:underline">{item.name}</span>
                <span aria-hidden className="h-1 w-14 shrink-0 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-foreground/65"
                    style={{ width: item.participants > 0 ? `${Math.max(10, pct)}%` : "0%" }}
                  />
                </span>
                <span className="w-7 shrink-0 text-end font-mono text-xs tabular-nums text-muted-foreground">
                  <Counter value={item.participants} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
