import { queryOptions, useMutation, useSuspenseQueries } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { toast } from "@ui-sdk/react/toast";
import { classesQuery } from "@/api/classes.ts";
import { type Competition, updateCompetitionMutation } from "@/api/competitions.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { participantsQuery } from "@/api/participants.ts";
import { roundsQuery } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { deriveEventProfile, type OverviewLayout } from "@/lib/eventProfile.ts";
import { whileAnyOpen, whileLive } from "@/lib/live.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { useNow } from "@/lib/useNow.ts";
import { type OverviewDataSource, buildMarathonOverviewModel, buildRoomOverviewModel } from "./OverviewSheets.logic.ts";
import { OverviewSheets } from "./OverviewSheets.tsx";
import { extendDeadline, summarizeOverview } from "./PublishedOverview.logic.ts";

type ConfirmAction = { kind: "open-early" } | { kind: "close-event" } | { kind: "reopen-event" };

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
  const [layoutOverride, setLayoutOverride] = useState<OverviewLayout | undefined>(undefined);
  const [dataSourceOverride, setDataSourceOverride] = useState<OverviewDataSource | undefined>(undefined);
  const [votingLiveOverride, setVotingLiveOverride] = useState<boolean | undefined>(undefined);
  const updateCompetition = useMutation(updateCompetitionMutation(competition.id));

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

  const profile = deriveEventProfile({
    competition,
    topics,
    classes,
    divisions,
    rounds,
    registered: summary.registered,
    notRegistered: summary.notRegistered,
  });

  const busy = updateCompetition.isPending;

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

  const activeLayout = import.meta.env.DEV ? (layoutOverride ?? profile.layout) : profile.layout;
  const defaultSource: OverviewDataSource = import.meta.env.DEV && summary.registered === 0 ? "sample" : "live";
  const activeSource: OverviewDataSource = import.meta.env.DEV ? (dataSourceOverride ?? defaultSource) : "live";
  const votingLive = votingLiveOverride ?? (summary.stage === "judging" || summary.windowState === "closed");

  const marathon = useMemo(
    () =>
      buildMarathonOverviewModel({
        source: activeSource,
        competition,
        topics,
        classes,
        participants,
        rounds,
        summary,
        now,
      }),
    [activeSource, competition, topics, classes, participants, rounds, summary, now],
  );

  const room = useMemo(
    () =>
      buildRoomOverviewModel({
        source: activeSource,
        competition,
        topics,
        participants,
        rounds,
        summary,
        now,
      }),
    [activeSource, competition, topics, participants, rounds, summary, now],
  );

  const devControls = import.meta.env.DEV ? (
    <div className="flex flex-wrap items-center gap-1.5">
      <SegmentedControl
        aria-label="Preview overview layout"
        value={activeLayout}
        onValueChange={(next) => {
          if (next === "operations" || next === "room") {
            setLayoutOverride(next);
          }
        }}
        className="h-7 text-xs"
      >
        <SegmentedControlIndicator />
        <SegmentedControlItem value="operations" className="px-2.5 text-xs">
          Marathon
        </SegmentedControlItem>
        <SegmentedControlItem value="room" className="px-2.5 text-xs">
          By-camera
        </SegmentedControlItem>
      </SegmentedControl>

      <SegmentedControl
        aria-label="Preview overview data source"
        value={activeSource}
        onValueChange={(next) => {
          if (next === "live" || next === "sample") {
            setDataSourceOverride(next);
          }
        }}
        className="h-7 text-xs"
      >
        <SegmentedControlIndicator />
        <SegmentedControlItem value="live" className="px-2 text-xs">
          Live
        </SegmentedControlItem>
        <SegmentedControlItem value="sample" className="px-2 text-xs">
          Sample
        </SegmentedControlItem>
      </SegmentedControl>
    </div>
  ) : undefined;

  return (
    <>
      <OverviewSheets
        competition={competition}
        mode={activeLayout}
        windowState={summary.windowState}
        now={now}
        canWrite={canWrite}
        busy={busy}
        marathon={marathon}
        room={room}
        votingLive={votingLive}
        controlsExtra={devControls}
        onToggleVotingLive={() => {
          const next = !votingLive;
          setVotingLiveOverride(next);
          toast.success(next ? "Room switched to peer voting" : "Switched back to upload phase");
        }}
        onOpenSubmissions={openSubmissionsNow}
        onExtendBy15={extendBy15}
        onRequestClose={() => setConfirm({ kind: "close-event" })}
        onRequestReopen={() => setConfirm({ kind: "reopen-event" })}
      />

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
          } else {
            await updateCompetition.mutateAsync({ closes_at: null });
            toast.success("Submissions reopened");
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

  return "Reopen submissions?";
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

  return "Removes the closing time so participants can upload again until you close submissions or set a new deadline.";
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

  return "Reopen submissions";
}
