import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import { trustedJson } from "@/api/client.ts";
import { DashboardApiLayers } from "@/api/layers.ts";
import type { SessionUser } from "@/api/session.ts";
import { RouteNotFound } from "@/components/RouteStates.ts";
import { ClassesPage } from "@/features/classes/ClassesPage.ts";
import { OverviewPage } from "@/features/event/OverviewPage.ts";
import { SettingsPage } from "@/features/event/SettingsPage.ts";
import { JudgingPage } from "@/features/judging/JudgingPage.ts";
import { JurorDetailPage } from "@/features/judging/JurorDetailPage.ts";
import { RoundPage } from "@/features/judging/RoundPage.ts";
import { EventsPage } from "@/features/organization/EventsPage.ts";
import { MembersPage } from "@/features/organization/MembersPage.ts";
import { OrganizationSettingsPage } from "@/features/organization/OrganizationSettingsPage.ts";
import { ParticipantPage } from "@/features/participants/ParticipantPage.ts";
import { parseParticipantSearch } from "@/features/participants/participantSearch.ts";
import { ParticipantsPage } from "@/features/participants/ParticipantsPage.ts";
import { TopicsPage } from "@/features/topics/TopicsPage.ts";
import { AppRoute } from "./routes.ts";

const eventMainClass = (route: AppRoute): string => {
  const isFullBleed = Match.value(route).pipe(
    Match.tag("EventParticipant", () => true),
    Match.orElse(() => false),
  );

  if (isFullBleed) {
    return "flex min-h-full w-full flex-col";
  }

  const isOverview = Match.value(route).pipe(
    Match.tag("EventOverview", () => true),
    Match.orElse(() => false),
  );

  const wide = Match.value(route).pipe(
    Match.tags({
      EventOverview: () => true,
      EventParticipants: () => true,
      EventJudging: () => true,
    }),
    Match.orElse(() => false),
  );

  return `mx-auto flex w-full flex-col gap-6 ${isOverview ? "p-3 md:px-4 md:py-3" : "px-4 py-6 md:px-8"} ${wide ? "" : "max-w-6xl"}`;
};

const DashboardPrefetchRoutes = AppRoute.subset([
  "OrgEvents",
  "OrgMembers",
  "OrgSettings",
  "EventOverview",
  "EventTopics",
  "EventClasses",
  "EventConfiguration",
  "EventParticipants",
  "EventParticipant",
  "EventJudging",
  "EventJudgingJuror",
  "EventJudgingRound",
]);

