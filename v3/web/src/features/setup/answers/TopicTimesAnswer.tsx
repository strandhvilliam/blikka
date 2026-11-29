import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { updateTopicMutation } from "@/api/topics.ts";
import { SetupPreview } from "@/features/setup/SetupPreview.tsx";
import { WallClockInput } from "@/components/WallClockInput.tsx";
import { position } from "@/lib/format.ts";
import { instantOf, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const same = (a: string | null | undefined, b: string | null) =>
  (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);

export function TopicTimesAnswer({ competition, draft, frame, next, topics }: StepProps) {
  const updateTopic = useMutation(updateTopicMutation(competition.id));
  const zone = competition.time_zone;

  const [times, setTimes] = useState<Record<string, { opens: string; closes: string }>>(() =>
    Object.fromEntries(
      topics.map((topic) => [
        topic.id,
        {
          opens: wallClockOf(topic.opens_at, zone),
          closes: wallClockOf(topic.closes_at, zone),
        },
      ]),
    ),
  );

  const rowFor = (topic: StepProps["topics"][number]) =>
    times[topic.id] ?? {
      opens: wallClockOf(topic.opens_at, zone),
      closes: wallClockOf(topic.closes_at, zone),
    };

  return (
    <SetupFrame
      {...frame}
      question="When does each topic open?"
      hint={`In ${zoneName(zone)}. A topic without times opens and closes with submissions. You can change them later on the Topics page.`}
      preview={
        <SetupPreview
          draft={{
            ...draft,
            topics: draft.topics.map((topic) => ({
              ...topic,
              opens: times[topic.key]?.opens ?? "",
            })),
          }}
        />
      }
      complete
      submit={async () => {
        const wanted = topics.map((topic) => {
          const row = rowFor(topic);

          return {
            id: topic.id,
            opens_at: instantOf(row.opens, zone),
            closes_at: instantOf(row.closes, zone),
          };
        });

        if (
          wanted.some(
            (topic) => topic.opens_at && topic.closes_at && new Date(topic.closes_at) <= new Date(topic.opens_at),
          )
        ) {
          return "A topic has to close after it opens.";
        }

        try {
          for (const topic of wanted) {
            const before = topics.find((other) => other.id === topic.id);

            if (!same(before?.opens_at, topic.opens_at) || !same(before?.closes_at, topic.closes_at)) {
              await updateTopic.mutateAsync(topic);
            }
          }
        } catch {
          return "Couldn't save the times. Try again.";
        }

        await next();
      }}
    >
      {(labelId) => (
        <ol aria-labelledby={labelId} className="flex flex-col">
          {topics.map((topic, index) => {
            const row = rowFor(topic);

            const set = (change: Partial<typeof row>) =>
              setTimes((current) => ({ ...current, [topic.id]: { ...(current[topic.id] ?? row), ...change } }));

            return (
              <li key={topic.id} className="flex flex-col gap-3 border-t border-border py-5 last:border-b">
                <p className="font-medium wrap-anywhere">
                  <span className="me-3 font-mono text-xs text-muted-foreground tabular-nums">
                    {position(index + 1)}
                  </span>
                  {topic.name}
                </p>
                <div className="grid gap-4 @lg:grid-cols-2">
                  <WallClockInput
                    label="Opens"
                    of={topic.name}
                    value={row.opens}
                    onChange={(opens) => set({ opens })}
                  />
                  <WallClockInput
                    label="Closes"
                    of={topic.name}
                    value={row.closes}
                    onChange={(closes) => set({ closes })}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </SetupFrame>
  );
}
