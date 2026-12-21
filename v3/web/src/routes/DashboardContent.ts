import * as Cause from "effect/Cause";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import { type ApiError, trustedJson } from "@/api/client.ts";
import { type Competition, CompetitionBySlugQuery, CompetitionsQuery } from "@/api/competitions.ts";
import { DashboardApiLayers } from "@/api/layers.ts";
import { type Organization, OrganizationBySlugQuery, OrganizationsQuery } from "@/api/organizations.ts";
import type { SessionUser } from "@/api/session.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { ClassesPage } from "@/features/classes/ClassesPage.ts";
import { ContactSheetsPage } from "@/features/contactSheets/ContactSheetsPage.ts";
import { OrganizationLayout } from "@/features/dashboard/OrganizationLayout.ts";
import { OverviewPage } from "@/features/event/OverviewPage.ts";
import { SettingsPage } from "@/features/event/SettingsPage.ts";
import { ExportsPage } from "@/features/exports/ExportsPage.ts";
import { JudgingPage } from "@/features/judging/JudgingPage.ts";
import { JurorDetailPage } from "@/features/judging/JurorDetailPage.ts";
import { RoundPage } from "@/features/judging/RoundPage.ts";
import { EventsPage } from "@/features/organization/EventsPage.ts";
import { LibraryPage } from "@/features/organization/LibraryPage.ts";
import { MembersPage } from "@/features/organization/MembersPage.ts";
import { OrganizationSettingsPage } from "@/features/organization/OrganizationSettingsPage.ts";
import { ParticipantPage } from "@/features/participants/ParticipantPage.ts";
import { parseParticipantSearch } from "@/features/participants/participantSearch.ts";
import { ParticipantsPage } from "@/features/participants/ParticipantsPage.ts";
import { RulesPage } from "@/features/rules/RulesPage.ts";
import { EventSponsorsPage } from "@/features/sponsors/EventSponsorsPage.ts";
import { TopicsPage } from "@/features/topics/TopicsPage.ts";
import { AppRoute } from "./routes.ts";

const eventMainClass = (route: AppRoute): string => {
  const fullBleedClass = Match.value(route).pipe(
    Match.tags({
      EventContactSheets: () => "flex min-h-full w-full flex-col lg:h-full",
      EventParticipant: () => "flex min-h-full w-full flex-col lg:h-full",
    }),
    Match.orElse(() => null),
  );

  if (fullBleedClass !== null) {
    return fullBleedClass;
  }

  const isOverview = Match.value(route).pipe(
    Match.tag("EventOverview", () => true),
    Match.orElse(() => false),
  );

  const widthClass = Match.value(route).pipe(
    Match.tags({
      EventOverview: () => "",
      EventParticipants: () => "",
      EventJudging: () => "",
      EventClasses: () => "max-w-4xl",
      EventRules: () => "max-w-4xl",
      EventConfiguration: () => "max-w-4xl",
    }),
    Match.orElse(() => "max-w-6xl"),
  );

  return `mx-auto flex w-full flex-col gap-6 ${isOverview ? "p-3 md:px-4 md:py-3" : "px-4 py-6 md:px-8"} ${widthClass}`;
};

const isNotFoundCause = (cause: Cause.Cause<ApiError>): boolean => {
  const failure = Option.getOrUndefined(Cause.findErrorOption(cause));

  return failure !== undefined && failure.status === 404;
};

const DashboardPrefetchRoutes = AppRoute.subset([
  "OrgEvents",
  "OrgMembers",
  "OrgLibrary",
  "OrgSettings",
  "EventOverview",
  "EventTopics",
  "EventClasses",
  "EventRules",
  "EventConfiguration",
  "EventParticipants",
  "EventParticipant",
  "EventJudging",
  "EventJudgingJuror",
  "EventJudgingRound",
  "EventSponsors",
  "EventContactSheets",
  "EventExports",
]);

const findOrgBySlug = (organizations: ReadonlyArray<Organization>, orgSlug: string): Organization | undefined =>
  organizations.find((org) => org.slug === orgSlug);

const findEventBySlug = (
  competitions: ReadonlyArray<Competition>,
  organizationId: string,
  eventSlug: string,
): Competition | undefined =>
  competitions.find((comp) => comp.slug === eventSlug && comp.organization_id === organizationId);

