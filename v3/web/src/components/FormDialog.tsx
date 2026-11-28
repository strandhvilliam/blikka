import type { ReactNode } from "react";
import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";

// A dialog around a form. The form is its own component passed as children: it mounts when the dialog opens and
// unmounts when it has closed, so its fields and its mutation start clean every time without any resetting.
export function FormDialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  finalFocus,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // A DialogTrigger, when the dialog has its own button.
  trigger?: ReactNode;
  title: string;
  description?: ReactNode;
  finalFocus?: () => HTMLElement | null;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger}
      <DialogBackdrop />
      <DialogContent finalFocus={finalFocus} className={className}>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
        {children}
      </DialogContent>
    </Dialog>
  );
}
