import type * as Html from "effect/ui/html/Html";
import { ConfirmDialogView } from "./ConfirmDialog.ts";
import { Section } from "./Section.ts";
import { UiButton } from "./ui/kit.ts";

export const DeleteDangerSectionView = <M>(
  h: Html.H<M>,
  opts: {
    readonly id?: string | undefined;
    readonly key: string;
    readonly open: boolean;
    readonly title: string;
    readonly description: string;
    readonly triggerLabel: string;
    readonly dialogTitle: string;
    readonly dialogDescription: string;
    readonly confirmLabel: string;
    readonly pending?: boolean | undefined;
    readonly error?: string | null | undefined;
    readonly onOpenChange: (open: boolean) => M;
    readonly onConfirm: M;
  },
) =>
  h.div.style({ display: "contents" }).children(
    Section(h, {
      id: opts.id,
      tone: "danger",
      title: opts.title,
      description: opts.description,
      children: h.p.class("text-sm text-muted-foreground").children("This action is permanent and can't be undone."),
      footer: UiButton(h, {
        variant: "destructive",
        onClick: opts.onOpenChange(true),
        children: opts.triggerLabel,
      }),
    }),
    ConfirmDialogView(h, {
      key: `${opts.key}-confirm`,
      open: opts.open,
      title: opts.dialogTitle,
      description: opts.dialogDescription,
      action: opts.confirmLabel,
      pending: opts.pending,
      error: opts.error,
      onOpenChange: opts.onOpenChange,
      onConfirm: opts.onConfirm,
    }),
  );
