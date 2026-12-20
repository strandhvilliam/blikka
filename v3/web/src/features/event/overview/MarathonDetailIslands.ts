import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { IconCheck, IconCircleCheck } from "@/components/icons.ts";
import { plural, position } from "@/lib/format.ts";
import { AppRoute } from "@/routes/routes.ts";
import type { IslandClassRow, OverviewPhase, ReadinessCheck } from "../OverviewIslands.logic.ts";
import { SegmentedBar } from "../OverviewShared.ts";
import type { MarathonOverviewModel } from "../OverviewSheets.logic.ts";
import { Island, IslandEmptyAdd, IslandLink, roundBadgeClass } from "./IslandChrome.ts";
import { ReadinessIsland } from "./ReadinessIsland.ts";

export const MarathonAttentionIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly phase: OverviewPhase;
    readonly marathon: MarathonOverviewModel;
    readonly readiness: ReadonlyArray<ReadinessCheck>;
    readonly canWrite: boolean;
    readonly onPublish: M;
    readonly onScheduleOpenChange: (open: boolean) => M;
  },
) => {
  const { orgSlug, competition, phase, marathon, readiness, canWrite, onPublish, onScheduleOpenChange } = props;
  const params = { orgSlug, eventSlug: competition.slug };

  if (phase === "draft" || (phase === "upcoming" && marathon.attention.length === 0)) {
    return ReadinessIsland(h, { orgSlug, competition, readiness, canWrite, onPublish, onScheduleOpenChange });
  }

  return Island(h, {
    id: "overview-attention",
    title: "Needs attention",
    badge:
      marathon.attentionCount > 0
        ? h.span
            .class("rounded-full bg-burn/12 px-2 py-0.5 font-mono text-[11px] font-medium text-burn tabular-nums")
            .children(String(marathon.attentionCount))
        : null,
    action: IslandLink(h, {
      href: AppRoute.EventParticipants.href({ params, search: {} }),
      label: "Review all",
    }),
    children:
      marathon.attention.length === 0
        ? h.div
            .class(
              "flex min-h-[10.5rem] flex-1 flex-col items-center justify-center gap-2 rounded-xl bg-muted/30 px-4 py-6 text-center",
            )
            .children(
              IconCircleCheck(h, { size: 22, class: "text-leaf-ink" }),
              h.span.class("text-[13px] font-medium text-foreground").children("All clear"),
              h.span.class("max-w-[26ch] text-xs text-muted-foreground").children("No issues or expiring timers."),
            )
        : h.ul.class("-my-3 divide-y divide-foreground/[0.06]").children(
            ...marathon.attention.slice(0, 5).map((item) =>
              h.li.key(item.id).children(
                h.a
                  .attr("data-slot", "island-row")
                  .attr(
                    "href",
                    item.participantId
                      ? AppRoute.EventParticipant.href({ params: { ...params, participantId: item.participantId } })
                      : AppRoute.EventParticipants.href({ params, search: { query: item.reference } }),
                  )
                  .class("-mx-2.5 flex items-center gap-2.5 rounded-lg px-2.5 py-3 text-[12.5px] no-underline")
                  .children(
                    h.span
                      .attr("aria-hidden", "true")
                      .class(
                        `size-1.5 shrink-0 rounded-full ${item.severity === "critical" ? "bg-burn" : "bg-golden-hour"}`,
                      ),
                    h.span
                      .class("w-[4.5ch] shrink-0 font-mono text-[11.5px] text-muted-foreground tabular-nums")
                      .children(item.reference),
                    h.span.class("min-w-0 flex-1 truncate font-medium text-foreground").children(item.name),
                    h.span
                      .class("flex shrink-0 items-baseline gap-3.5")
                      .children(
                        h.span.class("text-muted-foreground").children(item.issue),
                        h.span
                          .class("min-w-[5ch] text-end font-mono text-[11.5px] text-muted-foreground tabular-nums")
                          .children(item.timeAgo),
                      ),
                  ),
              ),
            ),
          ),
  });
};

