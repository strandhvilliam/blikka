import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { type ParticipantSearch, ParticipantsQuery } from "@/api/participants.ts";
import { RoundsQuery } from "@/api/rounds.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { whileAnyOpen, whileLive } from "@/lib/live.ts";
import { DraftOverview } from "./DraftOverview.ts";
import { PublishedOverview } from "./PublishedOverview.ts";

const latestParticipantsSearch: ParticipantSearch = { sorting: "-last_submitted_at" };

const RetryOverviewCommand = Command.make(
  "event/RetryOverview",
  { args: { organizationId: Schema.String, competitionId: Schema.String } },
  ({ organizationId, competitionId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
        ParticipantsQuery.invalidate({ competitionId, search: latestParticipantsSearch }),
        RoundsQuery.invalidate({ competitionId }),
      ],
      { discard: true },
    ).pipe(Effect.as(Component.noop)),
);

const PollLiveCommand = Command.make(
  "event/PollOverviewLive",
  { args: { competitionId: Schema.String } },
  ({ competitionId }) =>
    Effect.all(
      [
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
        ParticipantsQuery.invalidate({ competitionId, search: latestParticipantsSearch }),
      ],
      { discard: true },
    ).pipe(Effect.as(Component.noop)),
);

const PollRoundsCommand = Command.make(
  "event/PollOverviewRounds",
  { args: { competitionId: Schema.String } },
  ({ competitionId }) => RoundsQuery.invalidate({ competitionId }).pipe(Effect.as(Component.noop)),
);

const OverviewPageMessage = UiSchema.TaggedEnum({
  Retried: {},
  PolledLive: {},
  PolledRounds: {},
});

export const OverviewPage = Html.component({
  name: "OverviewPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
  }),
  model: Schema.Null,
  message: OverviewPageMessage,
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    classes: {
      query: ClassesQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    divisions: {
      query: DivisionsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    participants: {
      query: ParticipantsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId, search: latestParticipantsSearch }),
    },
    rounds: {
      query: RoundsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: () => null,
  update: {
    Retried: ($) =>
      $.run(
        RetryOverviewCommand.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
        }),
      ),
    PolledLive: ($) => $.run(PollLiveCommand.make({ competitionId: $.props.competitionId })),
    PolledRounds: ($) => $.run(PollRoundsCommand.make({ competitionId: $.props.competitionId })),
  },
  subscriptions: ({ props, queries }) => {
    const competition = AsyncResult.isSuccess(queries.competition) ? queries.competition.value : undefined;
    const rounds = AsyncResult.isSuccess(queries.rounds) ? queries.rounds.value : undefined;
    const liveInterval = competition ? whileLive(competition) : undefined;
    const roundsInterval = whileAnyOpen(rounds);

    return [
      liveInterval !== undefined &&
        Subscription.make("event/overview-live-poll", props.competitionId, () =>
          Stream.tick(liveInterval).pipe(Stream.drop(1), Stream.as(OverviewPageMessage.PolledLive())),
        ),
      roundsInterval !== undefined &&
        Subscription.make("event/overview-rounds-poll", props.competitionId, () =>
          Stream.tick(roundsInterval).pipe(Stream.drop(1), Stream.as(OverviewPageMessage.PolledRounds())),
        ),
    ];
  },
  view: (h) =>
    AsyncResult.match(
      AsyncResult.all({
        organization: h.queries.organization,
        competition: h.queries.competition,
        topics: h.queries.topics,
        classes: h.queries.classes,
        divisions: h.queries.divisions,
        participants: h.queries.participants,
        rounds: h.queries.rounds,
      }),
      {
        onInitial: () => RoutePending(h),
        onFailure: () => RouteError(h, OverviewPageMessage.Retried()),
        onSuccess: ({ value }) => {
          const canWrite = value.organization.permissions.includes("competitions:write");

          if (value.competition.published_at) {
            return PublishedOverview(h, {
              key: `published-${value.competition.id}`,
              props: {
                competition: value.competition,
                topics: value.topics,
                participants: value.participants,
                classes: value.classes,
                divisions: value.divisions,
                rounds: value.rounds,
                canWrite,
              },
            });
          }

          return h.div.class("mx-auto flex w-full max-w-6xl flex-col gap-6").children(
            h.h1.class("sr-only").children("Overview"),
            DraftOverview(h, {
              key: `draft-${value.competition.id}`,
              props: {
                competition: value.competition,
                topics: value.topics,
                classes: value.classes,
                divisions: value.divisions,
                canWrite,
              },
            }),
          );
        },
      },
    ),
});