const DashboardPageBody = Html.component({
  name: "DashboardPageBody",
  props: Schema.Struct({
    route: AppRoute,
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.optional(Schema.String),
    eventSlug: Schema.optional(Schema.String),
    eventState: Schema.Literals(["ready", "pending", "not_found", "error"]),
    session: trustedJson<SessionUser>(),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    organizations: {
      query: OrganizationsQuery,
      args: () => ({}),
    },
    competitions: {
      query: CompetitionsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    subscriptions: ({ props, queries }) => {
      const organizations = AsyncResult.isSuccess(queries.organizations) ? queries.organizations.value : [];
      const competitions = AsyncResult.isSuccess(queries.competitions) ? queries.competitions.value : [];

      const resolveOrg = (orgSlug: string) =>
        orgSlug === props.orgSlug
          ? { id: props.organizationId, slug: props.orgSlug }
          : findOrgBySlug(organizations, orgSlug);

      const resolveEvent = (orgSlug: string, eventSlug: string) => {
        const org = resolveOrg(orgSlug);

        if (!org) {
          return undefined;
        }

        if (org.id === props.organizationId && eventSlug === props.eventSlug && props.competitionId !== undefined) {
          return { org, comp: { id: props.competitionId, slug: eventSlug } };
        }

        const comp = findEventBySlug(competitions, org.id, eventSlug);

        return comp ? { org, comp } : undefined;
      };

      return [
        Router.prefetch(DashboardPrefetchRoutes, {
          OrgEvents: ({ params }) => {
            const org = resolveOrg(params.orgSlug);

            return org ? [Router.page(EventsPage, { organizationId: org.id, orgSlug: org.slug })] : [];
          },
          OrgMembers: ({ params }) => {
            const org = resolveOrg(params.orgSlug);

            return org ? [Router.page(MembersPage, { organizationId: org.id, session: props.session })] : [];
          },
          OrgLibrary: ({ params }) => {
            const org = resolveOrg(params.orgSlug);

            return org ? [Router.page(LibraryPage, { organizationId: org.id })] : [];
          },
          OrgSettings: ({ params }) => {
            const org = resolveOrg(params.orgSlug);

            return org
              ? [Router.page(OrganizationSettingsPage, { organizationId: org.id, session: props.session })]
              : [];
          },
          EventOverview: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [
                  Router.page(OverviewPage, {
                    organizationId: resolved.org.id,
                    orgSlug: resolved.org.slug,
                    competitionId: resolved.comp.id,
                    eventSlug: resolved.comp.slug,
                  }),
                ]
              : [];
          },
          EventTopics: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [Router.page(TopicsPage, { organizationId: resolved.org.id, competitionId: resolved.comp.id })]
              : [];
          },
          EventClasses: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [Router.page(ClassesPage, { organizationId: resolved.org.id, competitionId: resolved.comp.id })]
              : [];
          },
          EventRules: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [Router.page(RulesPage, { organizationId: resolved.org.id, competitionId: resolved.comp.id })]
              : [];
          },
          EventConfiguration: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [
                  Router.page(SettingsPage, {
                    organizationId: resolved.org.id,
                    orgSlug: resolved.org.slug,
                    competitionId: resolved.comp.id,
                    eventSlug: resolved.comp.slug,
                  }),
                ]
              : [];
          },
          EventParticipants: ({ params, search }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [
                  Router.page(ParticipantsPage, {
                    organizationId: resolved.org.id,
                    orgSlug: resolved.org.slug,
                    competitionId: resolved.comp.id,
                    eventSlug: resolved.comp.slug,
                    search: parseParticipantSearch(search),
                  }),
                ]
              : [];
          },
          EventParticipant: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [
                  Router.page(ParticipantPage, {
                    organizationId: resolved.org.id,
                    orgSlug: resolved.org.slug,
                    competitionId: resolved.comp.id,
                    eventSlug: resolved.comp.slug,
                    participantId: params.participantId,
                  }),
                ]
              : [];
          },
          EventJudging: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [
                  Router.page(JudgingPage, {
                    organizationId: resolved.org.id,
                    orgSlug: resolved.org.slug,
                    competitionId: resolved.comp.id,
                    eventSlug: resolved.comp.slug,
                  }),
                ]
              : [];
          },
          EventJudgingJuror: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [
                  Router.page(JurorDetailPage, {
                    organizationId: resolved.org.id,
                    orgSlug: resolved.org.slug,
                    competitionId: resolved.comp.id,
                    eventSlug: resolved.comp.slug,
                    jurorId: params.jurorId,
                  }),
                ]
              : [];
          },
          EventJudgingRound: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [
                  Router.page(RoundPage, {
                    organizationId: resolved.org.id,
                    orgSlug: resolved.org.slug,
                    competitionId: resolved.comp.id,
                    eventSlug: resolved.comp.slug,
                    roundId: params.roundId,
                  }),
                ]
              : [];
          },
          EventSponsors: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [
                  Router.page(EventSponsorsPage, {
                    organizationId: resolved.org.id,
                    orgSlug: resolved.org.slug,
                    competitionId: resolved.comp.id,
                    eventSlug: resolved.comp.slug,
                  }),
                ]
              : [];
          },
          EventContactSheets: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [
                  Router.page(ContactSheetsPage, {
                    organizationId: resolved.org.id,
                    orgSlug: resolved.org.slug,
                    competitionId: resolved.comp.id,
                    eventSlug: resolved.comp.slug,
                  }),
                ]
              : [];
          },
          EventExports: ({ params }) => {
            const resolved = resolveEvent(params.orgSlug, params.eventSlug);

            return resolved
              ? [Router.page(ExportsPage, { organizationId: resolved.org.id, competitionId: resolved.comp.id })]
              : [];
          },
        }),
      ];
    },
    view: (h) => {
      const { route, organizationId, orgSlug, eventState, session } = h.props;

      if (eventState === "not_found") {
        return RouteNotFound(h);
      }

      if (eventState === "error") {
        return RouteError(h);
      }

      if (eventState === "pending") {
        return RoutePending(h);
      }

      const competitionId = h.props.competitionId ?? "";
      const eventSlug = h.props.eventSlug ?? "";
      const routeKey = AppRoute.printPath(route);
      const mainClass = eventMainClass(route);

      return Match.value(route).pipe(
        Match.tags({
          OrgEvents: () => EventsPage(h, { key: routeKey, props: { organizationId, orgSlug } }),
          OrgMembers: () => MembersPage(h, { key: routeKey, props: { organizationId, session } }),
          OrgLibrary: () => LibraryPage(h, { key: routeKey, props: { organizationId } }),
          OrgSettings: () => OrganizationSettingsPage(h, { key: routeKey, props: { organizationId, session } }),
          EventOverview: () =>
            h.main.class(mainClass).children(
              OverviewPage(h, {
                key: routeKey,
                props: { organizationId, orgSlug, competitionId, eventSlug },
              }),
            ),
          EventTopics: () =>
            h.main.class(mainClass).children(
              TopicsPage(h, {
                key: routeKey,
                props: { organizationId, competitionId },
              }),
            ),
          EventClasses: () =>
            h.main.class(mainClass).children(
              ClassesPage(h, {
                key: routeKey,
                props: { organizationId, competitionId },
              }),
            ),
          EventRules: () =>
            h.main.class(mainClass).children(
              RulesPage(h, {
                key: routeKey,
                props: { organizationId, competitionId },
              }),
            ),
          EventConfiguration: () =>
            h.main.class(mainClass).children(
              SettingsPage(h, {
                key: routeKey,
                props: { organizationId, orgSlug, competitionId, eventSlug },
              }),
            ),
          EventParticipants: ({ search }) =>
            h.main.class(mainClass).children(
              ParticipantsPage(h, {
                key: routeKey,
                props: {
                  organizationId,
                  orgSlug,
                  competitionId,
                  eventSlug,
                  search: parseParticipantSearch(search),
                },
              }),
            ),
          EventParticipant: ({ params }) =>
            h.main.class(mainClass).children(
              ParticipantPage(h, {
                key: routeKey,
                props: {
                  organizationId,
                  orgSlug,
                  competitionId,
                  eventSlug,
                  participantId: params.participantId,
                },
              }),
            ),
          EventJudging: () =>
            h.main.class(mainClass).children(
              JudgingPage(h, {
                key: routeKey,
                props: {
                  organizationId,
                  orgSlug,
                  competitionId,
                  eventSlug,
                },
              }),
            ),
          EventJudgingJuror: ({ params }) =>
            h.main.class(mainClass).children(
              JurorDetailPage(h, {
                key: routeKey,
                props: {
                  organizationId,
                  orgSlug,
                  competitionId,
                  eventSlug,
                  jurorId: params.jurorId,
                },
              }),
            ),
          EventJudgingRound: ({ params }) =>
            h.main.class(mainClass).children(
              RoundPage(h, {
                key: routeKey,
                props: {
                  organizationId,
                  orgSlug,
                  competitionId,
                  eventSlug,
                  roundId: params.roundId,
                },
              }),
            ),
          EventSponsors: () =>
            h.main.class(mainClass).children(
              EventSponsorsPage(h, {
                key: routeKey,
                props: {
                  organizationId,
                  orgSlug,
                  competitionId,
                  eventSlug,
                },
              }),
            ),
          EventContactSheets: () =>
            h.main.class(mainClass).children(
              ContactSheetsPage(h, {
                key: routeKey,
                props: {
                  organizationId,
                  orgSlug,
                  competitionId,
                  eventSlug,
                },
              }),
            ),
          EventExports: () =>
            h.main.class(mainClass).children(
              ExportsPage(h, {
                key: routeKey,
                props: {
                  organizationId,
                  competitionId,
                },
              }),
            ),
        }),
        Match.orElse(() => RouteNotFound(h)),
      );
    },
  })
  .pipe(Component.provide(DashboardApiLayers));

