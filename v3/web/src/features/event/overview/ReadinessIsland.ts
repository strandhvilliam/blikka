import * as Match from "effect/Match";
import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { IconArrowRight, IconCircleCheckFilled } from "@/components/icons.ts";
import { AppRoute } from "@/routes/routes.ts";
import type { ReadinessCheck } from "../OverviewIslands.logic.ts";
import { Island } from "./IslandChrome.ts";

export const ReadinessIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly readiness: ReadonlyArray<ReadinessCheck>;
    readonly canWrite: boolean;
    readonly onPublish: M;
    readonly onScheduleOpenChange: (open: boolean) => M;
  },
) => {
  const { orgSlug, competition, readiness, canWrite, onPublish, onScheduleOpenChange } = props;
  const params = { orgSlug, eventSlug: competition.slug };
  const doneCount = readiness.filter((check) => check.done).length;
  const allRequiredDone = readiness.filter((check) => check.required).every((check) => check.done);

  const hrefFor = (target: ReadinessCheck["target"]): string | undefined =>
    Match.value(target).pipe(
      Match.when("topics", () => AppRoute.EventTopics.href({ params })),
      Match.when("classes", () => AppRoute.EventClasses.href({ params })),
      Match.when("window", () => undefined),
      Match.when("participants", () => AppRoute.EventParticipants.href({ params, search: {} })),
      Match.when("publish", () => undefined),
      Match.exhaustive,
    );

  return Island(h, {
    id: "overview-readiness",
    title: "Readiness",
    badge: h.span
      .class(`font-mono text-[11px] tabular-nums ${allRequiredDone ? "text-leaf-ink" : "text-muted-foreground"}`)
      .children(`${doneCount}/${readiness.length}`),
    children: h.ul.class("-my-3 divide-y divide-foreground/[0.06]").children(
      ...readiness.map((item) => {
        const href = hrefFor(item.target);

        const content = [
          h.span
            .attr("aria-hidden", "true")
            .class("grid size-4 shrink-0 place-items-center")
            .children(
              item.done
                ? IconCircleCheckFilled(h, { size: 15, class: "text-leaf-ink" })
                : item.required
                  ? h.span.class("size-2 rounded-full bg-golden-hour")
                  : h.span.class("size-2.5 rounded-full border border-dashed border-muted-foreground/55"),
            ),
          h.div
            .class("flex min-w-0 flex-1 flex-col gap-0.5")
            .children(
              h.span
                .class(`text-[13px] font-medium ${item.done ? "text-muted-foreground" : "text-foreground"}`)
                .children(item.label),
              h.span.class("truncate text-[11.5px] text-muted-foreground").children(item.detail),
            ),
          !item.done && canWrite
            ? IconArrowRight(h, { "aria-hidden": true, size: 13, class: "shrink-0 text-muted-foreground" })
            : null,
        ];

        const rowClass =
          "-mx-2.5 flex w-[calc(100%+1.25rem)] items-center gap-3 rounded-lg px-2.5 py-3 text-start no-underline";

        if (href) {
          return h.li.key(item.id).children(
            h.a
              .attr("data-slot", "island-row")
              .attr("href", href)
              .class(rowClass)
              .children(...content),
          );
        }

        if (item.target === "window" && canWrite) {
          return h.li.key(item.id).children(
            h.button
              .attr("type", "button")
              .attr("data-slot", "island-row")
              .on("click", onScheduleOpenChange(true))
              .class(`${rowClass} cursor-pointer`)
              .children(...content),
          );
        }

        if (item.target === "publish" && !item.done && canWrite) {
          return h.li.key(item.id).children(
            h.button
              .attr("type", "button")
              .attr("data-slot", "island-row")
              .on("click", onPublish)
              .class(`${rowClass} cursor-pointer`)
              .children(...content),
          );
        }

        return h.li
          .key(item.id)
          .class(rowClass)
          .children(...content);
      }),
    ),
  });
};
