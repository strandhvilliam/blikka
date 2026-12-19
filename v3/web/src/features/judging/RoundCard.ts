import type * as Html from "effect/ui/html/Html";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { Juror } from "@/api/jurors.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import {
  IconAlertTriangle,
  IconChevronDown,
  IconChevronRight,
  IconCircleCheck,
  IconCircleCheckFilled,
  IconPlus,
} from "@/components/icons.ts";
import { describeRules, poolLabel, type RoundState, roundState, voterLabels } from "@/lib/rounds.ts";
import { AppRoute } from "@/routes/routes.ts";
import {
  assigneesBySlice,
  formatCompactCountdown,
  roundCoverage,
  type SliceAssignee,
  type SliceCoverage,
} from "./coverage.logic.ts";
import { RoundActions } from "./RoundActions.ts";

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

const RoundStatusIndicator = <M>(h: Html.H<M>, state: RoundState) => {
  if (state === "Open") {
    return h.span
      .class("inline-flex items-center gap-1.5 text-xs font-medium text-foreground")
      .children(
        h.span
          .attr("aria-hidden", "true")
          .class("flex size-3.5 items-center justify-center rounded-full bg-leaf/15")
          .children(h.span.class("size-1.5 rounded-full bg-leaf")),
        "Open",
      );
  }

  if (state === "Closed") {
    return h.span
      .class("inline-flex items-center gap-1.5 text-xs text-muted-foreground")
      .children(IconCircleCheck(h, { size: 14, class: "shrink-0 text-muted-foreground/70" }), "Closed");
  }

  return h.span
    .class("inline-flex items-center gap-1.5 text-xs text-muted-foreground")
    .children(
      h.span
        .attr("aria-hidden", "true")
        .class("size-3 shrink-0 rounded-full border border-dashed border-muted-foreground/60"),
      "Draft",
    );
};

const SliceStatusIcon = <M>(h: Html.H<M>, slice: SliceCoverage) => {
  if (slice.assigned === 0) {
    return IconAlertTriangle(h, { size: 14, class: "shrink-0 text-golden-hour" });
  }

  return ProgressRing(h, {
    done: slice.done,
    total: slice.assigned,
    size: 14,
    active: slice.inProgress > 0,
  });
};

const assigneeTitle = (assignee: SliceAssignee): string => {
  if (assignee.status === "done") {
    return `${assignee.name} · Submitted`;
  }

  if (assignee.status === "in_progress") {
    return `${assignee.name} · ${assignee.votes} voted`;
  }

  return `${assignee.name} · Not started`;
};

const assigneeChipClass: Readonly<Record<SliceAssignee["status"], string>> = {
  done: "inline-flex size-5.5 items-center justify-center rounded-full border border-leaf/40 bg-leaf/10 text-[10px] font-medium text-leaf-ink",
  in_progress:
    "inline-flex size-5.5 items-center justify-center rounded-full border border-blue-hour/40 bg-blue-hour/10 text-[10px] font-medium text-blue-hour-ink",
  pending:
    "inline-flex size-5.5 items-center justify-center rounded-full border border-border bg-card text-[10px] font-medium text-muted-foreground",
};

const AssigneeChip = <M>(h: Html.H<M>, assignee: SliceAssignee) =>
  h.span
    .key(assignee.id)
    .attr("title", assigneeTitle(assignee))
    .class(assigneeChipClass[assignee.status])
    .children(assignee.initials);

const sliceStatusMeta = (slice: SliceCoverage, singleAssignee: SliceAssignee | undefined) => {
  if (slice.assigned === 0) {
    return { text: "No juror", toneClass: "font-medium text-golden-hour-ink" };
  }

  if (singleAssignee) {
    if (singleAssignee.status === "done") {
      return { text: "Submitted", toneClass: "text-leaf-ink" };
    }

    if (singleAssignee.status === "in_progress") {
      return { text: `${singleAssignee.votes} voted`, toneClass: "font-medium text-blue-hour-ink" };
    }

    return { text: "Not started", toneClass: "text-muted-foreground" };
  }

  const count = `${slice.done}/${slice.assigned}`;

  if (slice.done === slice.assigned) {
    return { text: count, toneClass: "text-leaf-ink" };
  }

  if (slice.done > 0 || slice.inProgress > 0) {
    return { text: count, toneClass: "text-foreground" };
  }

  return { text: count, toneClass: "text-muted-foreground" };
};

