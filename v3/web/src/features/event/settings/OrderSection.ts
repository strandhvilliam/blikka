import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import type { Topic } from "@/api/topics.ts";
import { Section } from "@/components/Section.ts";
import { MinutesInput, TopicOrderRadio } from "@/components/TopicOrder.ts";
import { AppRoute } from "@/routes/routes.ts";

export type TopicOrderValue = "all" | "sequence" | "separately";

export const OrderSection = <M>(
  h: Html.H<M>,
  opts: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly topics: ReadonlyArray<Topic>;
    readonly order: TopicOrderValue;
    readonly minutes: number | null;
    readonly canWrite: boolean;
    readonly onOrderChange: (value: TopicOrderValue) => M;
    readonly onMinutesChange: (value: number | null) => M;
  },
) => {
  const orderId = h.id("order");
  const minutesId = h.id("minutes");
  const timed = opts.order === "all" ? opts.topics.filter((topic) => topic.opens_at) : [];

  return Section(h, {
    id: h.id("order-heading"),
    title: "Topics",
    description: "How the topics open for each participant.",
    hint: "Changes apply to everyone right away, also people partway through.",
    children: [
      h.div.class("flex flex-col gap-3").children(
        h.p.attr("id", orderId).class("text-sm font-medium").children("How do the topics open?"),
        TopicOrderRadio(h, {
          labelledBy: orderId,
          value: opts.order,
          disabled: !opts.canWrite,
          onChange: opts.onOrderChange,
        }),
      ),
      opts.order === "sequence"
        ? h.div.class("flex flex-col gap-1.5").children(
            h.p.attr("id", minutesId).class("text-sm font-medium").children("Time limit per topic"),
            MinutesInput(h, {
              labelledBy: minutesId,
              value: opts.minutes,
              disabled: !opts.canWrite,
              onChange: opts.onMinutesChange,
            }),
            h.p
              .class("text-sm text-muted-foreground")
              .children("Minutes from when the topic unlocks. Leave it empty for no limit."),
          )
        : null,
      opts.order === "separately"
        ? h.p.class("text-sm text-muted-foreground").children(
            "Give each topic its times on the ",
            h.a
              .attr(
                "href",
                AppRoute.EventTopics.href({
                  params: { orgSlug: opts.orgSlug, eventSlug: opts.competition.slug },
                }),
              )
              .children("Topics page"),
            ". A topic without its own opening opens with submissions.",
          )
        : null,
      opts.order === "all" && timed.length > 0
        ? h.p.class("text-sm text-muted-foreground").children("Saving clears the topics' own opening times.")
        : null,
    ],
  });
};
