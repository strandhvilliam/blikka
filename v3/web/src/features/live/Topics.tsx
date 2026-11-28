import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { errorText } from "@/api/client.ts";
import { type LiveCompetition, type LiveTopic, liveTopicsQuery, submitMutation } from "@/api/live.ts";
import { FormError } from "@/components/FormError.tsx";
import { useRefetchAt } from "@/lib/live.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { windowState } from "@/lib/window.ts";

const progress = (competition: LiveCompetition, topics: ReadonlyArray<LiveTopic>) => {
  const done = topics.filter((topic) => topic.status === "done").length;

  if (windowState(competition) === "closed") {
    return `Submissions are closed. You did ${done} of ${topics.length}.`;
  }

  if (topics.every((topic) => topic.status === "locked")) {
    return `Your ${topics.length === 1 ? "topic shows" : `${topics.length} topics show`} up here when submissions open.`;
  }

  if (done === topics.length) {
    return "All done. You can replace a topic until submissions close.";
  }

  return `${done} of ${topics.length} done`;
};

const replaceable = (topic: LiveTopic) => topic.closes_at === null || new Date(topic.closes_at) > new Date();

const statusLabel = { done: "Done", open: "Open", locked: null, missed: "Missed" };

export function Topics({
  competition,
  participantId,
  topics,
}: {
  competition: LiveCompetition;
  participantId: string;
  topics: ReadonlyArray<LiveTopic>;
}) {
  const submit = useMutation(submitMutation(competition.id, participantId));

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{progress(competition, topics)}</p>
      <ul className="flex flex-col divide-y divide-border border-y border-border text-left">
        {topics.map((topic, index) => (
          <li key={topic.id} className="flex items-center gap-3 py-3">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm text-muted-foreground">
                Topic {index + 1} of {topics.length}
              </span>
              <span className="font-medium wrap-anywhere">{topic.name ?? "Locked"}</span>
              {topic.status === "locked" && topic.opens_at && (
                <Opens
                  opensAt={topic.opens_at}
                  timeZone={competition.time_zone}
                  competitionId={competition.id}
                  participantId={participantId}
                />
              )}
              {topic.status === "open" && topic.closes_at && topic.closes_at !== competition.closes_at && (
                <Deadline
                  closesAt={topic.closes_at}
                  timeZone={competition.time_zone}
                  competitionId={competition.id}
                  participantId={participantId}
                />
              )}
            </div>
            {topic.status === "open" || (topic.status === "done" && replaceable(topic)) ? (
              <Button
                data-variant={topic.status === "open" ? "solid" : undefined}
                disabled={submit.isPending}
                onClick={() => submit.mutate(topic.id)}
              >
                {topic.status === "open" ? "Mark done" : "Replace"}
              </Button>
            ) : (
              <span className="text-sm text-muted-foreground">{statusLabel[topic.status]}</span>
            )}
          </li>
        ))}
      </ul>
      <FormError>
        {submit.error &&
          errorText(submit.error, { TopicNotOpen: "That topic isn't open anymore." }, "Couldn't save. Try again.")}
      </FormError>
    </div>
  );
}

// The Api is what opens and closes a topic, so the list is fetched again when either moment arrives.
type Boundary = { timeZone: string; competitionId: string; participantId: string };

const hour = 60 * 60 * 1000;

// setTimeout fires at once for a wait longer than this.
const longestTimeout = 2 ** 31 - 1;

function Deadline({ closesAt, timeZone, competitionId, participantId }: Boundary & { closesAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  const left = new Date(closesAt).getTime() - now;

  useRefetchAt(closesAt, liveTopicsQuery(competitionId, participantId).queryKey);

  // The clock time until the last hour, then a countdown by the second.
  useEffect(() => {
    if (left <= 0) {
      return;
    }

    const timer = setTimeout(() => setNow(Date.now()), left > hour ? Math.min(left - hour, longestTimeout) : 1000);

    return () => clearTimeout(timer);
  }, [left]);

  if (left > hour) {
    return (
      <span className="text-sm text-muted-foreground">
        Closes <span className="font-mono text-xs">{formatIn(closesAt, timeZone)}</span>
      </span>
    );
  }

  const seconds = Math.max(0, Math.ceil(left / 1000));

  return (
    <span className="text-sm text-muted-foreground">
      <span className="font-mono text-xs text-foreground">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </span>{" "}
      left
    </span>
  );
}

function Opens({ opensAt, timeZone, competitionId, participantId }: Boundary & { opensAt: string }) {
  useRefetchAt(opensAt, liveTopicsQuery(competitionId, participantId).queryKey);

  return (
    <span className="text-sm text-muted-foreground">
      Opens <span className="font-mono text-xs">{formatIn(opensAt, timeZone)}</span>
    </span>
  );
}
