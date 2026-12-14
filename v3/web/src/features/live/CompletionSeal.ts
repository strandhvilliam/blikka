import type * as Html from "effect/ui/html/Html";

// One-shot completion seal: draws the check on mount via @starting-style.
export const CompletionSeal = <M>(h: Html.H<M>) =>
  h.div.class("relative flex size-12 shrink-0 items-center justify-center").children(
    h.span
      .attr("aria-hidden", "true")
      .class(
        "pointer-events-none absolute inset-0 scale-125 rounded-full border border-leaf/30 opacity-0 transition-[opacity,scale] duration-700 ease-(--ease-snappy) motion-safe:starting:scale-95 motion-safe:starting:opacity-70",
      ),
    h.span
      .class(
        "flex size-full items-center justify-center rounded-full bg-leaf/15 text-leaf-ink ring-1 ring-leaf/25 transition-[opacity,scale] duration-300 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:scale-90",
      )
      .children(
        h.svg
          .attrs({ "aria-hidden": "true", viewBox: "0 0 24 24", fill: "none" })
          .class("size-6")
          .children(
            h.path
              .attrs({
                d: "M5.5 12.5l4.2 4.2L18.5 7.5",
                stroke: "currentColor",
                "stroke-width": "2.5",
                "stroke-linecap": "round",
                "stroke-linejoin": "round",
                "stroke-dasharray": "28",
                "stroke-dashoffset": "0",
              })
              .class(
                "motion-safe:transition-[stroke-dashoffset] motion-safe:delay-100 motion-safe:duration-500 motion-safe:ease-(--ease-snappy) motion-safe:starting:[stroke-dashoffset:28]",
              ),
          ),
      ),
  );
