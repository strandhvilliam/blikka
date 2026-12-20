import { toChildren, type UiChild, type UiChildren } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";
import { Dialog } from "effect/ui/kit";
import { IconX } from "./icons.ts";

export const SideSheetView = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly open: boolean;
    readonly title: UiChild<M>;
    readonly description?: UiChild<M> | undefined;
    readonly header?: UiChild<M> | undefined;
    readonly footer?: UiChild<M> | undefined;
    readonly side?: "right" | "left" | undefined;
    readonly class?: string | undefined;
    readonly onOpenChange: (open: boolean) => M;
    readonly children: UiChildren<M>;
  },
) => {
  const side = opts.side ?? "right";

  return Dialog(h, {
    key: opts.key,
    props: { open: opts.open },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Settled: () => undefined,
    },
    view: (dialog) => {
      const body = toChildren(opts.children);

      return h.div.style({ display: "contents" }).children(
        dialog.portal(h.div)?.children(
          dialog.backdrop(
            h.div.attr("data-slot", "dialog-backdrop").class("fixed inset-0 z-50 bg-foreground/18 backdrop-blur-[2px]"),
          ),
          dialog
            .viewport(
              h.div.class(
                `pointer-events-none fixed inset-0 z-50 flex p-3 ${side === "left" ? "justify-start" : "justify-end"}`,
              ),
            )
            .children(
              dialog
                .popup(
                  h.div
                    .attr("data-slot", "side-sheet-content")
                    .attr("data-side", side)
                    .class(
                      `pointer-events-auto flex h-full w-[min(24.5rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[1.125rem] border-0 bg-card text-foreground outline-none ${opts.class ?? ""}`,
                    ),
                )
                .children(
                  h.div
                    .class("flex shrink-0 flex-col gap-3 border-b border-border px-4.5 pt-4.5 pb-3.5")
                    .children(
                      h.div
                        .class("flex items-start justify-between gap-3")
                        .children(
                          h.div
                            .class("flex min-w-0 flex-col gap-0.5")
                            .children(
                              dialog
                                .title(
                                  h.h2
                                    .attr("data-slot", "dialog-title")
                                    .class(
                                      "m-0 text-[0.9375rem] leading-5 font-semibold tracking-[-0.01em] text-foreground",
                                    ),
                                )
                                .children(opts.title),
                              opts.description
                                ? dialog
                                    .description(
                                      h.p
                                        .attr("data-slot", "dialog-description")
                                        .class("m-0 text-xs leading-relaxed text-muted-foreground"),
                                    )
                                    .children(opts.description)
                                : null,
                            ),
                          dialog
                            .close(
                              h.button
                                .attr("type", "button")
                                .attr("data-slot", "dialog-close")
                                .attr("data-variant", "ghost")
                                .attr("aria-label", "Close")
                                .class("-me-1.5 -mt-1.5 size-8 shrink-0 p-0 text-muted-foreground"),
                            )
                            .children(IconX(h, { size: 16 })),
                        ),
                      opts.header ?? null,
                    ),
                  h.div.class("flex-1 overflow-y-auto overscroll-contain px-2.5 pt-2 pb-4").children(...body),
                  opts.footer
                    ? h.div
                        .class(
                          "flex shrink-0 items-center justify-between gap-3 border-t border-border bg-page px-4.5 py-3 text-xs text-muted-foreground",
                        )
                        .children(opts.footer)
                    : null,
                ),
            ),
        ),
      );
    },
  });
};