const DashboardContentInner = Html.component({
  name: "DashboardContent",
  props: Schema.Struct({
    route: AppRoute,
    orgSlug: Schema.String,
    eventSlug: Schema.optional(Schema.String),
    session: trustedJson<SessionUser>(),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    organizations: {
      query: OrganizationsQuery,
      args: () => ({}),
    },
    organization: {
      query: OrganizationBySlugQuery,
      args: ({ props }) => ({ slug: props.orgSlug }),
    },
    competitions: {
      query: CompetitionsQuery,
      args: ({ queries }) =>
        AsyncResult.isSuccess(queries.organization) ? { organizationId: queries.organization.value.id } : undefined,
    },
    competition: {
      query: CompetitionBySlugQuery,
      args: ({ props }) => (props.eventSlug !== undefined ? { slug: props.eventSlug } : undefined),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { route, orgSlug, eventSlug, session } = h.props;
    const organizations = AsyncResult.isSuccess(h.queries.organizations) ? h.queries.organizations.value : [];
    const orgQuery = h.queries.organization;

    if (AsyncResult.isFailure(orgQuery)) {
      return isNotFoundCause(orgQuery.cause) ? RouteNotFound(h) : RouteError(h);
    }

    const organization = AsyncResult.isSuccess(orgQuery)
      ? orgQuery.value
      : organizations.find((org) => org.slug === orgSlug);

    if (!organization) {
      return RoutePending(h);
    }

    const competitions = AsyncResult.isSuccess(h.queries.competitions) ? h.queries.competitions.value : [];
    const compQuery = h.queries.competition;

    const resolvedCompetition =
      eventSlug !== undefined
        ? AsyncResult.isSuccess(compQuery)
          ? compQuery.value
          : competitions.find((comp) => comp.slug === eventSlug && comp.organization_id === organization.id)
        : undefined;

    const eventState: "ready" | "pending" | "not_found" | "error" =
      eventSlug === undefined
        ? "ready"
        : AsyncResult.isFailure(compQuery)
          ? isNotFoundCause(compQuery.cause)
            ? "not_found"
            : "error"
          : !resolvedCompetition
            ? "pending"
            : resolvedCompetition.organization_id !== organization.id
              ? "not_found"
              : "ready";

    const validCompetition = eventState === "ready" ? resolvedCompetition : undefined;

    const bodyProps =
      validCompetition !== undefined
        ? {
            route,
            organizationId: organization.id,
            orgSlug: organization.slug,
            competitionId: validCompetition.id,
            eventSlug: validCompetition.slug,
            eventState,
            session,
          }
        : {
            route,
            organizationId: organization.id,
            orgSlug: organization.slug,
            eventState,
            session,
          };

    return OrganizationLayout(h, {
      key: `org-layout:${organization.id}`,
      props:
        validCompetition !== undefined
          ? {
              organizationId: organization.id,
              orgSlug: organization.slug,
              competitionId: validCompetition.id,
              eventSlug: validCompetition.slug,
              activeSection: route._tag,
              session,
            }
          : {
              organizationId: organization.id,
              orgSlug: organization.slug,
              activeSection: route._tag,
              session,
            },
      slots: {
        content: DashboardPageBody(h, {
          key: "dashboard-page-body",
          props: bodyProps,
        }),
      },
    });
  },
});

export const DashboardContent = DashboardContentInner.pipe(Component.provide(DashboardApiLayers));
