import type { UiChild } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";
import type { IconRenderer } from "./icons.ts";

export const EmptyState = <M>(
  h: Html.H<M>,
  opts: {
    readonly icon: IconRenderer;
    readonly title: string;
    readonly description: UiChild<M>;
    readonly children?: UiChild<M> | undefined;
  },
) =>
  h.div.class("flex flex-col items-center gap-1 px-6 py-12 text-center").children(
    h.span
      .attr("data-slot", "viewfinder")
      .class("mb-3")
      .children(opts.icon(h, { class: "size-5", stroke: 1.5 })),
    h.p.class("font-medium").children(opts.title),
    h.p.class("max-w-sm text-sm text-balance text-muted-foreground").children(opts.description),
    opts.children ? h.div.class("mt-4").children(opts.children) : null,
  );

export const Count = <M>(h: Html.H<M>, children: UiChild<M>) =>
  h.span
    .class("rounded-[6px] bg-muted px-1.5 py-px font-mono text-[0.6875rem] text-muted-foreground")
    .children(children);
