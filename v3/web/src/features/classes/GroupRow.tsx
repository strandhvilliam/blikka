import { type ReactNode, useRef, useState } from "react";
import { MenuItem, MenuSeparator } from "@ui-sdk/react/menu";
import { ActionsMenu, DeleteMenuItem } from "@/components/ActionsMenu.tsx";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { FormDialog } from "@/components/FormDialog.tsx";
import { plural } from "@/lib/format.ts";

// A class or a division in its list: its name, how many registered in it, and a menu to edit or delete it. One
// that participants have registered in can't be deleted.
export function GroupRow<T>({
  entry,
  detail,
  canWrite,
  edit,
  form,
  onDelete,
  deleteFailure,
}: {
  entry: { name: string; participants: number };
  detail?: string;
  canWrite: boolean;
  edit: { label: string; title: string; description: string };
  form: (onDone: () => void) => ReactNode;
  onDelete: () => Promise<T>;
  deleteFailure: string;
}) {
  const [action, setAction] = useState<"edit" | "delete">();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => setAction(undefined);

  return (
    <li className="flex min-h-12 items-center gap-2 px-5 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium wrap-anywhere">{entry.name}</span>
        {detail && <span className="text-sm text-muted-foreground wrap-anywhere">{detail}</span>}
      </div>
      <span className="shrink-0 text-sm text-muted-foreground">{plural(entry.participants, "participant")}</span>
      {canWrite && (
        <>
          <ActionsMenu ref={trigger} label={`Actions for ${entry.name}`}>
            <MenuItem onSelect={() => setAction("edit")}>{edit.label}</MenuItem>
            <MenuSeparator />
            <DeleteMenuItem
              blocked={entry.participants > 0 ? "Participants have registered in it" : null}
              onSelect={() => setAction("delete")}
            />
          </ActionsMenu>
          <FormDialog
            open={action === "edit"}
            onOpenChange={(open) => !open && close()}
            title={edit.title}
            description={edit.description}
            finalFocus={() => trigger.current}
          >
            {form(close)}
          </FormDialog>
          <ConfirmDialog
            open={action === "delete"}
            onOpenChange={(open) => !open && close()}
            title={`Delete ${entry.name}?`}
            description="Participants can no longer pick it."
            action="Delete"
            onConfirm={onDelete}
            finalFocus={() => trigger.current}
            failure={deleteFailure}
          />
        </>
      )}
    </li>
  );
}
