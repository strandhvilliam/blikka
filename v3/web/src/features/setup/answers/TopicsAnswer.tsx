import { useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { errorText } from "@/api/client.ts";
import { createTopicMutation, deleteTopicMutation, updateTopicMutation } from "@/api/topics.ts";
import { NameRows, useNameRows } from "../NameRows.tsx";
import { syncRows } from "../NameRows.logic.ts";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const maxTopics = 100;

const fillNames = (count: number) => Array.from({ length: count }, (_, index) => `Topic ${index + 1}`);

export function TopicsAnswer({ competition, saved, template, frame, next, topics }: StepProps) {
  const create = useMutation(createTopicMutation(competition.id));
  const update = useMutation(updateTopicMutation(competition.id));
  const remove = useMutation(deleteTopicMutation(competition.id));
  const editor = useNameRows(topics);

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
      hint={
        template === "marathon"
          ? "List the topics in order, or quick-fill 8 or 24 placeholders and rename them later."
          : "One topic is a single theme. For more, list them in the order participants get them. Enter starts the next one."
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
        <div role="group" aria-labelledby={labelId} className="flex flex-col gap-3">
          {template === "marathon" && topics.length === 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Quick fill:</span>
              <Button data-variant="ghost" onClick={() => editor.replace(fillNames(8))}>
                8 topics
              </Button>
              <Button data-variant="ghost" onClick={() => editor.replace(fillNames(24))}>
                24 topics
              </Button>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <NameRows editor={editor} label="Topic" numbered max={maxTopics} />
          </div>
        </div>
      )}
    </SetupFrame>
  );
}
