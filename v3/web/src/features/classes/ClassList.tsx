import { IconChevronDown, IconPlus } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { DialogTrigger } from "@ui-sdk/react/dialog";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { Textarea } from "@ui-sdk/react/textarea";
import { type Class, createClassMutation, deleteClassMutation, updateClassMutation } from "@/api/classes.ts";
import { errorText } from "@/api/client.ts";
import type { Topic } from "@/api/topics.ts";
import { FormDialog } from "@/components/FormDialog.tsx";
import { FormError } from "@/components/FormError.tsx";
import { GroupRow, ListHeader, column } from "./GroupRow.tsx";

type TopicName = Pick<Topic, "name">;

const dialogDescription = "Participants pick a class when they register, and get only its topics.";

export const classRange = (entry: Pick<Class, "first_position" | "topic_count">, topics: ReadonlyArray<TopicName>) => {
  const last = entry.first_position + entry.topic_count - 1;
  const first = topics[entry.first_position - 1];
  const final = topics[last - 1];
  const numbers = entry.topic_count === 1 ? `${last}` : `${entry.first_position}–${last}`;

  if (!first || !final) {
    return numbers;
  }

  return entry.topic_count === 1 ? `${numbers} · ${first.name}` : `${numbers} · ${first.name} to ${final.name}`;
};

export function ClassList({
  competitionId,
  classes,
  topics,
  canWrite,
}: {
  competitionId: string;
  classes: ReadonlyArray<Class>;
  topics: ReadonlyArray<TopicName>;
  canWrite: boolean;
}) {
  const remove = useMutation(deleteClassMutation(competitionId));

  if (classes.length === 0) {
    return (
      <p className="px-5 py-4 text-sm text-muted-foreground">
        No classes, so every participant gets every topic. Add classes to let participants pick one, each with its own
        range.
      </p>
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      <ListHeader name="Class" topics canWrite={canWrite} />
      {classes.map((entry) => {
        const range = classRange(entry, topics);

        return (
          <GroupRow
            key={entry.id}
            entry={entry}
            detail={
              <>
                {entry.description}
                <span className="block sm:hidden">Topics {range}</span>
              </>
            }
            canWrite={canWrite}
            edit={{ label: "Edit", title: "Edit class", description: dialogDescription }}
            form={(onDone) => (
              <ClassForm competitionId={competitionId} topics={topics} current={entry} onDone={onDone} />
            )}
            onDelete={() => remove.mutateAsync(entry.id)}
            deleteFailure={errorText(
              remove.error,
              { ClassHasParticipants: "Participants have registered in this class, so it can't be deleted." },
              "Couldn't delete the class. Try again.",
            )}
            columns={
              <span className={`${column.topics} truncate text-sm`} title={range}>
                <span className="sr-only">Topics </span>
                {range}
              </span>
            }
          />
        );
      })}
    </ul>
  );
}

export function NewClass({ competitionId, topics }: { competitionId: string; topics: ReadonlyArray<TopicName> }) {
  const [open, setOpen] = useState(false);

  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <DialogTrigger className="ps-3 pe-3.5">
          <IconPlus aria-hidden />
          New class
        </DialogTrigger>
      }
      title="New class"
      description={dialogDescription}
    >
      <ClassForm competitionId={competitionId} topics={topics} onDone={() => setOpen(false)} />
    </FormDialog>
  );
}

function TopicSelect({
  label,
  value,
  onChange,
  topics,
}: {
  label: string;
  value: number;
  onChange: (position: number) => void;
  topics: ReadonlyArray<TopicName>;
}) {
  const items = topics.map((topic, index) => ({ value: String(index + 1), label: `${index + 1}. ${topic.name}` }));

  return (
    <Field className="min-w-0 flex-1">
      <FieldLabel>{label}</FieldLabel>
      <Select items={items} value={String(value)} onValueChange={(next) => next && onChange(Number(next))}>
        <SelectTrigger className="justify-between">
          <SelectValue className="truncate" />
          <IconChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

function ClassForm({
  competitionId,
  topics,
  current,
  onDone,
}: {
  competitionId: string;
  topics: ReadonlyArray<TopicName>;
  current?: Class;
  onDone: () => void;
}) {
  const create = useMutation(createClassMutation(competitionId));
  const update = useMutation(updateClassMutation(competitionId));
  const save = current ? update : create;

  const [form, setForm] = useState({
    name: current?.name ?? "",
    description: current?.description ?? "",
    first: current?.first_position ?? 1,
    last: current ? current.first_position + current.topic_count - 1 : topics.length,
  });

  const change = (patch: Partial<typeof form>) => {
    setForm((previous) => ({ ...previous, ...patch }));
    save.reset();
  };

  const body = {
    name: form.name.trim(),
    description: form.description.trim(),
    first_position: form.first,
    topic_count: form.last - form.first + 1,
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();

        if (current) {
          update.mutate({ id: current.id, ...body }, { onSuccess: onDone });
        } else {
          create.mutate(body, { onSuccess: onDone });
        }
      }}
    >
      <Field>
        <FieldLabel>Name</FieldLabel>
        <Input
          autoFocus
          autoComplete="off"
          placeholder="Youth"
          required
          maxLength={100}
          value={form.name}
          onValueChange={(name) => change({ name })}
        />
      </Field>
      <Field>
        <FieldLabel>Description</FieldLabel>
        <Textarea
          autoResize
          maxLength={2000}
          placeholder="Optional, such as who it's for"
          value={form.description}
          onValueChange={(description) => change({ description })}
        />
      </Field>
      <div className="flex gap-3">
        <TopicSelect
          label="First topic"
          value={form.first}
          topics={topics}
          onChange={(first) => change({ first, last: Math.max(first, form.last) })}
        />
        <TopicSelect
          label="Last topic"
          value={form.last}
          topics={topics}
          onChange={(last) => change({ last, first: Math.min(last, form.first) })}
        />
      </div>
      <FormError className="-mt-2">
        {save.isError &&
          errorText(
            save.error,
            { ClassRangeInvalid: "The range has to be within the event's topics." },
            "Couldn't save the class. Try again.",
          )}
      </FormError>
      <Button
        type="submit"
        data-variant="solid"
        className="self-end"
        disabled={save.isPending || !body.name || topics.length === 0}
      >
        {current ? "Save" : "Add class"}
      </Button>
    </form>
  );
}
