import type { UiChild } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";

export const Card = <M, C extends UiChild<M, any> = never>(
  h: Html.H<M>,
  opts: {
    readonly class?: string | undefined;
    readonly children: C;
  },
) => h.div.class(`rounded-xl border border-border bg-card ${opts.class ?? ""}`).children(opts.children);
