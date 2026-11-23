import { IconChevronDown, IconDots, IconPlus, IconUsersGroup } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { Textarea } from "@ui-sdk/react/textarea";
import { isApiError } from "@/api/client.ts";
import { type Class, createClassMutation, deleteClassMutation, updateClassMutation } from "@/api/classes.ts";
import type { Topic } from "@/api/topics.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";

type TopicName = Pick<Topic, "name">;

export const classRange = (entry: Pick<Class, "first_position" | "topic_count">, topics: ReadonlyArray<TopicName>) => {
  const last = entry.first_position + entry.topic_count - 1;
  const first = topics[entry.first_position - 1];
  const final = topics[last - 1];
  const numbers = entry.topic_count === 1 ? `Topic ${last}` : `Topics ${entry.first_position}–${last}`;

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
  if (classes.length === 0) {
    return (
      <EmptyState
        icon={IconUsersGroup}
        title="No classes"
        description="Every participant gets every topic. Add classes to let participants pick one, each with its own range of topics."
      />
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {classes.map((entry) => (
        <ClassRow key={entry.id} competitionId={competitionId} entry={entry} topics={topics} canWrite={canWrite} />
      ))}
    </ul>
  );
}

function ClassRow({
  competitionId,
  entry,
  topics,
  canWrite,
}: {
  competitionId: string;
  entry: Class;
  topics: ReadonlyArray<TopicName>;
  canWrite: boolean;
}) {
  const remove = useMutation(deleteClassMutation(competitionId));
  const [action, setAction] = useState<"edit" | "delete">();
  const trigger = useRef<HTMLButtonElement>(null);
  const inUse = entry.participants > 0;

  return (
    <li className="flex min-h-12 items-center gap-2 px-5 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium wrap-anywhere">{entry.name}</span>
        <span className="text-sm text-muted-foreground wrap-anywhere">{classRange(entry, topics)}</span>
      </div>
      <span className="shrink-0 text-sm text-muted-foreground">
        {entry.participants} {entry.participants === 1 ? "participant" : "participants"}
      </span>
      {canWrite && (
        <>
          <Menu>
            <MenuTrigger
              ref={trigger}
              aria-label={`Actions for ${entry.name}`}
              className="size-8 shrink-0 border-transparent bg-transparent p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <IconDots aria-hidden />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem onSelect={() => setAction("edit")}>Edit</MenuItem>
              <MenuSeparator />
              <MenuItem destructive disabled={inUse} label="Delete" onSelect={() => setAction("delete")}>
                {inUse ? (
                  <span className="flex flex-col py-1">
                    Delete
                    <span className="text-xs text-muted-foreground">Participants have registered in it</span>
                  </span>
                ) : (
                  "Delete"
                )}
              </MenuItem>
            </MenuContent>
          </Menu>
          <ClassDialog
            competitionId={competitionId}
            topics={topics}
            current={entry}
            open={action === "edit"}
            onOpenChange={(open) => !open && setAction(undefined)}
            finalFocus={() => trigger.current}
          />
          <ConfirmDialog
            open={action === "delete"}
            onOpenChange={(open) => !open && setAction(undefined)}
            title={`Delete ${entry.name}?`}
            description="Participants can no longer pick it."
            action="Delete"
            onConfirm={() => remove.mutateAsync(entry.id)}
            finalFocus={() => trigger.current}
            failure={
              isApiError(remove.error, "ClassHasParticipants")
                ? "Participants have registered in this class, so it can't be deleted."
                : "Couldn't delete the class. Try again."
            }
          />
        </>
      )}
    </li>
  );
}

export function NewClass({ competitionId, topics }: { competitionId: string; topics: ReadonlyArray<TopicName> }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button data-variant="solid" className="rounded-full ps-3 pe-3.5" onClick={() => setOpen(true)}>
        <IconPlus aria-hidden />
        New class
      </Button>
      <ClassDialog competitionId={competitionId} topics={topics} open={open} onOpenChange={setOpen} />
    </>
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

function ClassDialog({
  competitionId,
  topics,
  current,
  open,
  onOpenChange,
  finalFocus,
}: {
  competitionId: string;
  topics: ReadonlyArray<TopicName>;
  current?: Class;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus?: () => HTMLElement | null;
}) {
  const create = useMutation(createClassMutation(competitionId));
  const update = useMutation(updateClassMutation(competitionId));
  const save = current ? update : create;

  const initial = () => ({
    name: current?.name ?? "",
    description: current?.description ?? "",
    first: current?.first_position ?? 1,
    last: current ? current.first_position + current.topic_count - 1 : topics.length,
  });

  const [form, setForm] = useState(initial);

  const change = (patch: Partial<ReturnType<typeof initial>>) => {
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
    <Dialog
      open={open}
      container={typeof document === "undefined" ? undefined : document.body}
      onOpenChange={(next) => {
        onOpenChange(next);

        if (!next) {
          setForm(initial());
          save.reset();
        }
      }}
    >
      <DialogBackdrop />
      <DialogContent finalFocus={finalFocus}>
        <DialogTitle>{current ? "Edit class" : "New class"}</DialogTitle>
        <DialogDescription>Participants pick a class when they register, and get only its topics.</DialogDescription>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const done = { onSuccess: () => onOpenChange(false) };

            if (current) {
              update.mutate({ id: current.id, ...body }, done);
            } else {
              create.mutate(body, {
                onSuccess: () => {
                  onOpenChange(false);
                  setForm(initial());
                },
              });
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
          {save.isError && (
            <p role="alert" className="-mt-2 text-sm text-destructive">
              {isApiError(save.error, "ClassRangeInvalid")
                ? "The range has to be within the event's topics."
                : "Couldn't save the class. Try again."}
            </p>
          )}
          <Button
            type="submit"
            data-variant="solid"
            className="self-end"
            disabled={save.isPending || !body.name || topics.length === 0}
          >
            {current ? "Save" : "Add class"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