export const MarathonClassesIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly phase: OverviewPhase;
    readonly canWrite: boolean;
    readonly classRows: ReadonlyArray<IslandClassRow>;
  },
) => {
  const { orgSlug, competition, phase, canWrite, classRows } = props;
  const params = { orgSlug, eventSlug: competition.slug };
  const isPreStart = phase === "draft" || phase === "upcoming";

  return Island(h, {
    id: "overview-classes",
    title: "Classes",
    action: IslandLink(h, {
      href: AppRoute.EventClasses.href({ params }),
      label: "Manage",
    }),
    children:
      classRows.length === 0
        ? isPreStart
          ? IslandEmptyAdd(h, {
              label: "Add classes",
              hint: "Group participants by duration or category, like 24h, 12h, or Youth.",
              canWrite,
              href: AppRoute.EventClasses.href({ params }),
            })
          : h.div
              .class(
                "flex min-h-[10.5rem] flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-muted/30 px-4 py-6 text-center",
              )
              .children(
                h.span.class("text-[13px] font-medium text-foreground").children("No classes"),
                h.span
                  .class("max-w-[28ch] text-xs text-muted-foreground")
                  .children("All participants compete together across all topics."),
              )
        : h.ul.class("-my-3 divide-y divide-foreground/[0.06]").children(
            ...classRows.slice(0, 5).map((entry) =>
              h.li.key(entry.id).children(
                h.a
                  .attr("data-slot", "island-row")
                  .attr(
                    "href",
                    entry.id.includes("-mock-")
                      ? AppRoute.EventClasses.href({ params })
                      : AppRoute.EventParticipants.href({ params, search: { class_id: entry.id } }),
                  )
                  .class("-mx-2.5 flex flex-col gap-2.5 rounded-lg px-2.5 py-3 no-underline")
                  .children(
                    h.div
                      .class("flex items-baseline justify-between gap-3 text-[13px]")
                      .children(
                        h.span
                          .class("flex min-w-0 items-baseline gap-2.5")
                          .children(
                            h.span.class("truncate font-medium text-foreground").children(entry.name),
                            !isPreStart && entry.errors > 0
                              ? h.span
                                  .class("shrink-0 font-mono text-[11.5px] text-burn tabular-nums")
                                  .children(plural(entry.errors, "flag"))
                              : null,
                          ),
                        isPreStart
                          ? h.span
                              .class(
                                "flex shrink-0 items-baseline gap-3 font-mono text-[11.5px] text-muted-foreground tabular-nums",
                              )
                              .children(
                                entry.topicCount !== null ? h.span(plural(entry.topicCount, "topic")) : null,
                                h.span.class("text-foreground").children(plural(entry.participants, "participant")),
                              )
                          : h.span
                              .class("flex shrink-0 items-baseline gap-3 font-mono tabular-nums")
                              .children(
                                h.span
                                  .class("text-[11.5px] text-muted-foreground")
                                  .children(
                                    `${entry.finished.toLocaleString()} / ${entry.participants.toLocaleString()}`,
                                  ),
                                h.span
                                  .class("w-[3.5ch] text-end text-[12.5px] font-medium text-foreground")
                                  .children(`${entry.pct}%`),
                              ),
                      ),
                    !isPreStart
                      ? SegmentedBar(h, { done: entry.finished, total: entry.participants, maxSegments: 18 })
                      : null,
                  ),
              ),
            ),
          ),
  });
};

