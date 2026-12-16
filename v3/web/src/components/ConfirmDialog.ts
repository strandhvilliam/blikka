import type * as Html from "effect/ui/html/Html";
import { AlertDialog } from "effect/ui/kit";
import { FormError } from "./FormError.ts";
import { UiButton } from "./ui/kit.ts";

export const ConfirmDialogView = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly open: boolean;
    readonly title: string;
    readonly description: string;
    readonly action: string;
    readonly cancel?: string | undefined;
    readonly variant?: "destructive" | "solid" | undefined;
    readonly pending?: boolean | undefined;
    readonly error?: string | null | undefined;
    readonly backdropClass?: string | undefined;
    readonly contentClass?: string | undefined;
    readonly onOpenChange: (open: boolean) => M;
    readonly onConfirm: M;
  },
) =>
  AlertDialog(h, {
    key: opts.key,
    props: { open: opts.open },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => (opts.pending ? undefined : opts.onOpenChange(false)),
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div.style({ display: "contents" }).children(
        dialog.portal(h.div)?.children(
          dialog.backdrop(
            h.div
              .attr("data-slot", "alert-dialog-backdrop")
              .class(`fixed inset-0 z-50 ${opts.backdropClass ?? "bg-background/65! backdrop-blur-md"}`),
          ),
          dialog
            .viewport(h.div.class("fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4"))
            .children(
              dialog
                .popup(
                  h.div
                    .attr("data-slot", "alert-dialog-content")
                    .class(
                      `relative w-full max-w-md rounded-xl border border-border bg-card p-6 text-foreground ${opts.contentClass ?? ""}`,
                    ),
                )
                .children(
                  dialog
                    .title(h.h2.attr("data-slot", "alert-dialog-title").class("text-base font-semibold"))
                    .children(opts.title),
                  dialog
                    .description(
                      h.p.attr("data-slot", "alert-dialog-description").class("mt-2 text-sm text-muted-foreground"),
                    )
                    .children(opts.description),
                  h.div.class("mt-5 flex flex-col gap-4").children(
                    FormError(h, opts.error),
                    h.div.class("flex justify-end gap-2").children(
                      dialog
                        .close(h.button.attr("data-slot", "alert-dialog-close").disabled(Boolean(opts.pending)))
                        .children(opts.cancel ?? "Cancel"),
                      UiButton(h, {
                        variant: opts.variant ?? "destructive",
                        pending: opts.pending,
                        "data-agent-confirm": opts.description,
                        onClick: opts.onConfirm,
                        children: opts.action,
                      }),
                    ),
                  ),
                ),
            ),
        ),
      ),
  });
