import type * as Html from "effect/ui/html/Html";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { Juror } from "@/api/jurors.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { IconAlertTriangle, IconPhoto, IconPlus } from "@/components/icons.ts";
import { roundLabel, roundNumber, roundState } from "@/lib/rounds.ts";
import { AppRoute } from "@/routes/routes.ts";
import { assigneesBySlice, roundCoverage, type SliceAssignee, type SliceCoverage } from "./coverage.logic.ts";
import { ProgressRing } from "./ProgressRing.ts";

// mock: seeded Picsum preview stands in for the leading photo until summary endpoints return cover submission keys.
const categoryCoverUrl = (seed: string) => `https://picsum.photos/seed/${seed}/640/400`;

const assigneeTitle = (assignee: SliceAssignee): string => {
  if (assignee.status === "done") {
    return `${assignee.name} · Submitted`;
  }

  if (assignee.status === "in_progress") {
    return `${assignee.name} · ${assignee.votes} picked`;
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
      return { text: "Submitted", toneClass: "font-medium text-leaf-ink" };
    }

    if (singleAssignee.status === "in_progress") {
      return { text: `${singleAssignee.votes} picked`, toneClass: "font-medium text-blue-hour-ink" };
    }

    return { text: "Not started", toneClass: "text-muted-foreground" };
  }

  const count = `${slice.done}/${slice.assigned}`;

  if (slice.done === slice.assigned) {
    return { text: count, toneClass: "font-medium text-leaf-ink" };
  }

  if (slice.done > 0 || slice.inProgress > 0) {
    return { text: count, toneClass: "font-medium text-foreground" };
  }

  return { text: count, toneClass: "text-muted-foreground" };
};

type ResultCardItem =
  | {
      readonly kind: "slice";
      readonly key: string;
      readonly label: string;
      readonly tag: string | null;
      readonly href: string;
      readonly hasVotes: boolean;
      readonly slice: SliceCoverage;
      readonly assignees: ReadonlyArray<SliceAssignee>;
    }
  | {
      readonly kind: "whole";
      readonly key: string;
      readonly label: string;
      readonly tag: string | null;
      readonly href: string;
      readonly hasVotes: boolean;
      readonly voted: number;
      readonly isDraft: boolean;
      readonly isJury: boolean;
      readonly assignees: ReadonlyArray<SliceAssignee>;
      readonly done: number;
      readonly total: number;
      readonly hasActive: boolean;
      readonly assignmentKey: string;
    };

