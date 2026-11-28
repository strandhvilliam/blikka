import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { updateCompetitionMutation } from "@/api/competitions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { SetupPreview } from "@/features/setup/SetupPreview.tsx";
import { TimeZoneCombobox } from "@/components/TimeZoneCombobox.tsx";
import { WallClockInput } from "@/components/WallClockInput.tsx";
import { fromWallClock } from "@/lib/timeZone.ts";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const schedules = [
  {
    value: "dates",
    label: "At set times",
    description: "Submissions open and close on their own at the times you pick.",
  },
  {
    value: "by-hand",
    label: "By hand",
    description: "You open and close submissions from Settings when you're ready.",
  },
] as const;

export function WindowAnswer({ competition, draft, frame, next }: StepProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [timeZone, setTimeZone] = useState(competition.time_zone);
  const [schedule, setSchedule] = useState<"dates" | "by-hand" | null>(competition.opens_at ? "dates" : null);
  const [opens, setOpens] = useState(draft.window.opens);
  const [closes, setCloses] = useState(draft.window.closes);
  const opensAt = schedule === "dates" && opens ? fromWallClock(opens, timeZone) : null;
  const closesAt = schedule === "dates" && closes ? fromWallClock(closes, timeZone) : null;

  return (
    <SetupFrame
      {...frame}
      question="When can photos be submitted?"
      hint="You can change it later in Settings."
      preview={
        <SetupPreview
          draft={{
            ...draft,
            timeZone,
            window:
              schedule === "dates"
                ? { opens, closes, byHand: false }
                : { opens: "", closes: "", byHand: schedule === "by-hand" },
          }}
        />
      }
      complete={schedule === "by-hand" || opensAt !== null}
      submit={async () => {
        if (opensAt && closesAt && closesAt <= opensAt) {
          return "Submissions have to close after they open.";
        }

        try {
          await update.mutateAsync({
            time_zone: timeZone,
            opens_at: opensAt?.toISOString() ?? null,
            closes_at: closesAt?.toISOString() ?? null,
          });
        } catch {
          return "Couldn't save the times. Try again.";
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-6">
          <ChoiceCards labelledBy={labelId} value={schedule} onChange={setSchedule} options={schedules} />
          {schedule === "dates" && (
            <div data-slot="setup-reveal" className="flex flex-col gap-4">
              <div className="grid gap-4 @lg:grid-cols-2">
                <WallClockInput label="Opens" value={opens} onChange={setOpens} />
                <WallClockInput label="Closes" value={closes} onChange={setCloses} />
              </div>
              <p className="text-sm text-muted-foreground">Leave closing empty for no deadline.</p>
              <TimeZoneCombobox value={timeZone} onChange={setTimeZone} />
            </div>
          )}
        </div>
      )}
    </SetupFrame>
  );
}
