import { IconX } from "@tabler/icons-react";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";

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
        <DialogClose
          data-variant="ghost"
          aria-label="Close"
          className="absolute top-3 end-3 size-8 p-0 text-muted-foreground hover:text-foreground"
        >
          <IconX aria-hidden size={18} />
        </DialogClose>
        <DialogTitle className="pe-8">{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
        {children}
      </DialogContent>
    </Dialog>
  );
}
