import { toChildren, type UiChild, type UiChildren } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";
import { Drawer } from "effect/ui/kit";
import { m } from "@/paraglide/messages.js";
import { IconX } from "./icons.ts";

export const SheetView = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly open: boolean;
    readonly title: UiChild<M>;
    readonly description?: UiChild<M> | undefined;
    readonly onOpenChange: (open: boolean) => M;
    readonly children: UiChildren<M>;
  },
) =>
  Drawer(h, {
    key: opts.key,
    props: { open: opts.open, swipeDirection: "down" },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Settled: () => undefined,
      Snapped: () => undefined,
    },
    view: (drawer) => {
      const body = toChildren(opts.children);

      return h.div
        .style({ display: "contents" })
        .children(
          drawer
            .portal(h.div)
            ?.children(
              drawer.backdrop(h.div.attr("data-slot", "drawer-backdrop").class("fixed inset-0 z-50 bg-black/40")),
              drawer
                .viewport(h.div.class("fixed inset-0 z-50 flex items-end justify-center"))
                .children(
                  drawer
                    .popup(
                      h.div
                        .attr("data-slot", "drawer-content")
                        .attr("data-side", "bottom")
                        .class(
                          "relative flex max-h-[92svh] w-full max-w-lg flex-col gap-5 overflow-y-auto rounded-t-[1.75rem] border-0 bg-card px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground shadow-none",
                        ),
                    )
                    .children(
                      h.span
                        .attr("aria-hidden", "true")
                        .class("mx-auto h-1.25 w-9 shrink-0 rounded-full bg-foreground/15"),
                      h.div
                        .class("flex flex-col gap-1 pr-10")
                        .children(
                          drawer
                            .title(
                              h.h2
                                .attr("data-slot", "drawer-title")
                                .class("text-xl font-semibold tracking-tight text-balance"),
                            )
                            .children(opts.title),
                          opts.description
                            ? drawer
                                .description(
                                  h.p
                                    .attr("data-slot", "drawer-description")
                                    .class("text-muted-foreground wrap-anywhere"),
                                )
                                .children(opts.description)
                            : null,
                        ),
                      drawer
                        .close(
                          h.button
                            .attr("data-slot", "drawer-close")
                            .attr("data-sheet-close", "")
                            .attr("aria-label", m.live_close())
                            .class(
                              "rounded-full border-0 bg-muted text-muted-foreground shadow-none before:absolute before:-inset-1.5 before:content-['']",
                            ),
                        )
                        .children(IconX(h, { size: 18, stroke: 2.25 })),
                      ...body,
                    ),
                ),
            ),
        );
    },
  });
