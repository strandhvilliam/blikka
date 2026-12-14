import type { UiChild } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleCheckFilled,
  IconCircleX,
  IconClock,
  IconPencil,
  type IconRenderer,
} from "./icons.ts";

export type StatusTone = "draft" | "upcoming" | "live" | "closed" | "success" | "warning" | "failure";

const tones: Readonly<Record<StatusTone, { readonly icon: IconRenderer | null; readonly className: string }>> = {
  draft: { icon: IconPencil, className: "border border-dashed border-muted-foreground/60 text-muted-foreground" },
  upcoming: { icon: IconClock, className: "bg-blue-hour/12 text-blue-hour-ink" },
  live: { icon: null, className: "bg-safelight/12 text-safelight-ink" },
  closed: { icon: IconCircleCheck, className: "bg-muted text-muted-foreground" },
  success: { icon: IconCircleCheckFilled, className: "bg-leaf/12 text-leaf-ink" },
  warning: { icon: IconAlertTriangle, className: "bg-golden-hour/14 text-golden-hour-ink" },
  failure: { icon: IconCircleX, className: "bg-burn/12 text-burn" },
};

export const StatusPill = <M>(
  h: Html.H<M>,
  opts: {
    readonly tone: StatusTone;
    readonly children: UiChild<M>;
    readonly class?: string | undefined;
  },
) => {
  const { icon, className } = tones[opts.tone];

  return h.span
    .class(
      `inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${className} ${opts.class ?? ""}`,
    )
    .children(
      icon
        ? icon(h, { size: 13, stroke: 2.25, class: "shrink-0" })
        : h.span
            .attr("aria-hidden", "true")
            .class("grid size-[13px] shrink-0 place-items-center")
            .children(h.span.attr("data-live", "").class("size-1.5 rounded-full bg-safelight")),
      opts.children,
    );
};
