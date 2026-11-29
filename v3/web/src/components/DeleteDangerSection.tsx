import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { Section } from "./Section.tsx";

export function DeleteDangerSection<T>({
  title,
  description,
  triggerLabel,
  dialogTitle,
  dialogDescription,
  confirmLabel,
  failure,
  onConfirm,
}: {
  title: string;
  description: string;
  triggerLabel: string;
  dialogTitle: string;
  dialogDescription: string;
  confirmLabel: string;
  failure: string;
  onConfirm: () => Promise<T>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Section
        tone="danger"
        title={title}
        description={description}
        footer={
          <Button data-variant="destructive" onClick={() => setOpen(true)}>
            {triggerLabel}
          </Button>
        }
      />
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={dialogTitle}
        description={dialogDescription}
        action={confirmLabel}
        onConfirm={onConfirm}
        failure={failure}
      />
    </>
  );
}
