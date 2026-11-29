import { IconPlus } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { DialogTrigger } from "@ui-sdk/react/dialog";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import {
  type Division,
  createDivisionMutation,
  deleteDivisionMutation,
  updateDivisionMutation,
} from "@/api/divisions.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { FormDialog } from "@/components/FormDialog.tsx";
import { FormError } from "@/components/FormError.tsx";
import { GroupRow, ListHeader } from "./GroupRow.tsx";

const dialogDescription = "Participants pick a division when they register.";

export function DivisionList({
  competitionId,
  divisions,
  canWrite,
}: {
  competitionId: string;
  divisions: ReadonlyArray<Division>;
  canWrite: boolean;
}) {
  const remove = useMutation(deleteDivisionMutation(competitionId));

  const [active, setActive] = useState<{
    kind: "edit" | "delete";
    entry: Division;
    trigger: HTMLButtonElement | null;
  }>();

  if (divisions.length === 0) {
    return (
      <p className="px-5 py-4 text-sm text-muted-foreground">
        No divisions yet. Add some, such as phone and camera, to have participants pick one when they register.
      </p>
    );
  }

  return (
    <>
      <ul className="flex flex-col divide-y divide-border">
        <ListHeader name="Division" canWrite={canWrite} />
        {divisions.map((entry) => (
          <GroupRow
            key={entry.id}
            entry={entry}
            canWrite={canWrite}
            editLabel="Rename"
            onEdit={(trigger) => setActive({ kind: "edit", entry, trigger })}
            onDelete={(trigger) => setActive({ kind: "delete", entry, trigger })}
          />
        ))}
      </ul>
      <FormDialog
        open={active?.kind === "edit"}
        onOpenChange={(open) => !open && setActive(undefined)}
        title="Rename division"
        description={dialogDescription}
        finalFocus={() => active?.trigger ?? null}
      >
        {active?.kind === "edit" && (
          <DivisionForm competitionId={competitionId} current={active.entry} onDone={() => setActive(undefined)} />
        )}
      </FormDialog>
      <ConfirmDialog
        open={active?.kind === "delete"}
        onOpenChange={(open) => !open && setActive(undefined)}
        title={active ? `Delete ${active.entry.name}?` : ""}
        description="Participants can no longer pick it."
        action="Delete division"
        onConfirm={() => (active ? remove.mutateAsync(active.entry.id) : Promise.resolve())}
        finalFocus={() => active?.trigger ?? null}
        failure="Couldn't delete the division. Try again."
        failureMessages={{
          DivisionHasParticipants: "Participants have registered in this division, so it can't be deleted.",
        }}
      />
    </>
  );
}

export function NewDivision({ competitionId }: { competitionId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <DialogTrigger className="ps-3 pe-3.5">
          <IconPlus aria-hidden />
          New division
        </DialogTrigger>
      }
      title="New division"
      description={dialogDescription}
    >
      <DivisionForm competitionId={competitionId} onDone={() => setOpen(false)} />
    </FormDialog>
  );
}

function DivisionForm({
  competitionId,
  current,
  onDone,
}: {
  competitionId: string;
  current?: Division;
  onDone: () => void;
}) {
  const create = useMutation(createDivisionMutation(competitionId));
  const update = useMutation(updateDivisionMutation(competitionId));
  const save = current ? update : create;
  const [name, setName] = useState(current?.name ?? "");
  const trimmed = name.trim();

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();

        if (current) {
          update.mutate({ id: current.id, name: trimmed }, { onSuccess: onDone });
        } else {
          create.mutate({ name: trimmed }, { onSuccess: onDone });
        }
      }}
      onChange={() => save.isError && save.reset()}
    >
      <Field>
        <FieldLabel>Name</FieldLabel>
        <Input
          autoFocus
          autoComplete="off"
          placeholder="Phone"
          required
          maxLength={100}
          value={name}
          onValueChange={setName}
        />
      </Field>
      <FormError className="-mt-2">{save.isError && "Couldn't save the division. Try again."}</FormError>
      <Button type="submit" data-variant="solid" className="self-end" disabled={save.isPending || !trimmed}>
        {current ? "Save" : "Add division"}
      </Button>
    </form>
  );
}
