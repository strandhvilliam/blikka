import { formatDistanceToNow } from "date-fns";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { type Competition, CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { ResultsQuery, type Round, RoundsQuery, VotersQuery } from "@/api/rounds.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { Counter } from "@/components/Counter.ts";
import { IconArrowLeft } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RoundStateBadge } from "@/components/RoundStateBadge.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { toChildren, type UiChildren } from "@/components/ui/types.ts";
import { whileOpen } from "@/lib/live.ts";
import { NowShared } from "@/lib/now.ts";
import { describeRules, poolLabel, roundState, voterLabels } from "@/lib/rounds.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { AppRoute } from "@/routes/routes.ts";
import { Results } from "./Results.ts";
import { RoundActions } from "./RoundActions.ts";
import { Voters } from "./Voters.ts";

const RefreshRoundLive = Command.make(
  "judging/RefreshRoundLive",
  { args: { competitionId: Schema.String, roundId: Schema.String, includeVoters: Schema.Boolean } },
  ({ competitionId, roundId, includeVoters }) =>
    Effect.all(
      [
        RoundsQuery.invalidate({ competitionId }),
        ResultsQuery.invalidate({ competitionId, roundId }),
        ...(includeVoters ? [VotersQuery.invalidate({ competitionId, roundId })] : []),
      ],
      { discard: true },
    ),
);