const SliceSubRow = <M>(
  h: Html.H<M>,
  opts: {
    readonly slice: SliceCoverage;
    readonly href: string;
    readonly assignees: ReadonlyArray<SliceAssignee>;
    readonly canWrite: boolean;
    readonly onAssignSlice?: ((assignmentKey: string) => M) | undefined;
  },
) => {
  const { slice, href, assignees, canWrite, onAssignSlice } = opts;
  const uncovered = slice.assigned === 0;
  const isDone = slice.assigned > 0 && slice.done === slice.assigned;
  const singleAssignee = assignees.length === 1 ? assignees[0] : undefined;
  const status = sliceStatusMeta(slice, singleAssignee);

  return h.li
    .key(slice.id)
    .class(
      "group relative flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2.5 pr-4 pl-10 transition-colors hover:bg-page/70",
    )
    .children(
      h.a
        .attr("href", href)
        .class("flex min-w-0 flex-1 items-center gap-2.5 no-underline after:absolute after:inset-0")
        .children(
          SliceStatusIcon(h, slice),
          h.span
            .class(
              uncovered
                ? "truncate text-[13px] font-medium text-foreground group-hover:underline"
                : isDone
                  ? "truncate text-[13px] text-muted-foreground group-hover:text-foreground group-hover:underline"
                  : "truncate text-[13px] text-foreground group-hover:underline",
            )
            .children(slice.label),
          IconChevronRight(h, {
            size: 13,
            class: "shrink-0 text-muted-foreground/60 opacity-0 transition-opacity group-hover:opacity-100",
          }),
        ),
      h.div.class("flex shrink-0 items-center gap-3").children(
        uncovered
          ? canWrite && onAssignSlice
            ? h.button
                .attr("type", "button")
                .class(
                  "relative z-10 inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-golden-hour/35 bg-golden-hour/10 px-2 text-xs font-medium text-golden-hour-ink transition-colors hover:border-golden-hour",
                )
                .on("click", onAssignSlice(slice.assignmentKey))
                .children(IconPlus(h, { size: 12 }), "Assign juror")
            : null
          : singleAssignee
            ? h.span
                .class("inline-flex items-center gap-1.5")
                .children(
                  AssigneeChip(h, singleAssignee),
                  h.span.class("max-w-40 truncate text-xs text-muted-foreground").children(singleAssignee.name),
                )
            : h.div.class("flex items-center gap-1").children(...assignees.map((entry) => AssigneeChip(h, entry))),
        h.span.class(`min-w-20 text-end text-xs tabular-nums ${status.toneClass}`).children(status.text),
      ),
    );
};