export const ResultsOverview = <M>(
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
    readonly onAssignSlice?: ((assignmentKey: string) => M) | undefined;
  },
) => {
  const { competition, rounds, jurors, topics, classes, divisions, canWrite, now, onAssignSlice } = opts;
  const nowDate = new Date(now);
  const hasPhotoAndSeries = rounds.some((r) => r.target === "photo") && rounds.some((r) => r.target === "series");
  const names = { topics, classes, divisions, rounds };

  const items: Array<ResultCardItem> = [];

  for (const round of rounds) {
    const state = roundState(round, nowDate);
    const isFollowUp = round.source_round_id !== null;
    const label = roundLabel(round, names);

    const tag = isFollowUp
      ? `Round ${roundNumber(round, rounds)}`
      : round.voters === "participants"
        ? "Participant voting"
        : hasPhotoAndSeries && round.target === "series"
          ? "Series"
          : null;

    if (round.voters === "jury") {
      const coverage = roundCoverage({ round, jurors, topics, classes, divisions, rounds });
      const sliceMap = assigneesBySlice({ round, jurors });

      if (coverage.slices.length > 0) {
        for (const slice of coverage.slices) {
          items.push({
            kind: "slice",
            key: `${round.id}:${slice.id}`,
            label: slice.label,
            tag,
            href: AppRoute.EventJudgingRound.href({
              params: {
                organizationId: competition.organization_id,
                competitionId: competition.id,
                roundId: round.id,
              },
              search: { slice: slice.id },
            }),
            hasVotes: slice.done > 0 || slice.inProgress > 0,
            slice,
            assignees: sliceMap.get(slice.id) ?? [],
          });
        }

        continue;
      }

      const wholeAssignees = sliceMap.get(round.id) ?? [];

      items.push({
        kind: "whole",
        key: round.id,
        label,
        tag,
        href: AppRoute.EventJudgingRound.href({
          params: {
            organizationId: competition.organization_id,
            competitionId: competition.id,
            roundId: round.id,
          },
        }),
        hasVotes: coverage.finishedBallots > 0 || wholeAssignees.some((a) => a.status === "in_progress"),
        voted: round.voted,
        isDraft: state === "Draft",
        isJury: true,
        assignees: wholeAssignees,
        done: coverage.finishedBallots,
        total: coverage.totalBallots,
        hasActive: wholeAssignees.some((a) => a.status === "in_progress"),
        assignmentKey: `${round.id}:::`,
      });

      continue;
    }

    items.push({
      kind: "whole",
      key: round.id,
      label,
      tag,
      href: AppRoute.EventJudgingRound.href({
        params: {
          organizationId: competition.organization_id,
          competitionId: competition.id,
          roundId: round.id,
        },
      }),
      hasVotes: round.voted > 0,
      voted: round.voted,
      isDraft: state === "Draft",
      isJury: false,
      assignees: [],
      done: 0,
      total: 0,
      hasActive: false,
      assignmentKey: `${round.id}:::`,
    });
  }

  return h.div.class("grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3").children(
    ...items.map((item) => {
      const uncovered = item.kind === "slice" ? item.slice.assigned === 0 : item.isJury && item.assignees.length === 0;
      const singleAssignee = item.assignees.length === 1 ? item.assignees[0] : undefined;

      const status =
        item.kind === "slice"
          ? sliceStatusMeta(item.slice, singleAssignee)
          : uncovered
            ? { text: "No juror", toneClass: "font-medium text-golden-hour-ink" }
            : item.isJury
              ? { text: `${item.done}/${item.total}`, toneClass: "text-muted-foreground" }
              : item.isDraft
                ? { text: "Draft", toneClass: "text-muted-foreground" }
                : { text: `${item.voted} voted`, toneClass: "text-muted-foreground" };

      const assignmentKey = item.kind === "slice" ? item.slice.assignmentKey : item.assignmentKey;

      const progressIcon = uncovered
        ? IconAlertTriangle(h, { size: 14, class: "shrink-0 text-golden-hour" })
        : item.kind === "slice"
          ? ProgressRing(h, {
              done: item.slice.done,
              total: item.slice.assigned,
              size: 14,
              active: item.slice.inProgress > 0,
            })
          : item.isJury
            ? ProgressRing(h, {
                done: item.done,
                total: item.total,
                size: 14,
                active: item.hasActive,
              })
            : null;

      return h.article
        .key(item.key)
        .class(
          uncovered
            ? "group relative flex flex-col overflow-hidden rounded-xl border border-dashed border-golden-hour/45 bg-golden-hour/[0.03] transition-colors hover:border-golden-hour"
            : "group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-foreground/25",
        )
        .children(
          h.div.class("relative aspect-[16/10] w-full overflow-hidden bg-page").children(
            item.hasVotes
              ? h.img
                  .attrs({
                    src: categoryCoverUrl(item.key),
                    alt: item.label,
                    loading: "lazy",
                  })
                  .class("size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]")
              : h.div
                  .class("flex size-full flex-col items-center justify-center gap-1.5 px-4 text-center")
                  .children(
                    uncovered
                      ? IconAlertTriangle(h, { size: 20, class: "text-golden-hour/80" })
                      : IconPhoto(h, { size: 20, class: "text-muted-foreground/45" }),
                    h.span
                      .class(uncovered ? "text-xs font-medium text-golden-hour-ink" : "text-xs text-muted-foreground")
                      .children(uncovered ? "No juror assigned" : "Waiting for votes"),
                  ),
            item.tag
              ? h.span
                  .class(
                    "absolute top-2.5 right-2.5 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs",
                  )
                  .children(item.tag)
              : null,
          ),
          h.div.class("flex flex-1 flex-col justify-between gap-3 p-3.5").children(
            h.div
              .class("flex items-center justify-between gap-2")
              .children(
                h.a
                  .attr("href", item.href)
                  .class(
                    "truncate text-sm font-semibold text-foreground no-underline after:absolute after:inset-0 group-hover:underline",
                  )
                  .children(item.label),
                h.span
                  .class("inline-flex shrink-0 items-center gap-1.5")
                  .children(
                    progressIcon,
                    h.span.class(`text-xs tabular-nums ${status.toneClass}`).children(status.text),
                  ),
              ),
            h.div.class("flex min-h-6 items-center justify-between gap-2").children(
              uncovered && canWrite && onAssignSlice
                ? h.button
                    .attr("type", "button")
                    .class(
                      "relative z-10 inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-golden-hour/35 bg-golden-hour/10 px-2 text-xs font-medium text-golden-hour-ink transition-colors hover:border-golden-hour",
                    )
                    .on("click", onAssignSlice(assignmentKey))
                    .children(IconPlus(h, { size: 12 }), "Assign juror")
                : singleAssignee
                  ? h.span
                      .class("inline-flex min-w-0 items-center gap-1.5")
                      .children(
                        AssigneeChip(h, singleAssignee),
                        h.span.class("truncate text-xs text-muted-foreground").children(singleAssignee.name),
                      )
                  : item.assignees.length > 1
                    ? h.div
                        .class("flex items-center gap-1")
                        .children(...item.assignees.map((entry) => AssigneeChip(h, entry)))
                    : h.span
                        .class("text-xs text-muted-foreground")
                        .children(item.kind === "whole" && !item.isJury ? "Participant voting" : ""),
            ),
          ),
        );
    }),
  );
};
