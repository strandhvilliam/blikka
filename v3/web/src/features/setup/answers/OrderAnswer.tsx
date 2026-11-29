import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, unwrap } from "@/api/client.ts";
import { refreshEvent, updateCompetitionMutation } from "@/api/competitions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { SetupPreview } from "@/components/SetupPreview.tsx";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const gantt = (bars: ReadonlyArray<[x: number, width: number, time?: string]>) => (
  <svg viewBox="0 0 104 48" className="h-12 w-26" fill="currentColor">
    {bars.map(([x, width, time], row) => (
      <g key={row}>
        {time && (
          <text x={x + width + 3} y={row * 13 + 5.5} fontSize={7} fontFamily="var(--ui-font-mono)" fillOpacity={0.55}>
            {time}
          </text>
        )}
        <rect x={x} y={row * 13} width={width} height={6} rx={1} data-accent={row === 0 ? "" : undefined} />
      </g>
    ))}
  </svg>
);

const orders = [
  {
    value: "all",
    label: "All at once",
    description: "Every topic opens together, and participants shoot them in any order.",
    art: gantt([
      [0, 104],
      [0, 104],
      [0, 104],
      [0, 104],
    ]),
  },
  {
    value: "sequence",
    label: "One after another",
    description: "The next topic unlocks when the previous one is done.",
    art: gantt([
      [0, 26],
      [26, 26],
      [52, 26],
      [78, 26],
    ]),
  },
  {
    value: "separately",
    label: "On a schedule",
    description: "Each topic opens and closes at its own time.",
    art: gantt([
      [0, 12, "10:00"],
      [20, 12, "12:00"],
      [40, 12, "14:00"],
      [60, 12, "16:00"],
    ]),
  },
] as const;

export function OrderAnswer({ competition, saved, draft, frame, next, topics }: StepProps) {
  const queryClient = useQueryClient();
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [order, setOrder] = useState(saved.order);

  return (
    <SetupFrame
      {...frame}
      question="How do the topics open?"
      hint="You can change it later in Settings."
      preview={<SetupPreview draft={{ ...draft, order }} />}
      complete
      submit={async () => {
        const inSequence = order === "sequence";

        try {
          if (inSequence !== competition.topics_in_sequence) {
            await update.mutateAsync({ topics_in_sequence: inSequence, minutes_per_topic: null });
          }

          if (order === "all") {
            const timed = topics.filter((topic) => topic.opens_at);

            if (timed.length > 0) {
              for (const topic of timed) {
                await unwrap(
                  api().PATCH("/topics/{id}", { params: { path: { id: topic.id } }, body: { opens_at: null } }),
                );
              }

              await refreshEvent(queryClient, competition.id, topicsQuery(competition.id).queryKey);
            }
          }
        } catch {
          return "Couldn't save how the topics open. Try again.";
        }

        await next({ topics: topics.length, order });
      }}
    >
      {(labelId) => <ChoiceCards labelledBy={labelId} value={order} onChange={setOrder} options={orders} />}
    </SetupFrame>
  );
}
