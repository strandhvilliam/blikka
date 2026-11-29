import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import { errorText, type ErrorTag } from "@/api/client.ts";
import { FormError } from "./FormError.tsx";

export function ConfirmDialog<T>({
  open,
  onOpenChange,
  title,
  description,
  action,
  onConfirm,
  failure,
  failureMessages,
  finalFocus,
  variant = "destructive",
  cancel = "Cancel",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  action: string;
  onConfirm: () => Promise<T>;
  failure: string;
  failureMessages?: Partial<Record<ErrorTag, string>>;
  finalFocus?: () => HTMLElement | null;
  variant?: "destructive" | "solid";
  cancel?: string;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogBackdrop />
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
        <AlertDialogClose
          data-variant={variant}
          data-agent-confirm={description}
          value="confirm"
          action={onConfirm}
          render={(props, state) => (
            <div className="flex flex-col gap-4">
              <FormError>{state.error ? errorText(state.error, failureMessages ?? {}, failure) : null}</FormError>
              <div className="flex justify-end gap-2">
                <AlertDialogClose>{cancel}</AlertDialogClose>
                <button {...props}>{action}</button>
              </div>
            </div>
          )}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}
