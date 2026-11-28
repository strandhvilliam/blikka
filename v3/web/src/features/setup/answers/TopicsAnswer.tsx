import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { errorText } from "@/api/client.ts";
import { createTopicMutation, deleteTopicMutation, updateTopicMutation } from "@/api/topics.ts";
import { SetupPreview } from "@/features/setup/SetupPreview.tsx";
import { NameRows, useNameRows } from "../NameRows.tsx";
import { syncRows } from "../NameRows.logic.ts";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const maxTopics = 100;

export function TopicsAnswer({ competition, saved, draft, frame, next, topics }: StepProps) {
  const create = useMutation(createTopicMutation(competition.id));
  const update = useMutation(updateTopicMutation(competition.id));
  const remove = useMutation(deleteTopicMutation(competition.id));
  const editor = useNameRows(topics);
  const [initial] = useState(() => new Set(editor.rows.map((row) => row.key)));

  const save = () =>
    syncRows(topics, editor.kept, {
      remove: (id) => remove.mutateAsync(id),
      create: async (row, name, position) => {
        const created = await create.mutateAsync(name);
        editor.saved(row.key, created.id);

        if (created.position !== position) {
          await update.mutateAsync({ id: created.id, position });
        }
      },
      differs: (before, name, position) => before?.name !== name || before.position !== position,
      update: (id, name, position) => update.mutateAsync({ id, name, position }),
    });

  return (
    <SetupFrame
      {...frame}
      question="What will participants photograph?"
      hint="One topic is a single theme. For more, list them in the order participants get them. Enter starts the next one."
      preview={
        <SetupPreview
          draft={{
            ...draft,
            topics: editor.rows.map((row) => ({
              key: row.key,
              name: row.name,
              opens: draft.topics.find((topic) => topic.key === row.id)?.opens ?? "",
              fresh: !initial.has(row.key),
            })),
          }}
        />
      }
      complete={editor.kept.length > 0}
      submit={async () => {
        try {
          await save();
        } catch (error) {
          return errorText(
            error,
            { CompetitionOpen: "Submissions have opened, so the topics are fixed." },
            "Couldn't save the topics. Try again.",
          );
        }

        await next({ ...saved, topics: editor.kept.length });
      }}
    >
      {(labelId) => (
        <div role="group" aria-labelledby={labelId} className="flex flex-col gap-2">
          <NameRows editor={editor} label="Topic" numbered max={maxTopics} />
        </div>
      )}
    </SetupFrame>
  );
}