const RefreshRoundPage = Command.make(
  "judging/RefreshRoundPage",
  { args: { organizationId: Schema.String, competitionId: Schema.String, roundId: Schema.String } },
  ({ organizationId, competitionId, roundId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        RoundsQuery.invalidate({ competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
        ResultsQuery.invalidate({ competitionId, roundId }),
        VotersQuery.invalidate({ competitionId, roundId }),
      ],
      { discard: true },
    ),
);

const RoundPageProps = Schema.Struct({
  organizationId: Schema.String,
  competitionId: Schema.String,
  roundId: Schema.String,
});

const RoundPageMessage = UiSchema.TaggedEnum({
  PolledRound: {},
  RetriedQueries: {},
});

const Detail = <M>(
  h: Html.H<M>,
  opts: {
    readonly label: string;
    readonly class?: string | undefined;
    readonly children: UiChildren<M>;
  },
) =>
  h.div
    .class(`flex min-w-0 flex-col gap-1 ${opts.class ?? ""}`)
    .children(
      h.dt.class("text-xs text-muted-foreground").children(opts.label),
      h.dd.children(...toChildren(opts.children)),
    );

const Summary = <M>(
  h: Html.H<M>,
  opts: {
    readonly round: Round;
    readonly competition: Competition;
    readonly pool: string;
    readonly now: number;
  },
) => {
  const { round, competition, pool, now } = opts;
  const at = (iso: string) => formatIn(iso, competition.time_zone);
  const state = roundState(round, new Date(now));
  const isSeries = round.target === "series";

  return Card(h, {
    children: h.dl.class("grid grid-cols-2 gap-x-8 gap-y-4 p-5 text-sm lg:grid-cols-4").children(
      Detail(h, {
        label: isSeries ? "Series" : "Photos",
        children:
          round.opens_at || round.source_round_id
            ? h.span.class("font-mono text-base").children(String(round.entries))
            : h.span.class("text-muted-foreground").children("Fixed when it opens"),
      }),
      Detail(h, {
        label: "Voted",
        children: h.span.class("font-mono text-base").children(Counter(h, round.voted)),
      }),
      Detail(h, {
        label: "Voters",
        children: voterLabels[round.voters],
      }),
      Detail(h, {
        label: "Method",
        children: describeRules(round.rules),
      }),
      Detail(h, {
        label: isSeries ? "Series from" : "Photos from",
        class: "col-span-2",
        children: h.span.class("wrap-anywhere").children(pool),
      }),
      Detail(h, {
        label: state === "Closed" ? "Closed" : "Opened",
        class: "col-span-2",
        children: [
          state === "Draft" ? h.span.class("text-muted-foreground").children("Not opened yet") : null,
          state === "Open" && round.opens_at
            ? h.span
                .class("font-mono text-xs")
                .children(at(round.opens_at), round.closes_at ? ` · CLOSES ${at(round.closes_at)}` : null)
            : null,
          state === "Closed" && round.closes_at
            ? h.span
                .class("font-mono text-xs")
                .children(
                  `${at(round.closes_at)} `,
                  h.span
                    .class("text-muted-foreground")
                    .children(`(${formatDistanceToNow(new Date(round.closes_at), { addSuffix: true })})`),
                )
            : null,
        ],
      }),
    ),
  });
};

export const RoundPage = Html.component({
  name: "RoundPage",
  props: RoundPageProps,
  model: Schema.Null,
  message: RoundPageMessage,
  queries: {
    organization: { query: OrganizationQuery, args: ({ props }) => ({ id: props.organizationId }) },
    competition: { query: CompetitionQuery, args: ({ props }) => ({ id: props.competitionId }) },
    rounds: { query: RoundsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    topics: { query: TopicsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    classes: { query: ClassesQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    divisions: { query: DivisionsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    results: {
      query: ResultsQuery,
      args: ({ props, queries }) => {
        if (!AsyncResult.isSuccess(queries.rounds)) {
          return undefined;
        }

        const exists = queries.rounds.value.some((round) => round.id === props.roundId);

        return exists ? { competitionId: props.competitionId, roundId: props.roundId } : undefined;
      },
    },
    voters: {
      query: VotersQuery,
      args: ({ props, queries }) => {
        if (!AsyncResult.isSuccess(queries.rounds)) {
          return undefined;
        }

        const round = queries.rounds.value.find((entry) => entry.id === props.roundId);

        return round && round.voters === "jury"
          ? { competitionId: props.competitionId, roundId: props.roundId }
          : undefined;
      },
    },
  },
  reads: { now: NowShared },
}).make({
  init: () => null,
  update: {
    PolledRound: ($) => {
      const round = AsyncResult.isSuccess($.queries.rounds)
        ? $.queries.rounds.value.find((entry) => entry.id === $.props.roundId)
        : undefined;

      return $.run(
        RefreshRoundLive.make({
          competitionId: $.props.competitionId,
          roundId: $.props.roundId,
          includeVoters: round?.voters === "jury",
        }).pipe(Command.asNoop),
      );
    },
    RetriedQueries: ($) =>
      $.run(
        RefreshRoundPage.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
          roundId: $.props.roundId,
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
  view: (h) => {
    const { organization, competition, rounds, topics, classes, divisions, results, voters } = h.queries;

    if (
      AsyncResult.isFailure(organization) ||
      AsyncResult.isFailure(competition) ||
      AsyncResult.isFailure(rounds) ||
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

    if (AsyncResult.isFailure(results) || (round.voters === "jury" && AsyncResult.isFailure(voters))) {
      return RouteError(h, RoundPageMessage.RetriedQueries());
    }

    if (!AsyncResult.isSuccess(results) || (round.voters === "jury" && !AsyncResult.isSuccess(voters))) {
      return RoutePending(h);
    }

    const competitionData = competition.value;
    const canWrite = organization.value.permissions.includes("judging:write");
    const votersData = round.voters === "jury" && AsyncResult.isSuccess(voters) ? voters.value : [];
    const now = h.reads.now;

    return h.div.class("flex flex-col gap-6").children(
      h.a
        .attr(
          "href",
          AppRoute.EventJudging.href({
            params: { organizationId: competitionData.organization_id, competitionId: competitionData.id },
          }),
        )
        .class("flex w-fit items-center gap-1.5 text-sm text-muted-foreground no-underline hover:text-foreground")
        .children(IconArrowLeft(h, { class: "size-4" }), "Judging"),
      PageHeader(h, {
        title: h.span.class("flex flex-wrap items-center gap-3").children(round.name, RoundStateBadge(h, round, now)),
        actions: canWrite
          ? RoundActions(h, {
              key: `round-actions-${round.id}`,
              props: { round, competition: competitionData },
            })
          : undefined,
      }),
      Summary(h, {
        round,
        competition: competitionData,
        pool: poolLabel(round, {
          topics: topics.value,
          classes: classes.value,
          divisions: divisions.value,
          rounds: rounds.value,
        }),
        now,
      }),
      Voters(h, {
        key: `voters-${round.id}`,
        props: { round, voters: votersData, canWrite },
      }),
      Results(h, {
        key: `results-${round.id}`,
        props: {
          round,
          organizationId: competitionData.organization_id,
          results: results.value,
          canWrite,
        },
      }),
    );
  },
});
