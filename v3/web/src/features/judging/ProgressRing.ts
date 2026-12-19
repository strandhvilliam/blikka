import type * as Html from "effect/ui/html/Html";
import { IconCircleCheckFilled } from "@/components/icons.ts";

export const ProgressRing = <M>(
  h: Html.H<M>,
  opts: {
    readonly done: number;
    readonly total: number;
    readonly size?: number | undefined;
    readonly active?: boolean | undefined;
  },
) => {
  const size = opts.size ?? 14;
  const complete = opts.total > 0 && opts.done >= opts.total;

  if (complete) {
    return IconCircleCheckFilled(h, { size, class: "shrink-0 text-leaf" });
  }

  const ratio = opts.total > 0 ? Math.min(1, Math.max(0, opts.done / opts.total)) : 0;
  const radius = 5.5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return h.svg
    .attrs({
      xmlns: "http://www.w3.org/2000/svg",
      width: String(size),
      height: String(size),
      viewBox: "0 0 16 16",
      fill: "none",
      "aria-hidden": "true",
    })
    .class(`shrink-0 ${ratio > 0 ? "text-foreground" : opts.active ? "text-blue-hour" : "text-muted-foreground/45"}`)
    .children(
      h.circle.attrs({
        cx: "8",
        cy: "8",
        r: String(radius),
        stroke: "currentColor",
        "stroke-width": "1.75",
        opacity: ratio > 0 ? "0.2" : "0.65",
      }),
      ratio > 0
        ? h.circle.attrs({
            cx: "8",
            cy: "8",
            r: String(radius),
            stroke: "currentColor",
            "stroke-width": "1.75",
            "stroke-linecap": "round",
            "stroke-dasharray": circumference.toFixed(2),
            "stroke-dashoffset": dashOffset.toFixed(2),
            transform: "rotate(-90 8 8)",
          })
        : opts.active
          ? h.circle.attrs({
              cx: "8",
              cy: "8",
              r: "2.25",
              fill: "currentColor",
            })
          : null,
    );
};
