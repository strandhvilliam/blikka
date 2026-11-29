import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { errorText } from "@/api/client.ts";
import {
  createDivisionMutation,
  deleteDivisionMutation,
  divisionsQuery,
  updateDivisionMutation,
} from "@/api/divisions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { SetupPreview } from "@/features/setup/SetupPreview.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { NameRows, useNameRows } from "../NameRows.tsx";
import { syncRows } from "../NameRows.logic.ts";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const choices = [
  {
    value: "none",
    label: "No",
    description: "Everyone competes together.",
  },
  {
    value: "divisions",
    label: "Yes",
    description: "Participants pick a division when they register, and judging and exports can split by it.",
  },
] as const;

export function DivisionsAnswer({ competition, draft, frame, next }: StepProps) {
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const create = useMutation(createDivisionMutation(competition.id));
  const update = useMutation(updateDivisionMutation(competition.id));
  const remove = useMutation(deleteDivisionMutation(competition.id));
  const [choice, setChoice] = useState<"none" | "divisions" | null>(divisions.length > 0 ? "divisions" : null);
  const editor = useNameRows(divisions);
  const kept = choice === "divisions" ? editor.kept : [];

  const save = () =>
    syncRows(divisions, kept, {
      remove: (id) => remove.mutateAsync(id),
      create: async (row, name) => editor.saved(row.key, (await create.mutateAsync({ name })).id),
      differs: (before, name) => before?.name !== name,
      update: (id, name) => update.mutateAsync({ id, name }),
    });

  const locked = hasOpened(competition);

  return (
    <SetupFrame
      {...frame}
      question="Do participants pick a division?"
      hint="Such as phone and camera, with the same topics for everyone. Enter starts the next one."
      preview={
        <SetupPreview
          draft={{ ...draft, divisions: choice === "divisions" ? editor.rows.map((row) => row.name.trim()) : [] }}
        />
      }
      complete={choice === "none" || kept.length > 0}
      submit={async () => {
        try {
          await save();
        } catch (error) {
          return errorText(
            error,
            {
              CompetitionOpen: "Submissions have opened, so the divisions are fixed.",
              DivisionHasParticipants: "Participants have registered in a division, so it can't be removed.",
            },
            "Couldn't save the divisions. Try again.",
          );
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-6">
          <ChoiceCards
            labelledBy={labelId}
            value={choice}
            onChange={setChoice}
            options={choices}
            disabled={locked && divisions.length > 0}
          />
          {choice === "divisions" && (
            <div
              role="group"
              data-slot="setup-reveal"
              aria-labelledby={`${labelId}-divisions`}
              className="flex flex-col gap-2 border-t border-border pt-6"
            >
              <p id={`${labelId}-divisions`} className="mb-1 text-sm font-medium">
                Divisions
              </p>
              <NameRows
                editor={editor}
                label="Division"
                placeholder="Phone"
                fixed={locked && "Submissions have opened, so the divisions are fixed."}
              />
            </div>
          )}
        </div>
      )}
    </SetupFrame>
  );
}