export const RoundsList = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: Competition;
    readonly rounds: ReadonlyArray<Round>;
    readonly jurors: ReadonlyArray<Juror>;
    readonly topics: ReadonlyArray<Topic>;
    readonly classes: ReadonlyArray<Class>;
    readonly divisions: ReadonlyArray<Division>;
    readonly canWrite: boolean;
    readonly now: number;
    readonly collapsedRoundIds: ReadonlyArray<string>;
    readonly onToggleRound: (roundId: string) => M;
    readonly onAssignSlice?: ((assignmentKey: string) => M) | undefined;
  },
) => {
  const {
    competition,
    rounds,
    jurors,
    topics,
    classes,
    divisions,
    canWrite,
    now,
    collapsedRoundIds,
    onToggleRound,
    onAssignSlice,
  } = opts;

  const collapsedSet = new Set(collapsedRoundIds);

  return h.section.class("overflow-hidden rounded-lg border border-border bg-card").children(
    h.ul.class("divide-y divide-border").children(
      ...rounds.map((round) => {
        const href = AppRoute.EventJudgingRound.href({
          params: {
            organizationId: competition.organization_id,
            competitionId: competition.id,
            roundId: round.id,
          },
        });

        const state = roundState(round, new Date(now));
        const countdown = state === "Open" ? formatCompactCountdown(round.closes_at, now) : null;
        const scope = poolLabel(round, { topics, classes, divisions, rounds });
        const entryNoun = round.target === "series" ? "series" : round.entries === 1 ? "photo" : "photos";
        const coverage = round.voters === "jury" ? roundCoverage({ round, jurors, topics, classes, divisions }) : null;
        const hasSlices = coverage !== null && coverage.slices.length > 0;
        const expanded = hasSlices && !collapsedSet.has(round.id);
        const sliceMap = hasSlices ? assigneesBySlice({ round, jurors }) : null;
        const uncoveredCount = coverage ? coverage.uncoveredLabels.length : 0;
        const rulesSummary = `${voterLabels[round.voters]} · ${scope} · ${describeRules(round.rules)}`;

        return h.li.key(round.id).children(
          h.div
            .class(
              "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-page/60",
            )
            .children(
              h.div.class("flex min-w-0 flex-1 items-center gap-2").children(
                hasSlices
                  ? h.button
                      .attr("type", "button")
                      .attr("aria-expanded", expanded ? "true" : "false")
                      .attr("aria-label", `${expanded ? "Collapse" : "Expand"} ${round.name}`)
                      .class(
                        "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                      )
                      .on("click", onToggleRound(round.id))
                      .children(expanded ? IconChevronDown(h, { size: 14 }) : IconChevronRight(h, { size: 14 }))
                  : h.span.attr("aria-hidden", "true").class("size-5 shrink-0"),
                h.a
                  .attr("href", href)
                  .attr("title", rulesSummary)
                  .class("truncate text-sm font-medium text-foreground no-underline hover:underline")
                  .children(round.name),
                h.span
                  .attr("title", rulesSummary)
                  .class("hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:inline")
                  .children(`${round.entries} ${entryNoun}`),
                !expanded && uncoveredCount > 0
                  ? h.span
                      .class("inline-flex shrink-0 items-center gap-1 text-xs font-medium text-golden-hour-ink")
                      .children(IconAlertTriangle(h, { size: 13 }), `${uncoveredCount} unassigned`)
                  : null,
              ),
              h.div.class("flex shrink-0 items-center gap-4").children(
                h.div
                  .class("flex items-center gap-2.5")
                  .children(
                    RoundStatusIndicator(h, state),
                    countdown
                      ? h.span.class("hidden text-xs text-muted-foreground tabular-nums md:inline").children(countdown)
                      : null,
                  ),
                coverage
                  ? h.div.class("flex min-w-16 items-center justify-end gap-1.5").children(
                      ProgressRing(h, {
                        done: coverage.finishedBallots,
                        total: coverage.totalBallots,
                        size: 14,
                        active: coverage.slices.some((s) => s.inProgress > 0),
                      }),
                      h.span
                        .class(
                          coverage.totalBallots > 0 && coverage.finishedBallots === coverage.totalBallots
                            ? "text-xs font-medium text-leaf-ink tabular-nums"
                            : "text-xs font-medium text-foreground tabular-nums",
                        )
                        .children(`${coverage.finishedBallots}/${coverage.totalBallots}`),
                    )
                  : h.span
                      .class("min-w-16 text-end text-xs text-muted-foreground tabular-nums")
                      .children(`${round.voted} voted`),
                h.div.class("flex items-center gap-1.5").children(
                  state !== "Draft"
                    ? h.a
                        .attr("href", href)
                        .class(
                          "inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card pr-2 pl-2.5 text-xs font-medium text-foreground no-underline shadow-2xs transition-colors hover:bg-muted",
                        )
                        .children("Results", IconChevronRight(h, { size: 13, class: "text-muted-foreground" }))
                    : null,
                  canWrite
                    ? RoundActions(h, {
                        key: `card-actions-${round.id}`,
                        props: { round, competition, topics, classes, divisions, compact: true },
                      })
                    : null,
                ),
              ),
            ),
          expanded && coverage && sliceMap
            ? h.ul.class("divide-y divide-border/60 border-t border-border/60 bg-page/30").children(
                ...coverage.slices.map((slice) =>
                  SliceSubRow(h, {
                    slice,
                    href: AppRoute.EventJudgingRound.href({
                      params: {
                        organizationId: competition.organization_id,
                        competitionId: competition.id,
                        roundId: round.id,
                      },
                      search: { slice: slice.id },
                    }),
                    assignees: sliceMap.get(slice.id) ?? [],
                    canWrite,
                    onAssignSlice,
                  }),
                ),
              )
            : null,
        );
      }),
    ),
  );
};
