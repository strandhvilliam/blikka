import type * as Html from "effect/ui/html/Html";
import type { LiveCompetition } from "@/api/live.ts";
import { IconCheck } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { clockTime, type NumberedTopic, replaceable } from "../LivePage.logic.ts";
import type { FocusUploadPhase } from "./FocusUpload.logic.ts";

export const FocusUploadRing = <M>(
  h: Html.H<M>,
  opts: { readonly phase: FocusUploadPhase; readonly percent: number; readonly label: string },
) => {
  const circumference = 2 * Math.PI * 22;
  const rounded = Math.round(opts.percent);
  const confirmed = opts.phase === "confirmed" || opts.phase === "leaving";

  const statusText = confirmed
    ? m.live_handed_in()
    : opts.phase === "committing"
      ? m.live_verifying()
      : `${m.live_uploading_short()} ${rounded}%`;

  const container = confirmed
    ? h.div.attr("role", "status").attr("aria-live", "polite")
    : h.div
        .attr("role", "progressbar")
        .attr("data-slot", "progress")
        .attr("aria-label", opts.label)
        .attr("aria-valuemin", "0")
        .attr("aria-valuemax", "100")
        .attr("aria-valuenow", String(rounded));

  return container
    .class(
      `absolute inset-0 flex min-w-0 flex-col items-center justify-center gap-2.5 text-white backdrop-blur-[3px] transition-[opacity,background-color] duration-240 ease-(--ease-snappy) starting:opacity-0 ${
        confirmed ? "bg-[rgb(16_32_22/0.48)]" : "bg-black/45"
      }`,
    )
    .children(
      h.div.class("relative grid size-14 place-items-center").children(
        h.div
          .attr("aria-hidden", "true")
          .class(
            `absolute inset-0 rounded-full bg-[rgb(53_150_88/0.92)] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.22),0_8px_24px_rgb(0_0_0/0.28)] transition-[opacity,transform] duration-250 ease-(--ease-snappy) ${
              confirmed ? "scale-100 opacity-100" : "opacity-0 motion-safe:scale-85"
            }`,
          ),
        h.svg
          .attrs({ "aria-hidden": "true", viewBox: "0 0 56 56" })
          .class(
            `size-14 -rotate-90 transition-opacity duration-150 ease-out ${confirmed ? "opacity-0" : "opacity-100"}`,
          )
          .children(
            h.circle.attrs({
              cx: "28",
              cy: "28",
              r: "22",
              fill: "none",
              stroke: "currentColor",
              "stroke-opacity": "0.26",
              "stroke-width": "3",
            }),
            h.circle.attrs({
              cx: "28",
              cy: "28",
              r: "22",
              fill: "none",
              stroke: "currentColor",
              "stroke-width": "3",
              "stroke-linecap": "round",
              "stroke-dasharray": String(circumference),
              "stroke-dashoffset": String(circumference * (1 - opts.percent / 100)),
            }),
          ),
        h.svg
          .attrs({
            "aria-hidden": "true",
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            "stroke-width": "2.6",
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
          })
          .class(
            `absolute size-7 transition-[opacity,transform] duration-240 ease-(--ease-snappy) ${
              confirmed ? "scale-100 opacity-100" : "opacity-0 motion-safe:scale-90"
            }`,
          )
          .children(
            h.path
              .attrs({
                d: "M5.5 12.5l4.2 4.2L18.5 7.5",
                "stroke-dasharray": "28",
                "stroke-dashoffset": confirmed ? "0" : "28",
              })
              .class(
                "motion-safe:transition-[stroke-dashoffset] motion-safe:duration-[280ms] motion-safe:delay-[40ms] motion-safe:ease-(--ease-snappy)",
              ),
          ),
      ),
      h.span.class("font-mono text-xs tracking-wider uppercase tabular-nums").children(statusText),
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
