import type * as Html from "effect/ui/html/Html";
import type { LiveCompetition } from "@/api/live.ts";
import { IconCheck } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { clockTime, type NumberedTopic, replaceable } from "../LivePage.logic.ts";

export const FocusUploadRing = <M>(h: Html.H<M>, opts: { readonly percent: number; readonly label: string }) => {
  const circumference = 2 * Math.PI * 18;
  const rounded = Math.round(opts.percent);

  return h.div
    .attr("role", "progressbar")
    .attr("data-slot", "progress")
    .attr("aria-label", opts.label)
    .attr("aria-valuemin", "0")
    .attr("aria-valuemax", "100")
    .attr("aria-valuenow", String(rounded))
    .class(
      "absolute inset-0 flex min-w-0 flex-col items-center justify-center gap-2 bg-black/45 text-white backdrop-blur-[2px] transition-opacity duration-200 starting:opacity-0",
    )
    .children(
      h.svg
        .attrs({ "aria-hidden": "true", viewBox: "0 0 44 44" })
        .class("size-11 -rotate-90")
        .children(
          h.circle.attrs({
            cx: "22",
            cy: "22",
            r: "18",
            fill: "none",
            stroke: "currentColor",
            "stroke-opacity": "0.28",
            "stroke-width": "3",
          }),
          h.circle
            .attrs({
              cx: "22",
              cy: "22",
              r: "18",
              fill: "none",
              stroke: "currentColor",
              "stroke-width": "3",
              "stroke-linecap": "round",
              "stroke-dasharray": String(circumference),
              "stroke-dashoffset": String(circumference * (1 - opts.percent / 100)),
            })
            .class("motion-safe:transition-[stroke-dashoffset] motion-safe:duration-150"),
        ),
      h.span.class("font-mono text-xs tabular-nums").children(`${rounded}%`),
    );
};

export const TopicList = <M>(
  h: Html.H<M>,
  opts: {
    readonly topics: ReadonlyArray<NumberedTopic>;
    readonly competition: LiveCompetition;
    readonly now: Date;
    readonly onReplace: (topic: NumberedTopic) => M;
  },
) => {
  const { topics, competition, now, onReplace } = opts;
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });

  const detail = (topic: NumberedTopic) => {
    if (topic.status === "done") {
      return h.span
        .class("flex items-center gap-1 text-leaf-ink")
        .children(IconCheck(h, { size: 14, stroke: 2.5 }), m.live_done());
    }

    if (topic.status === "missed") {
      return m.live_missed();
    }

    if (topic.status === "locked") {
      return topic.opens_at ? m.live_opens({ at: at(topic.opens_at) }) : m.live_not_open_yet();
    }

    return null;
  };

  return h.ul.class("flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card").children(
    ...topics.map((topic) => {
      const topicDetail = detail(topic);

      return h.li
        .key(topic.id)
        .class("flex min-h-15 items-center gap-3 px-4 py-2.5")
        .children(
          h.span
            .class("w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums")
            .children(String(topic.number).padStart(2, "0")),
          h.div
            .class("flex min-w-0 flex-1 flex-col")
            .children(
              h.span
                .class(
                  `font-medium wrap-anywhere ${topic.status === "locked" || topic.status === "missed" ? "text-muted-foreground" : ""}`,
                )
                .children(topic.name ?? m.live_topic({ n: topic.number })),
              topicDetail ? h.span.class("text-sm text-muted-foreground").children(topicDetail) : null,
            ),
          replaceable(topic, now)
            ? UiButton(h, {
                variant: "ghost",
                class: "h-10 shrink-0 text-muted-foreground",
                onClick: onReplace(topic),
                children: m.live_replace(),
              })
            : null,
        );
    }),
  );
};