export const MarathonTopicsIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly phase: OverviewPhase;
    readonly canWrite: boolean;
    readonly marathon: MarathonOverviewModel;
    readonly topicsSummary: string;
  },
) => {
  const { orgSlug, competition, phase, canWrite, marathon, topicsSummary } = props;
  const params = { orgSlug, eventSlug: competition.slug };
  const isPreStart = phase === "draft" || phase === "upcoming";

  return Island(h, {
    id: "overview-topics",
    title: "Topics",
    badge:
      marathon.topics.length > 0
        ? h.span.class("font-mono text-[11.5px] text-muted-foreground").children(topicsSummary)
        : null,
    action: IslandLink(h, {
      href: AppRoute.EventTopics.href({ params }),
      label: "Manage",
    }),
    children:
      marathon.topics.length === 0
        ? IslandEmptyAdd(h, {
            label: "Add topics",
            hint: "Add the topics participants will photograph. At least one is required to publish.",
            canWrite,
            href: AppRoute.EventTopics.href({ params }),
          })
        : isPreStart
          ? h.ol
              .class(
                "-my-2.5 grid grid-cols-1 gap-x-6 divide-y divide-foreground/[0.06] sm:grid-cols-2 sm:divide-y-0 sm:gap-y-1",
              )
              .children(
                ...marathon.topics.slice(0, 8).map((topic) =>
                  h.li
                    .key(topic.id)
                    .class("flex items-baseline gap-2.5 py-2.5 text-[13px]")
                    .children(
                      h.span
                        .class("w-[2.5ch] shrink-0 font-mono text-[11.5px] text-muted-foreground tabular-nums")
                        .children(position(topic.position)),
                      h.span.class("truncate font-medium text-foreground").children(topic.name),
                    ),
                ),
              )
          : h.ul.class("divide-y divide-foreground/[0.06]").children(
              ...marathon.topics.slice(0, 8).map((topic) =>
                h.li
                  .key(topic.id)
                  .class(
                    "grid grid-cols-[minmax(0,1fr)_auto_11rem_2.75rem] items-center gap-4 py-3 text-[13px] first:pt-0 last:pb-0 max-sm:grid-cols-[minmax(0,1fr)_auto_2.75rem]",
                  )
                  .children(
                    h.span
                      .class("flex min-w-0 items-baseline gap-2.5")
                      .children(
                        h.span
                          .class("w-[2.5ch] shrink-0 font-mono text-[11.5px] text-muted-foreground tabular-nums")
                          .children(position(topic.position)),
                        h.span.class("truncate font-medium text-foreground").children(topic.name),
                      ),
                    h.span
                      .class("text-end font-mono text-[11.5px] text-muted-foreground tabular-nums")
                      .children(`${topic.done.toLocaleString()}/${topic.eligible.toLocaleString()}`),
                    h.div
                      .class("max-sm:hidden")
                      .children(SegmentedBar(h, { done: topic.done, total: topic.eligible, maxSegments: 18 })),
                    h.span
                      .class("text-end font-mono text-[12.5px] text-foreground tabular-nums")
                      .children(`${topic.pct}%`),
                  ),
              ),
            ),
  });
};

export const MarathonJudgingIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly canWrite: boolean;
    readonly marathon: MarathonOverviewModel;
  },
) => {
  const { orgSlug, competition, canWrite, marathon } = props;
  const params = { orgSlug, eventSlug: competition.slug };

  return Island(h, {
    id: "overview-judging",
    title: "Judging",
    action: IslandLink(h, {
      href: AppRoute.EventJudging.href({ params }),
      label: "Open judging",
    }),
    children:
      marathon.rounds.length === 0
        ? IslandEmptyAdd(h, {
            label: "Add judging round",
            hint: "Create a voting round for jurors or participants.",
            canWrite,
            href: AppRoute.EventJudging.href({ params }),
          })
        : h.ul.class("-my-3 divide-y divide-foreground/[0.06]").children(
            ...marathon.rounds.slice(0, 5).map((round) =>
              h.li.key(round.id).children(
                h.a
                  .attr("data-slot", "island-row")
                  .attr("href", AppRoute.EventJudging.href({ params }))
                  .class(
                    "-mx-2.5 flex items-center justify-between gap-3 rounded-lg px-2.5 py-3 text-[12.5px] no-underline",
                  )
                  .children(
                    h.span.class("flex min-w-0 items-center gap-2.5").children(
                      h.span
                        .attr("aria-hidden", "true")
                        .class(`grid size-4 shrink-0 place-items-center rounded-full ${roundBadgeClass[round.state]}`)
                        .children(
                          round.state === "Closed"
                            ? IconCheck(h, { size: 10, stroke: 3 })
                            : h.span.class("size-1.5 rounded-full bg-current"),
                        ),
                      h.span.class("truncate font-medium text-foreground").children(round.name),
                    ),
                    h.span
                      .class(
                        "flex shrink-0 items-center gap-3.5 font-mono text-[11.5px] text-muted-foreground tabular-nums",
                      )
                      .children(
                        h.span(round.note),
                        h.span
                          .class("min-w-[4.5ch] text-end text-foreground")
                          .children(`${round.voted}/${round.entries}`),
                      ),
                  ),
              ),
            ),
          ),
  });
};
