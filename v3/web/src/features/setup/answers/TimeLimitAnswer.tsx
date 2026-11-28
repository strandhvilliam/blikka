import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { updateCompetitionMutation } from "@/api/competitions.ts";
import { SetupPreview } from "@/features/setup/SetupPreview.tsx";
import { duration } from "@/features/setup/SetupPreview.logic.ts";
import { MinutesInput } from "@/features/topics/TopicOrder.tsx";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const presets = [15, 30, 60, 90];

export function TimeLimitAnswer({ competition, draft, frame, next }: StepProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [minutes, setMinutes] = useState(competition.minutes_per_topic);
  const [custom, setCustom] = useState(minutes !== null && !presets.includes(minutes));
  const choice = custom ? "custom" : minutes === null ? "none" : String(minutes);
  const count = draft.topics.length;

  return (
    <SetupFrame
      {...frame}
      question="How long does each topic get?"
      hint="Counted from when a topic unlocks. When time runs out, the next one opens."
      preview={<SetupPreview draft={{ ...draft, minutes }} />}
      complete={!custom || minutes !== null}
      submit={async () => {
        if (minutes !== competition.minutes_per_topic) {
          try {
            await update.mutateAsync({ minutes_per_topic: minutes });
          } catch {
            return "Couldn't save the time limit. Try again.";
          }
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-4">
          <SegmentedControl
            aria-labelledby={labelId}
            value={choice}
            onValueChange={(next) => {
              if (next === "custom") {
                setCustom(true);
              } else if (next) {
                setCustom(false);
                setMinutes(next === "none" ? null : Number(next));
              }
            }}
            className="grid w-full grid-cols-3 @md:flex"
          >
            <SegmentedControlIndicator />
            {presets.map((preset) => (
              <SegmentedControlItem key={preset} value={String(preset)} className="font-mono text-xs uppercase">
                {preset} min
              </SegmentedControlItem>
            ))}
            <SegmentedControlItem value="custom" className="font-mono text-xs uppercase">
              Other
            </SegmentedControlItem>
            <SegmentedControlItem value="none" className="font-mono text-xs uppercase">
              No limit
            </SegmentedControlItem>
          </SegmentedControl>
          {custom && (
            <div data-slot="setup-reveal" className="flex items-center gap-3">
              <MinutesInput labelledBy={labelId} value={minutes} onChange={setMinutes} placeholder="" autoFocus />
              <span className="text-sm text-muted-foreground">minutes</span>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            {minutes
              ? `With ${count} ${count === 1 ? "topic" : "topics"}, a participant is done within ${duration(minutes * count)} of starting.`
              : custom
                ? "Enter how many minutes each topic gets."
                : "Without a limit, a topic stays open until it's done or submissions close."}
          </p>
        </div>
      )}
    </SetupFrame>
  );
}
