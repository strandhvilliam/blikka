import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { errorText } from "@/api/client.ts";
import { updateCompetitionMutation } from "@/api/competitions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { SetupPreview } from "@/features/setup/SetupPreview.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { type ReferenceMode, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

export function NumbersAnswer({ competition, draft, frame, next }: StepProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [mode, setMode] = useState<ReferenceMode>(competition.reference_mode);
  const opened = hasOpened(competition);

  return (
    <SetupFrame
      {...frame}
      question={referenceModeQuestion}
      hint="Everyone gets a participant number. Set a prefix like SW- or leading zeros later, in Settings."
      preview={<SetupPreview draft={{ ...draft, numbers: { ...draft.numbers, mode } }} />}
      complete
      submit={async () => {
        if (mode !== competition.reference_mode) {
          try {
            await update.mutateAsync({ reference_mode: mode });
          } catch (error) {
            return errorText(
              error,
              { CompetitionOpen: "Submissions have opened, so this is fixed." },
              "Couldn't save how numbers are given. Try again.",
            );
          }
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-4">
          <ChoiceCards
            labelledBy={labelId}
            value={mode}
            onChange={setMode}
            options={referenceModes}
            disabled={opened}
          />
          {opened && <p className="text-sm text-muted-foreground">Submissions have opened, so this is fixed.</p>}
        </div>
      )}
    </SetupFrame>
  );
}
