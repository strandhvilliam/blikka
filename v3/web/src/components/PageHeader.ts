import type { UiChild } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";

export const PageHeader = <M, R = never>(
  h: Html.H<M>,
  opts: {
    readonly title: UiChild<M>;
    readonly count?: number | undefined;
    readonly description?: UiChild<M> | undefined;
    readonly actions?: UiChild<M, R> | undefined;
  },
) =>
  h.header
    .class("flex flex-wrap items-center gap-x-6 gap-y-4")
    .children(
      h.div
        .class("flex min-w-[min(100%,16rem)] flex-1 flex-col gap-1")
        .children(
          h.h1
            .class("text-[1.375rem] leading-7 font-semibold tracking-[-0.02em] wrap-anywhere")
            .children(
              opts.title,
              opts.count
                ? h.span
                    .class("ms-2 align-[0.125rem] font-mono text-sm font-normal text-muted-foreground")
                    .children(String(opts.count))
                : null,
            ),
          opts.description ? h.p.class("text-sm text-muted-foreground").children(opts.description) : null,
        ),
      opts.actions !== undefined ? h.div.class("flex shrink-0 items-center gap-2").children(opts.actions) : null,
    );
