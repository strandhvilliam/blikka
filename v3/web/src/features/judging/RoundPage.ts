import { formatDistanceToNow } from "date-fns";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Select } from "effect/ui/kit";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { type Class, ClassesQuery } from "@/api/classes.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { type Division, DivisionsQuery } from "@/api/divisions.ts";
import { JurorsQuery } from "@/api/jurors.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { ResultsQuery, type Round, RoundsQuery } from "@/api/rounds.ts";
import { type Topic, TopicsQuery } from "@/api/topics.ts";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCircleCheckFilled,
} from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RoundStateBadge } from "@/components/RoundStateBadge.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { whileOpen } from "@/lib/live.ts";
import { NowShared } from "@/lib/now.ts";
import { describeRules, poolLabel, roundState, voterLabels } from "@/lib/rounds.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { AppRoute } from "@/routes/routes.ts";
import { assigneesBySlice, roundCoverage, type SliceAssignee, type SliceCoverage } from "./coverage.logic.ts";
import { Results } from "./Results.ts";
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

const RefreshRoundLive = Command.make(
  "judging/RefreshRoundLive",
  {
    args: {
      competitionId: Schema.String,
      roundId: Schema.String,
      includeJurors: Schema.Boolean,
      topicId: Schema.UndefinedOr(Schema.String),
      classId: Schema.UndefinedOr(Schema.String),
      divisionId: Schema.UndefinedOr(Schema.String),
    },
  },
  ({ competitionId, roundId, includeJurors, topicId, classId, divisionId }) =>
    Effect.all(
      [
        RoundsQuery.invalidate({ competitionId }),
        ResultsQuery.invalidate({ competitionId, roundId, topicId, classId, divisionId }),
        ...(includeJurors ? [JurorsQuery.invalidate({ competitionId })] : []),
      ],
      { discard: true, concurrency: 8 },
    ),
);

