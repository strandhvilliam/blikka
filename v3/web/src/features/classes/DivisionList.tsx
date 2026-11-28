import { IconPlus, IconTags } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { DialogTrigger } from "@ui-sdk/react/dialog";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { errorText } from "@/api/client.ts";
import {
  type Division,
  createDivisionMutation,
  deleteDivisionMutation,
  updateDivisionMutation,
} from "@/api/divisions.ts";
import { EmptyState } from "@/components/EmptyState.tsx";
import { FormDialog } from "@/components/FormDialog.tsx";
import { FormError } from "@/components/FormError.tsx";
import { GroupRow } from "./GroupRow.tsx";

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

  if (divisions.length === 0) {
    return (
      <EmptyState
        icon={IconTags}
        title="No divisions"
        description="Add divisions, such as phone and camera, to have participants pick one when they register."
      />
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {divisions.map((entry) => (
        <GroupRow
          key={entry.id}
          entry={entry}
          canWrite={canWrite}
          edit={{ label: "Rename", title: "Rename division", description: dialogDescription }}
          form={(onDone) => <DivisionForm competitionId={competitionId} current={entry} onDone={onDone} />}
          onDelete={() => remove.mutateAsync(entry.id)}
          deleteFailure={errorText(
            remove.error,
            { DivisionHasParticipants: "Participants have registered in this division, so it can't be deleted." },
            "Couldn't delete the division. Try again.",
          )}
        />
      ))}
    </ul>
  );
}

export function NewDivision({ competitionId }: { competitionId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <DialogTrigger data-variant="solid" className="ps-3 pe-3.5">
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