const DashboardContentInner = Html.component({
  name: "DashboardContent",
  props: Schema.Struct({
    route: AppRoute,
    session: trustedJson<SessionUser>(),
  }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  subscriptions: ({ props }) => [
    Router.prefetch(DashboardPrefetchRoutes, {
      OrgEvents: ({ params }) => [Router.page(EventsPage, { organizationId: params.organizationId })],
      OrgMembers: ({ params }) => [
        Router.page(MembersPage, { organizationId: params.organizationId, session: props.session }),
      ],
      OrgSettings: ({ params }) => [
        Router.page(OrganizationSettingsPage, { organizationId: params.organizationId, session: props.session }),
      ],
      EventOverview: ({ params }) => [
        Router.page(OverviewPage, { organizationId: params.organizationId, competitionId: params.competitionId }),
      ],
      EventTopics: ({ params }) => [
        Router.page(TopicsPage, { organizationId: params.organizationId, competitionId: params.competitionId }),
      ],
      EventClasses: ({ params }) => [
        Router.page(ClassesPage, { organizationId: params.organizationId, competitionId: params.competitionId }),
      ],
      EventConfiguration: ({ params }) => [
        Router.page(SettingsPage, { organizationId: params.organizationId, competitionId: params.competitionId }),
      ],
      EventParticipants: ({ params, search }) => [
        Router.page(ParticipantsPage, {
          organizationId: params.organizationId,
          competitionId: params.competitionId,
          search: parseParticipantSearch(search),
        }),
      ],
      EventParticipant: ({ params }) => [
        Router.page(ParticipantPage, {
          organizationId: params.organizationId,
          competitionId: params.competitionId,
          participantId: params.participantId,
        }),
      ],
      EventJudging: ({ params, search }) => [
        Router.page(JudgingPage, {
          organizationId: params.organizationId,
          competitionId: params.competitionId,
          initialJurorId: search.juror,
        }),
      ],
      EventJudgingJuror: ({ params }) => [
        Router.page(JurorDetailPage, {
          organizationId: params.organizationId,
          competitionId: params.competitionId,
          jurorId: params.jurorId,
        }),
      ],
      EventJudgingRound: ({ params, search }) => [
        Router.page(RoundPage, {
          organizationId: params.organizationId,
          competitionId: params.competitionId,
          roundId: params.roundId,
          initialSliceId: search.slice,
        }),
      ],
    }),
  ],
  view: (h) => {
    const { route, session } = h.props;
    const routeKey = AppRoute.printPath(route);
    const mainClass = eventMainClass(route);

    return Match.value(route).pipe(
      Match.tags({
        OrgEvents: ({ params }) => EventsPage(h, { key: routeKey, props: { organizationId: params.organizationId } }),
        OrgMembers: ({ params }) =>
          MembersPage(h, { key: routeKey, props: { organizationId: params.organizationId, session } }),
        OrgSettings: ({ params }) =>
          OrganizationSettingsPage(h, { key: routeKey, props: { organizationId: params.organizationId, session } }),
        EventOverview: ({ params }) =>
          h.main.class(mainClass).children(
            OverviewPage(h, {
              key: routeKey,
              props: { organizationId: params.organizationId, competitionId: params.competitionId },
            }),
          ),
        EventTopics: ({ params }) =>
          h.main.class(mainClass).children(
            TopicsPage(h, {
              key: routeKey,
              props: { organizationId: params.organizationId, competitionId: params.competitionId },
            }),
          ),
        EventClasses: ({ params }) =>
          h.main.class(mainClass).children(
            ClassesPage(h, {
              key: routeKey,
              props: { organizationId: params.organizationId, competitionId: params.competitionId },
            }),
          ),
        EventConfiguration: ({ params }) =>
          h.main.class(mainClass).children(
            SettingsPage(h, {
              key: routeKey,
              props: { organizationId: params.organizationId, competitionId: params.competitionId },
            }),
          ),
        EventParticipants: ({ params, search }) =>
          h.main.class(mainClass).children(
            ParticipantsPage(h, {
              key: routeKey,
              props: {
                organizationId: params.organizationId,
                competitionId: params.competitionId,
                search: parseParticipantSearch(search),
              },
            }),
          ),
        EventParticipant: ({ params }) =>
          h.main.class(mainClass).children(
            ParticipantPage(h, {
              key: routeKey,
              props: {
                organizationId: params.organizationId,
                competitionId: params.competitionId,
                participantId: params.participantId,
              },
            }),
          ),
        EventJudging: ({ params, search }) =>
          h.main.class(mainClass).children(
            JudgingPage(h, {
              key: routeKey,
              props: {
                organizationId: params.organizationId,
                competitionId: params.competitionId,
                initialJurorId: search.juror,
              },
            }),
          ),
        EventJudgingJuror: ({ params }) =>
          h.main.class(mainClass).children(
            JurorDetailPage(h, {
              key: routeKey,
              props: {
                organizationId: params.organizationId,
                competitionId: params.competitionId,
                jurorId: params.jurorId,
              },
            }),
          ),
        EventJudgingRound: ({ params, search }) =>
          h.main.class(mainClass).children(
            RoundPage(h, {
              key: routeKey,
              props: {
                organizationId: params.organizationId,
                competitionId: params.competitionId,
                roundId: params.roundId,
                initialSliceId: search.slice,
              },
            }),
          ),
      }),
      Match.orElse(() => RouteNotFound(h)),
    );
  },
});

export const DashboardContent = DashboardContentInner.pipe(Component.provide(DashboardApiLayers));
