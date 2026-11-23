import { IconDots, IconPlus, IconTags } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import { isApiError } from "@/api/client.ts";
import {
  type Division,
  createDivisionMutation,
  deleteDivisionMutation,
  updateDivisionMutation,
} from "@/api/divisions.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";

export function DivisionList({
  competitionId,
  divisions,
  canWrite,
}: {
  competitionId: string;
  divisions: ReadonlyArray<Division>;
  canWrite: boolean;
}) {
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
        <DivisionRow key={entry.id} competitionId={competitionId} entry={entry} canWrite={canWrite} />
      ))}
    </ul>
  );
}

function DivisionRow({
  competitionId,
  entry,
  canWrite,
}: {
  competitionId: string;
  entry: Division;
  canWrite: boolean;
}) {
  const remove = useMutation(deleteDivisionMutation(competitionId));
  const [action, setAction] = useState<"edit" | "delete">();
  const trigger = useRef<HTMLButtonElement>(null);
  const inUse = entry.participants > 0;

  return (
    <li className="flex min-h-12 items-center gap-2 px-5 py-2.5">
      <span className="min-w-0 flex-1 font-medium wrap-anywhere">{entry.name}</span>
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
              <MenuItem onSelect={() => setAction("edit")}>Rename</MenuItem>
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
          <DivisionDialog
            competitionId={competitionId}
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
              isApiError(remove.error, "DivisionHasParticipants")
                ? "Participants have registered in this division, so it can't be deleted."
                : "Couldn't delete the division. Try again."
            }
          />
        </>
      )}
    </li>
  );
}

export function NewDivision({ competitionId }: { competitionId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button data-variant="solid" className="rounded-full ps-3 pe-3.5" onClick={() => setOpen(true)}>
        <IconPlus aria-hidden />
        New division
      </Button>
      <DivisionDialog competitionId={competitionId} open={open} onOpenChange={setOpen} />
    </>
  );
}

function DivisionDialog({
  competitionId,
  current,
  open,
  onOpenChange,
  finalFocus,
}: {
  competitionId: string;
  current?: Division;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus?: () => HTMLElement | null;
}) {
  const create = useMutation(createDivisionMutation(competitionId));
  const update = useMutation(updateDivisionMutation(competitionId));
  const save = current ? update : create;
  const [name, setName] = useState(current?.name ?? "");
  const trimmed = name.trim();

  return (
    <Dialog
      open={open}
      container={typeof document === "undefined" ? undefined : document.body}
      onOpenChange={(next) => {
        onOpenChange(next);

        if (!next) {
          setName(current?.name ?? "");
          save.reset();
        }
      }}
    >
      <DialogBackdrop />
      <DialogContent finalFocus={finalFocus}>
        <DialogTitle>{current ? "Rename division" : "New division"}</DialogTitle>
        <DialogDescription>Participants pick a division when they register.</DialogDescription>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();

            if (current) {
              update.mutate({ id: current.id, name: trimmed }, { onSuccess: () => onOpenChange(false) });
            } else {
              create.mutate(
                { name: trimmed },
                {
                  onSuccess: () => {
                    onOpenChange(false);
                    setName("");
                  },
                },
              );
            }
          }}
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
              onValueChange={(next) => {
                setName(next);
                save.reset();
              }}
            />
          </Field>
          {save.isError && (
            <p role="alert" className="-mt-2 text-sm text-destructive">
              Couldn't save the division. Try again.
            </p>
          )}
          <Button type="submit" data-variant="solid" className="self-end" disabled={save.isPending || !trimmed}>
            {current ? "Save" : "Add division"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
