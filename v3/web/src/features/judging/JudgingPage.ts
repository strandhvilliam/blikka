import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { type Class, ClassesQuery } from "@/api/classes.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { type Division, DivisionsQuery } from "@/api/divisions.ts";
import { JurorsQuery } from "@/api/jurors.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { OpenRoundsBatch, ResultsQuery, type Round, RoundsQuery } from "@/api/rounds.ts";
import { type Topic, TopicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { Counter } from "@/components/Counter.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { IconInfoCircle, IconSettings, IconTrophy } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RoundStateBadge } from "@/components/RoundStateBadge.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { Section } from "@/components/Section.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { NowShared } from "@/lib/now.ts";
import { describeRules, poolLabel, roundState, voterLabels } from "@/lib/rounds.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { JudgingSetup } from "./JudgingSetup.ts";
import { totalSubmissions } from "./judgingSetup.logic.ts";
import { JurorsWorkspace } from "./JurorsWorkspace.ts";
import { NewRound } from "./NewRound.ts";
import { Results } from "./Results.ts";
import { ResultsOverview } from "./ResultsOverview.ts";
import { RoundActions } from "./RoundActions.ts";

type SliceOption = {
  readonly id: string;
  readonly label: string;
};

const slicesForRound = (
  round: Round,
  data: {
    readonly topics: ReadonlyArray<Topic>;
    readonly classes: ReadonlyArray<Class>;
    readonly divisions: ReadonlyArray<Division>;
  },
): Array<SliceOption> => {
  if (round.split_by === "topic") {
    return [...data.topics]
      .sort((a, b) => a.position - b.position)
      .map((topic) => ({ id: topic.id, label: `${topic.position}. ${topic.name}` }));
  }

  if (round.split_by === "class") {
    return data.classes.map((entry) => ({ id: entry.id, label: entry.name }));
  }

  if (round.split_by === "division") {
    return data.divisions.map((entry) => ({ id: entry.id, label: entry.name }));
  }

  return [];
};

const activeSliceId = (round: Round, selected: string | null, slices: ReadonlyArray<SliceOption>): string | null => {
  if (round.split_by === "none" || slices.length === 0) {
    return null;
  }

  if (selected && slices.some((item) => item.id === selected)) {
    return selected;
  }

  return slices[0]!.id;
};

const sliceQueryArgs = (round: Round, sliceId: string | null) => ({
  topicId: round.split_by === "topic" ? (sliceId ?? undefined) : undefined,
  classId: round.split_by === "class" ? (sliceId ?? undefined) : undefined,
  divisionId: round.split_by === "division" ? (sliceId ?? undefined) : undefined,
});

const RefreshJudgingPage = Command.make(
  "judging/RefreshJudgingPage",
  { args: { organizationId: Schema.String, competitionId: Schema.String } },
  ({ organizationId, competitionId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        RoundsQuery.invalidate({ competitionId }),
        JurorsQuery.invalidate({ competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
      ],
      { discard: true, concurrency: 8 },
    ),
);

const JudgingPageProps = Schema.Struct({
  organizationId: Schema.String,
  competitionId: Schema.String,
  initialJurorId: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
});

const JudgingPageModel = Schema.Struct({
  selectedSliceId: Schema.NullOr(Schema.String),
  assignRequest: Schema.NullOr(Schema.Struct({ token: Schema.Number, assignmentKey: Schema.String })),
  settingsOpen: Schema.Boolean,
});

const JudgingPageMessage = UiSchema.TaggedEnum({
  SelectedSlice: { sliceId: Schema.String },
  RequestedAssignSlice: { assignmentKey: Schema.String },
  SetSettingsOpen: { open: Schema.Boolean },
  ClickedOpenAll: { roundIds: Schema.Array(Schema.String) },
  FinishedOpenAll: { opened: Schema.Number, skipped: Schema.Number },
  RetriedQueries: {},
});

export const JudgingPage = Html.component({
  name: "JudgingPage",
  props: JudgingPageProps,
  model: JudgingPageModel,
  message: JudgingPageMessage,
  queries: {
    organization: { query: OrganizationQuery, args: ({ props }) => ({ id: props.organizationId }) },
    competition: { query: CompetitionQuery, args: ({ props }) => ({ id: props.competitionId }) },
    rounds: { query: RoundsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    jurors: { query: JurorsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    topics: { query: TopicsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    classes: { query: ClassesQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    divisions: { query: DivisionsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    singleResults: {
      query: ResultsQuery,
      args: ({ props, model, queries }) => {
        if (
          !AsyncResult.isSuccess(queries.rounds) ||
          queries.rounds.value.length !== 1 ||
          queries.rounds.value[0]!.voters === "jury" ||
          !AsyncResult.isSuccess(queries.topics) ||
          !AsyncResult.isSuccess(queries.classes) ||
          !AsyncResult.isSuccess(queries.divisions)
        ) {
          return undefined;
        }

        const only = queries.rounds.value[0]!;

        const slices = slicesForRound(only, {
          topics: queries.topics.value,
          classes: queries.classes.value,
          divisions: queries.divisions.value,
        });

        const currentSlice = activeSliceId(only, model.selectedSliceId, slices);

        return {
          competitionId: props.competitionId,
          roundId: only.id,
          ...sliceQueryArgs(only, currentSlice),
        };
      },
    },
  },
  reads: { now: NowShared },
}).make({
  init: () => ({
    selectedSliceId: null,
    assignRequest: null,
    settingsOpen: false,
  }),
  update: {
    SelectedSlice: ($, { sliceId }) => $.evolve({ selectedSliceId: sliceId }),
    RequestedAssignSlice: ($, { assignmentKey }) =>
      $.evolve({
        assignRequest: {
          token: ($.model.assignRequest?.token ?? 0) + 1,
          assignmentKey,
        },
      }),
    SetSettingsOpen: ($, { open }) => $.evolve({ settingsOpen: open }),
    ClickedOpenAll: ($, { roundIds }) =>
      $.run(
        OpenRoundsBatch.make({
          competitionId: $.props.competitionId,
          roundIds,
        }).pipe(Command.map(({ opened, skipped }) => JudgingPageMessage.FinishedOpenAll({ opened, skipped }))),
      ),
    FinishedOpenAll: ($, { opened, skipped }) => {
      if (opened === 0) {
        return $.run(toastError("Judging couldn't be opened yet. Make sure photos have been submitted."));
      }

      const suffix = skipped > 0 ? ` (${skipped} skipped with no entries)` : "";

      return $.run(toastSuccess(`Judging is now open${suffix}.`));
    },
    RetriedQueries: ($) =>
      $.run(
        RefreshJudgingPage.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
        }).pipe(Command.asNoop),
      ),
  },
  view: (h, model) => {
    const { organization, competition, rounds, jurors, topics, classes, divisions, singleResults } = h.queries;

    if (
      AsyncResult.isFailure(organization) ||
      AsyncResult.isFailure(competition) ||
      AsyncResult.isFailure(rounds) ||
      AsyncResult.isFailure(jurors) ||
      AsyncResult.isFailure(topics) ||
      AsyncResult.isFailure(classes) ||
      AsyncResult.isFailure(divisions)
    ) {
      return RouteError(h, JudgingPageMessage.RetriedQueries());
    }

    if (
      !AsyncResult.isSuccess(organization) ||
      !AsyncResult.isSuccess(competition) ||
      !AsyncResult.isSuccess(rounds) ||
      !AsyncResult.isSuccess(jurors) ||
      !AsyncResult.isSuccess(topics) ||
      !AsyncResult.isSuccess(classes) ||
      !AsyncResult.isSuccess(divisions)
    ) {
      return RoutePending(h);
    }

    const canWrite = organization.value.permissions.includes("judging:write");
    const competitionData = competition.value;
    const roundsData = rounds.value;
    const jurorsData = jurors.value;
    const topicsData = topics.value;
    const classesData = classes.value;
    const divisionsData = divisions.value;
    const now = h.reads.now;
    const nowDate = new Date(now);
    const submissionsOpen = competitionStatus(competitionData, nowDate) !== "Ended";
    const submissionCount = totalSubmissions(topicsData);
    const draftRounds = roundsData.filter((round) => roundState(round, nowDate) === "Draft");
    const openRounds = roundsData.filter((round) => roundState(round, nowDate) === "Open");
    const openingAll = h.isRunning(OpenRoundsBatch);
    const hasJury = roundsData.some((round) => round.voters === "jury") || jurorsData.length > 0;

    const readinessNote =
      draftRounds.length > 0 && submissionsOpen
        ? h.div
            .class(
              "flex items-center gap-2 rounded-xl border border-border bg-page/70 px-4 py-2.5 text-xs text-muted-foreground",
            )
            .children(
              IconInfoCircle(h, { size: 15, class: "shrink-0" }),
              h.span.children(
                submissionCount > 0
                  ? `Submissions are still open with ${submissionCount} ${submissionCount === 1 ? "photo" : "photos"} uploaded so far. You can add jurors now and open judging whenever you're ready.`
                  : "Submissions are still open. You can add jurors now, then open judging once photos arrive.",
              ),
            )
        : null;

    // Empty state / initial setup
    if (roundsData.length === 0) {
      return h.div.class("flex flex-col gap-5").children(
        PageHeader(h, {
          title: "Judging",
          description: "Choose how winners are picked for this event.",
          actions: canWrite
            ? NewRound(h, {
                key: "new-round",
                props: {
                  competition: competitionData,
                  topics: topicsData,
                  classes: classesData,
                  divisions: divisionsData,
                  buttonLabel: "Custom setup",
                  buttonVariant: "ghost",
                },
              })
            : undefined,
        }),
        canWrite && topicsData.length > 0
          ? JudgingSetup(h, {
              key: `setup-${competitionData.id}`,
              props: {
                competitionId: competitionData.id,
                topics: topicsData,
                classes: classesData,
              },
            })
          : Card(h, {
              children: EmptyState(h, {
                icon: IconTrophy,
                title: "Judging not set up yet",
                description:
                  topicsData.length === 0
                    ? "Add at least one topic before setting up judging."
                    : "Invite a jury to rate or shortlist photos and series, or let participants vote.",
              }),
            }),
      );
    }

    // Pure peer-voting single-round inline mode
    if (roundsData.length === 1 && !hasJury) {
      const only = roundsData[0]!;

      const slices = slicesForRound(only, {
        topics: topicsData,
        classes: classesData,
        divisions: divisionsData,
      });

      const currentSliceId = activeSliceId(only, model.selectedSliceId, slices);
      const currentSlice = slices.find((slice) => slice.id === currentSliceId) ?? null;
      const resultsData = AsyncResult.isSuccess(singleResults) ? singleResults.value : [];

      const scope = poolLabel(only, {
        topics: topicsData,
        classes: classesData,
        divisions: divisionsData,
        rounds: roundsData,
      });

      const entryNoun = only.target === "series" ? "series" : only.entries === 1 ? "photo" : "photos";

      return h.div.class("flex flex-col gap-6").children(
        PageHeader(h, {
          title: h.span.class("flex flex-wrap items-center gap-3").children(only.name, RoundStateBadge(h, only, now)),
          description: `${voterLabels[only.voters]} · ${scope} · ${describeRules(only.rules)}`,
          actions: canWrite
            ? [
                NewRound(h, {
                  key: "add-another-round",
                  props: {
                    competition: competitionData,
                    topics: topicsData,
                    classes: classesData,
                    divisions: divisionsData,
                    buttonLabel: "Add judging",
                    buttonVariant: "ghost",
                  },
                }),
                RoundActions(h, {
                  key: `single-round-actions-${only.id}`,
                  props: {
                    round: only,
                    competition: competitionData,
                    topics: topicsData,
                    classes: classesData,
                    divisions: divisionsData,
                  },
                }),
              ]
            : undefined,
        }),
        readinessNote,
        Card(h, {
          children: h.dl
            .class("grid grid-cols-2 gap-x-8 gap-y-4 p-5 text-sm sm:grid-cols-3")
            .children(
              h.div
                .class("flex flex-col gap-1")
                .children(
                  h.dt.class("text-xs text-muted-foreground").children(only.target === "series" ? "Series" : "Photos"),
                  h.dd.class("font-mono text-base").children(`${only.entries} ${entryNoun}`),
                ),
              h.div
                .class("flex flex-col gap-1")
                .children(
                  h.dt.class("text-xs text-muted-foreground").children("Voted"),
                  h.dd.class("font-mono text-base").children(Counter(h, only.voted)),
                ),
              h.div
                .class("flex flex-col gap-1")
                .children(
                  h.dt.class("text-xs text-muted-foreground").children("Method"),
                  h.dd.children(describeRules(only.rules)),
                ),
            ),
        }),
        Section(h, {
          title: "Voters",
          description: "Participants vote from the event page while voting is open. Their own photos are left out.",
          aside: h.span
            .class("text-sm text-muted-foreground")
            .children(Counter(h, only.voted), ` ${only.voted === 1 ? "has" : "have"} voted`),
        }),
        slices.length > 0
          ? h.div.class("flex flex-wrap gap-2").children(
              ...slices.map((slice) => {
                const active = slice.id === currentSliceId;

                return h.button
                  .key(slice.id)
                  .attr("type", "button")
                  .attr("aria-pressed", active ? "true" : "false")
                  .class(
                    active
                      ? "rounded-full bg-foreground px-3.5 py-1.5 text-xs font-medium text-background"
                      : "rounded-full border border-border bg-card px-3.5 py-1.5 text-xs text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                  )
                  .on("click", JudgingPageMessage.SelectedSlice({ sliceId: slice.id }))
                  .children(slice.label);
              }),
            )
          : null,
        Results(h, {
          key: `single-results-${only.id}-${currentSliceId ?? "all"}`,
          props: {
            round: only,
            organizationId: competitionData.organization_id,
            results: resultsData,
            sliceLabel: currentSlice?.label ?? null,
            canWrite,
          },
        }),
      );
    }

    // Overall status summary for the quiet top bar
    const nextCloseIso = openRounds
      .map((r) => r.closes_at)
      .filter((iso): iso is string => iso !== null)
      .sort()[0];

    const statusLine =
      openRounds.length > 0
        ? nextCloseIso
          ? `Judging is open · Closes ${formatIn(nextCloseIso, competitionData.time_zone)}`
          : "Judging is open"
        : draftRounds.length > 0
          ? "Judging is in draft · Not open to jurors yet"
          : "Judging is closed";

    return h.div.class("flex flex-col gap-6").children(
      h.div
        .class("flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5")
        .children(
          h.div
            .class("flex items-center gap-2 text-xs")
            .children(
              h.span
                .attr("aria-hidden", "true")
                .class(
                  openRounds.length > 0
                    ? "size-2 shrink-0 rounded-full bg-leaf"
                    : draftRounds.length > 0
                      ? "size-2 shrink-0 rounded-full border border-dashed border-muted-foreground"
                      : "size-2 shrink-0 rounded-full bg-muted-foreground/50",
                ),
              h.span.class("font-medium text-foreground").children(statusLine),
            ),
          canWrite
            ? h.div.class("flex items-center gap-2").children(
                draftRounds.length > 0
                  ? UiButton(h, {
                      variant: "solid",
                      disabled: openingAll,
                      pending: openingAll,
                      onClick: JudgingPageMessage.ClickedOpenAll({ roundIds: draftRounds.map((round) => round.id) }),
                      children: "Open judging",
                    })
                  : null,
                UiButton(h, {
                  onClick: JudgingPageMessage.SetSettingsOpen({ open: true }),
                  children: [IconSettings(h, { size: 14 }), "Settings"],
                }),
              )
            : null,
        ),
      readinessNote,
      hasJury
        ? JurorsWorkspace(h, {
            key: `jurors-workspace-${competitionData.id}`,
            props: {
              organizationId: h.props.organizationId,
              competition: competitionData,
              rounds: roundsData,
              jurors: jurorsData,
              topics: topicsData,
              classes: classesData,
              divisions: divisionsData,
              canWrite,
              assignRequest: model.assignRequest,
            },
          })
        : null,
      h.div.class("flex flex-col gap-3").children(
        h.div
          .class("flex flex-wrap items-center justify-between gap-2")
          .children(
            h.h2
              .class("text-[1.375rem] leading-7 font-semibold tracking-[-0.02em] text-foreground")
              .children("Results"),
          ),
        ResultsOverview(h, {
          competition: competitionData,
          rounds: roundsData,
          jurors: jurorsData,
          topics: topicsData,
          classes: classesData,
          divisions: divisionsData,
          canWrite,
          now,
          onAssignSlice: (assignmentKey) => JudgingPageMessage.RequestedAssignSlice({ assignmentKey }),
        }),
      ),
      FormDialogView(h, {
        key: "judging-settings-dialog",
        open: model.settingsOpen,
        onOpenChange: (open) => JudgingPageMessage.SetSettingsOpen({ open }),
        title: "Judging settings",
        description: "Manage deadlines, scoring rules, or add custom judging passes.",
        class: "max-w-xl",
        children: h.div.class("flex flex-col gap-4").children(
          h.ul.class("divide-y divide-border overflow-hidden rounded-lg border border-border bg-card").children(
            ...roundsData.map((round) =>
              h.li
                .key(round.id)
                .class("flex flex-wrap items-center justify-between gap-3 px-4 py-3")
                .children(
                  h.div
                    .class("flex min-w-0 flex-col gap-0.5")
                    .children(
                      h.div
                        .class("flex flex-wrap items-center gap-2")
                        .children(
                          h.span.class("text-sm font-medium text-foreground").children(round.name),
                          RoundStateBadge(h, round, now),
                        ),
                      h.span
                        .class("text-xs text-muted-foreground")
                        .children(`${voterLabels[round.voters]} · ${describeRules(round.rules)}`),
                    ),
                  RoundActions(h, {
                    key: `settings-round-actions-${round.id}`,
                    props: {
                      round,
                      competition: competitionData,
                      topics: topicsData,
                      classes: classesData,
                      divisions: divisionsData,
                      compact: true,
                    },
                  }),
                ),
            ),
          ),
          h.div.class("flex justify-end").children(
            NewRound(h, {
              key: "settings-new-round",
              props: {
                competition: competitionData,
                topics: topicsData,
                classes: classesData,
                divisions: divisionsData,
                buttonLabel: "Add custom pass",
                buttonVariant: "secondary",
              },
            }),
          ),
        ),
      }),
    );
  },
});
