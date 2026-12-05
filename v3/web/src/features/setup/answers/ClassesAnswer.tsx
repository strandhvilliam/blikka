import { IconPlus, IconX } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { NumberInput, NumberInputControl, NumberInputGroup } from "@ui-sdk/react/number-input";
import { classesQuery, createClassMutation, deleteClassMutation, updateClassMutation } from "@/api/classes.ts";
import { errorText } from "@/api/client.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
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

type ClassRow = {
  key: string;
  id: string | null;
  name: string;
  firstPosition: number;
  topicCount: number;
};

const newClassRow = (topicCount: number, name = ""): ClassRow => ({
  key: crypto.randomUUID(),
  id: null,
  name,
  firstPosition: 1,
  topicCount: Math.max(1, topicCount),
});

const marathonDefaults = (totalTopics: number): Array<ClassRow> => {
  if (totalTopics >= 24) {
    return [newClassRow(8, "8 hours"), newClassRow(24, "24 hours")];
  }

  if (totalTopics > 8) {
    return [newClassRow(8, "8 hours"), newClassRow(totalTopics, `${totalTopics} topics`)];
  }

  if (totalTopics === 8) {
    return [newClassRow(8, "8 hours")];
  }

  return [newClassRow(totalTopics)];
};

export function ClassesAnswer({ competition, template, frame, next, topics }: StepProps) {
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const create = useMutation(createClassMutation(competition.id));
  const update = useMutation(updateClassMutation(competition.id));
  const remove = useMutation(deleteClassMutation(competition.id));
  const maxTopics = Math.max(1, topics.length);

  const [choice, setChoice] = useState<"none" | "classes" | null>(
    classes.length > 0 ? "classes" : template === "marathon" ? "classes" : null,
  );

  const [rows, setRows] = useState<Array<ClassRow>>(() =>
    classes.length > 0
      ? classes.map((entry) => ({
          key: entry.id,
          id: entry.id,
          name: entry.name,
          firstPosition: entry.first_position,
          topicCount: entry.topic_count,
        }))
      : template === "marathon"
        ? marathonDefaults(maxTopics)
        : [newClassRow(maxTopics)],
  );

  const [focused, setFocused] = useState(rows[0]?.key);
  const kept = choice === "classes" ? rows.filter((row) => row.name.trim()) : [];
  const locked = hasOpened(competition);

  const save = async () => {
    for (const entry of classes) {
      if (!kept.some((row) => row.id === entry.id)) {
        await remove.mutateAsync(entry.id);
      }
    }

    for (const row of kept) {
      const name = row.name.trim();
      const topicCount = Math.max(1, Math.min(maxTopics - row.firstPosition + 1, row.topicCount));

      if (row.id === null) {
        const created = await create.mutateAsync({
          name,
          first_position: row.firstPosition,
          topic_count: topicCount,
        });

        setRows((current) => current.map((item) => (item.key === row.key ? { ...item, id: created.id } : item)));
        continue;
      }

      const before = classes.find((entry) => entry.id === row.id);

      if (!before || before.name !== name || before.topic_count !== topicCount) {
        await update.mutateAsync({ id: row.id, name, topic_count: topicCount });
      }
    }
  };

  const addAfter = (index: number) => {
    const row = newClassRow(maxTopics);

    setRows([...rows.slice(0, index + 1), row, ...rows.slice(index + 1)]);
    setFocused(row.key);
  };

  const removeRow = (key: string) => {
    const rest = rows.filter((other) => other.key !== key);

    if (rest.length > 0) {
      setRows(rest);

      return;
    }

    const row = newClassRow(maxTopics);

    setRows([row]);
    setFocused(row.key);
  };

  return (
    <SetupFrame
      {...frame}
      question="Do participants pick a class?"
      hint={
        template === "marathon"
          ? "Set how many topics each class shoots, starting from topic 1. Adjust ranges later under Classes."
          : "Such as 8 hours and 24 hours. Enter starts the next one. Set custom start positions later under Classes."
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
              className="flex flex-col gap-3 border-t border-border pt-6"
            >
              <div className="flex items-baseline justify-between gap-2">
                <p id={`${labelId}-classes`} className="text-sm font-medium">
                  Classes
                </p>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  Out of {topics.length} {topics.length === 1 ? "topic" : "topics"}
                </span>
              </div>
              <ol className="flex flex-col gap-2">
                {rows.map((row, index) => {
                  const rowMax = Math.max(1, maxTopics - row.firstPosition + 1);

                  return (
                    <li key={row.key} className="flex items-center gap-2">
                      <Input
                        aria-label={`Class ${index + 1}`}
                        autoFocus={row.key === focused}
                        autoComplete="off"
                        placeholder={index === 0 ? (template === "marathon" ? "8 hours" : "Youth") : undefined}
                        maxLength={100}
                        disabled={locked}
                        className="min-w-0 flex-1"
                        value={row.name}
                        onValueChange={(name) =>
                          setRows((current) => current.map((item) => (item.key === row.key ? { ...item, name } : item)))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && row.name.trim()) {
                            e.preventDefault();
                            addAfter(index);
                          }
                        }}
                      />
                      <div className="flex shrink-0 items-center gap-1.5">
                        <NumberInput
                          value={row.topicCount}
                          onValueChange={(value) => {
                            if (value !== null) {
                              setRows((current) =>
                                current.map((item) => (item.key === row.key ? { ...item, topicCount: value } : item)),
                              );
                            }
                          }}
                          min={1}
                          max={rowMax}
                          step={1}
                          disabled={locked}
                        >
                          <NumberInputGroup className="w-20">
                            <NumberInputControl aria-label={`Topics for class ${index + 1}`} />
                          </NumberInputGroup>
                        </NumberInput>
                        <span className="text-xs text-muted-foreground">topics</span>
                      </div>
                      {!locked && (
                        <Button
                          data-variant="ghost"
                          aria-label={`Remove class ${index + 1}`}
                          onClick={() => removeRow(row.key)}
                        >
                          <IconX aria-hidden />
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ol>
              {locked ? (
                <p className="text-sm text-muted-foreground">Submissions have opened, so the classes are fixed.</p>
              ) : (
                <Button data-variant="ghost" className="-ms-2 self-start" onClick={() => addAfter(rows.length - 1)}>
                  <IconPlus aria-hidden />
                  Add class
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </SetupFrame>
  );
}