const RefreshRoundPage = Command.make(
  "judging/RefreshRoundPage",
  {
    args: {
      organizationId: Schema.String,
      competitionId: Schema.String,
      roundId: Schema.String,
      topicId: Schema.UndefinedOr(Schema.String),
      classId: Schema.UndefinedOr(Schema.String),
      divisionId: Schema.UndefinedOr(Schema.String),
    },
  },
  ({ organizationId, competitionId, roundId, topicId, classId, divisionId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        RoundsQuery.invalidate({ competitionId }),
        JurorsQuery.invalidate({ competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
        ResultsQuery.invalidate({ competitionId, roundId, topicId, classId, divisionId }),
      ],
      { discard: true, concurrency: 8 },
    ),
);

const RoundPageProps = Schema.Struct({
  organizationId: Schema.String,
  competitionId: Schema.String,
  roundId: Schema.String,
  initialSliceId: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
});

const RoundPageModel = Schema.Struct({
  selectedSliceId: Schema.NullOr(Schema.String),
  sliceSelectOpen: Schema.Boolean,
  filterJurorId: Schema.NullOr(Schema.String),
});

const RoundPageMessage = UiSchema.TaggedEnum({
  SelectedSlice: { sliceId: Schema.String },
  SetSliceSelectOpen: { open: Schema.Boolean },
  ToggledJurorFilter: { jurorId: Schema.String },
  PolledRound: {},
  RetriedQueries: {},
});

const sliceQueryArgs = (round: Round, sliceId: string | null) => ({
  topicId: round.split_by === "topic" ? (sliceId ?? undefined) : undefined,
  classId: round.split_by === "class" ? (sliceId ?? undefined) : undefined,
  divisionId: round.split_by === "division" ? (sliceId ?? undefined) : undefined,
});

const renderSliceDot = <M>(h: Html.H<M>, coverage: SliceCoverage | undefined) => {
  if (!coverage) {
    return null;
  }

  if (coverage.assigned === 0) {
    return h.span.attr("aria-hidden", "true").class("size-1.5 shrink-0 rounded-full bg-golden-hour");
  }

  if (coverage.done === coverage.assigned) {
    return IconCircleCheckFilled(h, { size: 13, class: "shrink-0 text-leaf" });
  }

  if (coverage.inProgress > 0 || coverage.done > 0) {
    return h.span.attr("aria-hidden", "true").class("size-1.5 shrink-0 rounded-full bg-blue-hour");
  }

  return h.span.attr("aria-hidden", "true").class("size-1.5 shrink-0 rounded-full border border-muted-foreground/50");
};

const assigneeStatusText = (assignee: SliceAssignee) => {
  if (assignee.status === "done") {
    return { text: "Submitted", toneClass: "text-leaf-ink" };
  }

  if (assignee.status === "in_progress") {
    return { text: `${assignee.votes} voted`, toneClass: "text-blue-hour-ink" };
  }

  return { text: "Not started", toneClass: "text-muted-foreground" };
};

export const RoundPage = Html.component({
  name: "RoundPage",
  props: RoundPageProps,
  model: RoundPageModel,
  message: RoundPageMessage,
  queries: {
    organization: { query: OrganizationQuery, args: ({ props }) => ({ id: props.organizationId }) },
    competition: { query: CompetitionQuery, args: ({ props }) => ({ id: props.competitionId }) },
    rounds: { query: RoundsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    jurors: { query: JurorsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    topics: { query: TopicsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    classes: { query: ClassesQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    divisions: { query: DivisionsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    results: {
      query: ResultsQuery,
      args: ({ props, model, queries }) => {
        if (
          !AsyncResult.isSuccess(queries.rounds) ||
          !AsyncResult.isSuccess(queries.topics) ||
          !AsyncResult.isSuccess(queries.classes) ||
          !AsyncResult.isSuccess(queries.divisions)
        ) {
          return undefined;
        }

        const round = queries.rounds.value.find((entry) => entry.id === props.roundId);

        if (!round) {
          return undefined;
        }

        const slices = slicesForRound(round, {
          topics: queries.topics.value,
          classes: queries.classes.value,
          divisions: queries.divisions.value,
        });

        const currentSlice = activeSliceId(round, model.selectedSliceId, slices);

        return {
          competitionId: props.competitionId,
          roundId: props.roundId,
          ...sliceQueryArgs(round, currentSlice),
        };
      },
    },
  },
  reads: { now: NowShared },
}).make({
  init: ($) => ({
    selectedSliceId: $.props.initialSliceId ?? null,
    sliceSelectOpen: false,
    filterJurorId: null,
  }),
  update: {
    SelectedSlice: ($, { sliceId }) =>
      $.evolve({ selectedSliceId: sliceId, sliceSelectOpen: false, filterJurorId: null }),
    SetSliceSelectOpen: ($, { open }) => $.evolve({ sliceSelectOpen: open }),
    ToggledJurorFilter: ($, { jurorId }) =>
      $.evolve({ filterJurorId: $.model.filterJurorId === jurorId ? null : jurorId }),
    PolledRound: ($) => {
      const round = AsyncResult.isSuccess($.queries.rounds)
        ? $.queries.rounds.value.find((entry) => entry.id === $.props.roundId)
        : undefined;

      const slices =
        round &&
        AsyncResult.isSuccess($.queries.topics) &&
        AsyncResult.isSuccess($.queries.classes) &&
        AsyncResult.isSuccess($.queries.divisions)
          ? slicesForRound(round, {
              topics: $.queries.topics.value,
              classes: $.queries.classes.value,
              divisions: $.queries.divisions.value,
            })
          : [];

      const currentSlice = round ? activeSliceId(round, $.model.selectedSliceId, slices) : null;

      return $.run(
        RefreshRoundLive.make({
          competitionId: $.props.competitionId,
          roundId: $.props.roundId,
          includeJurors: round?.voters === "jury",
          ...(round
            ? sliceQueryArgs(round, currentSlice)
            : { topicId: undefined, classId: undefined, divisionId: undefined }),
        }).pipe(Command.asNoop),
      );
    },
    RetriedQueries: ($) =>
      $.run(
        RefreshRoundPage.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
          roundId: $.props.roundId,
          topicId: undefined,
          classId: undefined,
          divisionId: undefined,
        }).pipe(Command.asNoop),
      ),
  },
  subscriptions: ({ props, queries }) => {
    const round = AsyncResult.isSuccess(queries.rounds)
      ? queries.rounds.value.find((entry) => entry.id === props.roundId)
      : undefined;

    const interval = whileOpen(round);

    return interval !== undefined
      ? [
          Subscription.make("poll-round", [props.competitionId, props.roundId], () =>
            Stream.tick(interval).pipe(Stream.drop(1), Stream.as(RoundPageMessage.PolledRound())),
          ),
        ]
      : [];
  },
  view: (h, model) => {
    const { organization, competition, rounds, jurors, topics, classes, divisions, results } = h.queries;

    if (
      AsyncResult.isFailure(organization) ||
      AsyncResult.isFailure(competition) ||
      AsyncResult.isFailure(rounds) ||
      AsyncResult.isFailure(jurors) ||
      AsyncResult.isFailure(topics) ||
      AsyncResult.isFailure(classes) ||
      AsyncResult.isFailure(divisions)
    ) {
      return RouteError(h, RoundPageMessage.RetriedQueries());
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

    const round = rounds.value.find((entry) => entry.id === h.props.roundId);

    if (!round) {
      return RouteNotFound(h);
    }

    if (AsyncResult.isFailure(results)) {
      return RouteError(h, RoundPageMessage.RetriedQueries());
    }

    if (!AsyncResult.isSuccess(results)) {
      return RoutePending(h);
    }

    const competitionData = competition.value;
    const canWrite = organization.value.permissions.includes("judging:write");
    const now = h.reads.now;
    const state = roundState(round, new Date(now));
    const at = (iso: string) => formatIn(iso, competitionData.time_zone);

    const slices = slicesForRound(round, {
      topics: topics.value,
      classes: classes.value,
      divisions: divisions.value,
    });

    const currentSliceId = activeSliceId(round, model.selectedSliceId, slices);
    const currentSliceIndex = slices.findIndex((slice) => slice.id === currentSliceId);
    const currentSlice = currentSliceIndex >= 0 ? slices[currentSliceIndex]! : null;
    const prevSlice = currentSliceIndex > 0 ? slices[currentSliceIndex - 1] : undefined;

    const nextSlice =
      currentSliceIndex >= 0 && currentSliceIndex < slices.length - 1 ? slices[currentSliceIndex + 1] : undefined;

    const coverage =
      round.voters === "jury"
        ? roundCoverage({
            round,
            jurors: jurors.value,
            topics: topics.value,
            classes: classes.value,
            divisions: divisions.value,
          })
        : null;

    const coverageBySliceId = new Map(coverage?.slices.map((slice) => [slice.id, slice]) ?? []);
    const assigneeMap = round.voters === "jury" ? assigneesBySlice({ round, jurors: jurors.value }) : null;
    const currentAssignees = assigneeMap?.get(currentSliceId ?? round.id) ?? [];

    const activeFilterJuror = model.filterJurorId
      ? (currentAssignees.find((assignee) => assignee.id === model.filterJurorId) ?? null)
      : null;

    const isRating = round.rules.method === "rating";
    const isSeries = round.target === "series";
    const totalEntries = results.value.length;
    const votedEntries = results.value.filter((entry) => entry.votes > 0).length;
    const entryNoun = isSeries ? "series" : totalEntries === 1 ? "photo" : "photos";

    const timingPart =
      state === "Draft"
        ? "Not opened yet"
        : state === "Closed" && round.closes_at
          ? `Closed ${formatDistanceToNow(new Date(round.closes_at), { addSuffix: true })}`
          : round.closes_at
            ? `Closes ${at(round.closes_at)}`
            : round.opens_at
              ? `Opened ${at(round.opens_at)}`
              : null;

    const judgingHref = AppRoute.EventJudging.href({
      params: { organizationId: competitionData.organization_id, competitionId: competitionData.id },
    });

    const jurorChips =
      round.voters === "participants"
        ? h.span.class("text-xs text-muted-foreground tabular-nums").children(`${round.voted} participants voted`)
        : currentAssignees.length === 0
          ? h.a
              .attr("href", judgingHref)
              .class(
                "inline-flex items-center gap-1.5 rounded-full border border-golden-hour/35 bg-golden-hour/10 px-3 py-1 text-xs font-medium text-golden-hour-ink no-underline transition-colors hover:border-golden-hour",
              )
              .children(IconAlertTriangle(h, { size: 13, class: "shrink-0" }), "No juror assigned · Assign")
          : h.div.class("flex flex-wrap items-center gap-1.5").children(
              ...currentAssignees.map((assignee) => {
                const status = assigneeStatusText(assignee);
                const selected = activeFilterJuror?.id === assignee.id;

                return h.button
                  .key(assignee.id)
                  .attr("type", "button")
                  .attr("aria-pressed", selected ? "true" : "false")
                  .attr(
                    "title",
                    selected
                      ? `Showing votes by ${assignee.name}. Click to show all.`
                      : `Filter results to votes by ${assignee.name}`,
                  )
                  .class(
                    selected
                      ? "inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-2.5 py-1 text-xs text-background transition-colors"
                      : "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-page px-2.5 py-1 text-xs transition-colors hover:bg-muted/70",
                  )
                  .on("click", RoundPageMessage.ToggledJurorFilter({ jurorId: assignee.id }))
                  .children(
                    h.span.class("font-medium").children(assignee.name),
                    h.span
                      .class(selected ? "text-background/75 tabular-nums" : `tabular-nums ${status.toneClass}`)
                      .children(status.text),
                  );
              }),
            );

    // Ledger view for split rounds (topic / class / division)
    if (currentSlice) {
      const selectOptions = slices.map((slice) => ({ value: slice.id, label: slice.label }));

      return h.div.class("flex flex-col gap-4").children(
        h.div.class("flex flex-wrap items-center justify-between gap-3").children(
          h.div.class("flex flex-wrap items-center gap-2 text-xs text-muted-foreground").children(
            h.a
              .attr("href", judgingHref)
              .class("inline-flex items-center gap-1.5 text-muted-foreground no-underline hover:text-foreground")
              .children(IconArrowLeft(h, { class: "size-3.5" }), "Judging"),
            h.span.attr("aria-hidden", "true").class("text-muted-foreground/50").children("/"),
            h.span.class("font-medium text-foreground").children(round.name),
            RoundStateBadge(h, round, now),
            timingPart ? h.span.class("hidden sm:inline").children(`· ${timingPart}`) : null,
          ),
          canWrite
            ? RoundActions(h, {
                key: `round-actions-${round.id}`,
                props: {
                  round,
                  competition: competitionData,
                  topics: topics.value,
                  classes: classes.value,
                  divisions: divisions.value,
                  compact: true,
                },
              })
            : null,
        ),
        h.div
          .class("flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3")
          .children(
            h.div.class("flex flex-wrap items-center gap-2").children(
              h.button
                .attr("type", "button")
                .attr("aria-label", "Previous")
                .disabled(!prevSlice)
                .class(
                  "inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-35",
                )
                .on(
                  "click",
                  prevSlice
                    ? RoundPageMessage.SelectedSlice({ sliceId: prevSlice.id })
                    : RoundPageMessage.SetSliceSelectOpen({ open: false }),
                )
                .children(IconChevronLeft(h, { size: 15 })),
              Select(h, {
                key: `slice-select-${round.id}`,
                props: {
                  open: model.sliceSelectOpen,
                  value: currentSlice.id,
                  items: selectOptions,
                },
                onEmit: {
                  RequestedOpen: () => RoundPageMessage.SetSliceSelectOpen({ open: true }),
                  RequestedClose: () => RoundPageMessage.SetSliceSelectOpen({ open: false }),
                  Picked: ({ value }) =>
                    Schema.is(Schema.String)(value)
                      ? RoundPageMessage.SelectedSlice({ sliceId: value })
                      : RoundPageMessage.SetSliceSelectOpen({ open: false }),
                  Settled: () => undefined,
                },
                view: (select) =>
                  h.div.style({ display: "contents" }).children(
                    select
                      .trigger(
                        h.button
                          .attr("data-slot", "select-trigger")
                          .attr("aria-label", "Switch category")
                          .class("h-8 min-w-44 rounded-full px-3 text-xs font-medium"),
                      )
                      .children(
                        h.span
                          .class("inline-flex items-center gap-2")
                          .children(
                            renderSliceDot(h, coverageBySliceId.get(currentSlice.id)),
                            select.value(h.span.attr("data-slot", "select-value")),
                          ),
                      ),
                    select.backdrop(h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent" })),
                    select
                      .positioner(
                        h.div.style({
                          margin: "0",
                          border: "0",
                          padding: "0",
                          background: "transparent",
                          overflow: "visible",
                        }),
                      )
                      ?.children(
                        select.popup(h.div.attr("data-slot", "select-content")).children(
                          select.list(h.div).children(
                            ...selectOptions.map((item) =>
                              select
                                .item({ element: h.div.attr("data-slot", "select-item"), value: item.value })
                                .children(
                                  select
                                    .itemText(h.div.class("inline-flex items-center gap-2"))
                                    .children(renderSliceDot(h, coverageBySliceId.get(item.value)), item.label),
                                  select
                                    .itemIndicator({
                                      element: h.span.attr("data-slot", "select-item-indicator"),
                                      value: item.value,
                                    })
                                    ?.children(IconCheck(h, { size: 14 })),
                                ),
                            ),
                          ),
                        ),
                      ),
                  ),
              }),
              h.button
                .attr("type", "button")
                .attr("aria-label", "Next")
                .disabled(!nextSlice)
                .class(
                  "inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-35",
                )
                .on(
                  "click",
                  nextSlice
                    ? RoundPageMessage.SelectedSlice({ sliceId: nextSlice.id })
                    : RoundPageMessage.SetSliceSelectOpen({ open: false }),
                )
                .children(IconChevronRight(h, { size: 15 })),
              h.span
                .class("ml-1 text-xs text-muted-foreground tabular-nums")
                .children(
                  !round.opens_at
                    ? `${totalEntries} ${entryNoun}`
                    : `${votedEntries} ${isRating ? "rated" : "picked"} of ${totalEntries} ${entryNoun}`,
                ),
            ),
            jurorChips,
          ),
        Results(h, {
          key: `results-${round.id}-${currentSliceId ?? "all"}`,
          props: {
            round,
            organizationId: competitionData.organization_id,
            results: results.value,
            sliceLabel: currentSlice.label,
            canWrite,
            hideHeader: true,
            filterJurorId: activeFilterJuror?.id ?? null,
            filterJurorName: activeFilterJuror?.name ?? null,
          },
        }),
      );
    }

    // Whole-round view (split_by === "none")
    const scope = poolLabel(round, {
      topics: topics.value,
      classes: classes.value,
      divisions: divisions.value,
      rounds: rounds.value,
    });

    const subtitle = [voterLabels[round.voters], scope, describeRules(round.rules), timingPart]
      .filter((part): part is string => Boolean(part))
      .join(" · ");

    return h.div.class("flex flex-col gap-5").children(
      h.a
        .attr("href", judgingHref)
        .class("flex w-fit items-center gap-1.5 text-sm text-muted-foreground no-underline hover:text-foreground")
        .children(IconArrowLeft(h, { class: "size-4" }), "Judging"),
      PageHeader(h, {
        title: h.span.class("flex flex-wrap items-center gap-3").children(round.name, RoundStateBadge(h, round, now)),
        description: subtitle,
        actions: canWrite
          ? RoundActions(h, {
              key: `round-actions-${round.id}`,
              props: {
                round,
                competition: competitionData,
                topics: topics.value,
                classes: classes.value,
                divisions: divisions.value,
              },
            })
          : undefined,
      }),
      round.voters === "jury" ? jurorChips : null,
      Results(h, {
        key: `results-${round.id}-all`,
        props: {
          round,
          organizationId: competitionData.organization_id,
          results: results.value,
          sliceLabel: null,
          canWrite,
          filterJurorId: activeFilterJuror?.id ?? null,
          filterJurorName: activeFilterJuror?.name ?? null,
        },
      }),
    );
  },
});
