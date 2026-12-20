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
import { CompetitionOverviewQuery, CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { CompetitionSubmissionsPreviewQuery, type ParticipantSearch, ParticipantsQuery } from "@/api/participants.ts";
import { RoundsQuery } from "@/api/rounds.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { whileLive } from "@/lib/live.ts";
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
        CompetitionOverviewQuery.invalidate({ id: competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
        ParticipantsQuery.invalidate({ competitionId, search: latestParticipantsSearch }),
        CompetitionSubmissionsPreviewQuery.invalidate({ competitionId }),
        RoundsQuery.invalidate({ competitionId }),
      ],
      { discard: true, concurrency: 9 },
    ).pipe(Effect.as(Component.noop)),
);

const PollLiveCommand = Command.make(
  "event/PollOverviewLive",
  { args: { competitionId: Schema.String } },
  ({ competitionId }) =>
    Effect.all(
      [
        CompetitionOverviewQuery.invalidate({ id: competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
        ParticipantsQuery.invalidate({ competitionId, search: latestParticipantsSearch }),
        CompetitionSubmissionsPreviewQuery.invalidate({ competitionId }),
      ],
      { discard: true, concurrency: 8 },
    ).pipe(Effect.as(Component.noop)),
);

const OverviewPageMessage = UiSchema.TaggedEnum({
  Retried: {},
  PolledLive: {},
});

export const OverviewPage = Html.component({
  name: "OverviewPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.String,
    eventSlug: Schema.String,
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
    overview: {
      query: CompetitionOverviewQuery,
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
    submissions: {
      query: CompetitionSubmissionsPreviewQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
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
  },
  subscriptions: ({ props, queries }) => {
    const competition = AsyncResult.isSuccess(queries.competition) ? queries.competition.value : undefined;
    const liveInterval = competition ? whileLive(competition) : undefined;

    return [
      liveInterval !== undefined &&
        Subscription.make("event/overview-live-poll", props.competitionId, () =>
          Stream.tick(liveInterval).pipe(Stream.drop(1), Stream.as(OverviewPageMessage.PolledLive())),
        ),
    ];
  },
  view: (h) =>
    AsyncResult.match(
      AsyncResult.all({
        organization: h.queries.organization,
        competition: h.queries.competition,
        overview: h.queries.overview,
        topics: h.queries.topics,
        classes: h.queries.classes,
        divisions: h.queries.divisions,
        participants: h.queries.participants,
        submissions: h.queries.submissions,
        rounds: h.queries.rounds,
      }),
      {
        onInitial: () => RoutePending(h),
        onFailure: () => RouteError(h, OverviewPageMessage.Retried()),
        onSuccess: ({ value }) => {
          const canWrite = value.organization.permissions.includes("competitions:write");

          return PublishedOverview(h, {
            key: `overview-${value.competition.id}`,
            props: {
              orgSlug: h.props.orgSlug,
              competition: value.competition,
              overview: value.overview,
              topics: value.topics,
              participants: value.participants,
              submissions: value.submissions.items,
              classes: value.classes,
              divisions: value.divisions,
              rounds: value.rounds,
              canWrite,
            },
          });
        },
      },
    ),
});
