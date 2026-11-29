import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { classesQuery, createClassMutation, deleteClassMutation, updateClassMutation } from "@/api/classes.ts";
import { errorText } from "@/api/client.ts";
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
    description: "Every participant gets every topic.",
  },
  {
    value: "classes",
    label: "Yes",
    description: "Participants pick a class when they register, and get only its range of topics.",
  },
] as const;

export function ClassesAnswer({ competition, draft, frame, next, topics }: StepProps) {
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const create = useMutation(createClassMutation(competition.id));
  const update = useMutation(updateClassMutation(competition.id));
  const remove = useMutation(deleteClassMutation(competition.id));
  const [choice, setChoice] = useState<"none" | "classes" | null>(classes.length > 0 ? "classes" : null);
  const editor = useNameRows(classes);
  const kept = choice === "classes" ? editor.kept : [];

  const save = () =>
    syncRows(classes, kept, {
      remove: (id) => remove.mutateAsync(id),
      // shortcut: a new class gets every topic; its range is set under Classes
      create: async (row, name) =>
        editor.saved(row.key, (await create.mutateAsync({ name, first_position: 1, topic_count: topics.length })).id),
      differs: (before, name) => before?.name !== name,
      update: (id, name) => update.mutateAsync({ id, name }),
    });

  const locked = hasOpened(competition);

  return (
    <SetupFrame
      {...frame}
      question="Do participants pick a class?"
      hint="Such as youth and adult. Enter starts the next one. Set which topics each class gets later, under Classes."
      preview={
        <SetupPreview
          draft={{
            ...draft,
            classes: choice === "classes" ? editor.rows.map((row) => row.name.trim()) : [],
          }}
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
              CompetitionOpen: "Submissions have opened, so the classes are fixed.",
              ClassRangeInvalid: "A class's topics have to be within the event's topics.",
              ClassHasParticipants: "Participants have registered in a class, so it can't be removed.",
            },
            "Couldn't save the classes. Try again.",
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
            disabled={locked && classes.length > 0}
          />
          {choice === "classes" && (
            <div
              role="group"
              data-slot="setup-reveal"
              aria-labelledby={`${labelId}-classes`}
              className="flex flex-col gap-2 border-t border-border pt-6"
            >
              <p id={`${labelId}-classes`} className="mb-1 text-sm font-medium">
                Classes
              </p>
              <NameRows
                editor={editor}
                label="Class"
                placeholder="Youth"
                fixed={locked && "Submissions have opened, so the classes are fixed."}
              />
            </div>
          )}
        </div>
      )}
    </SetupFrame>
  );
}
