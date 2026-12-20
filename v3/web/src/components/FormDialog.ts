import type { UiChild } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";
import { Dialog } from "effect/ui/kit";
import { IconX } from "./icons.ts";

export const FormDialogView = <M, C extends UiChild<M, any> = never>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly open: boolean;
    readonly title: string;
    readonly description?: UiChild<M> | undefined;
    readonly class?: string | undefined;
    readonly disablePointerDismissal?: boolean | undefined;
    readonly onOpenChange: (open: boolean) => M;
    readonly children: C;
  },
) =>
  Dialog(h, {
    key: opts.key,
    props: opts.disablePointerDismissal ? { open: opts.open, disablePointerDismissal: true } : { open: opts.open },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div
        .style({ display: "contents" })
        .children(
          dialog
            .portal(h.div)
            ?.children(
              dialog.backdrop(
                h.div
                  .attr("data-slot", "dialog-backdrop")
                  .class("fixed inset-0 z-50 bg-background/65! backdrop-blur-md"),
              ),
              dialog
                .viewport(h.div.class("fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4"))
                .children(
                  dialog
                    .popup(
                      h.div
                        .attr("data-slot", "dialog-content")
                        .class(
                          `relative w-full ${opts.class && /\bmax-w-/.test(opts.class) ? "" : "max-w-md"} overflow-y-auto rounded-xl border border-border bg-card p-6 text-foreground focus-visible:outline-none ${opts.class ?? ""}`,
                        ),
                    )
                    .children(
                      h.div
                        .class("flex items-start justify-between gap-3")
                        .children(
                          h.div
                            .class("flex flex-col gap-1.5")
                            .children(
                              dialog
                                .title(
                                  h.h2.attr("data-slot", "dialog-title").class("text-base leading-6 font-semibold"),
                                )
                                .children(opts.title),
                              opts.description
                                ? dialog
                                    .description(
                                      h.p
                                        .attr("data-slot", "dialog-description")
                                        .class("m-0 text-sm leading-relaxed text-muted-foreground"),
                                    )
                                    .children(opts.description)
                                : null,
                            ),
                          dialog
                            .close(
                              h.button
                                .attr("data-slot", "dialog-close")
                                .attr("data-variant", "ghost")
                                .attr("aria-label", "Close")
                                .class("-me-1.5 -mt-1 size-8 shrink-0 p-0 text-muted-foreground"),
                            )
                            .children(IconX(h, { size: 16 })),
                        ),
                      h.div.class("mt-5 flex flex-col gap-4").children(opts.children),
                    ),
                ),
            ),
        ),
  });
