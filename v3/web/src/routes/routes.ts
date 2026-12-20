import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Route from "effect/ui/Route";
import * as Router from "effect/ui/Router";

const optionalString = Schema.optional(Schema.String);

const optionalPositiveInt = Schema.optional(
  Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
);

export const AppRoute = Route.union({
  Index: Route.make("/"),
  Login: Route.make("/login"),
  Onboarding: Route.make("/onboarding"),
  Judge: Route.make("/judge/:token", {
    params: { token: Schema.String },
  }),
  PortalIndex: Route.make("/portal", {
    search: { email: optionalString },
  }),
  PortalEvent: Route.make("/portal/:slug", {
    params: { slug: Schema.String },
    search: { email: optionalString },
  }),
  EventWelcome: Route.make("/e/:slug", {
    params: { slug: Schema.String },
    search: { number: optionalPositiveInt },
  }),
  EventJoin: Route.make("/e/:slug/join/:step", {
    params: { slug: Schema.String, step: Schema.String },
    search: { number: optionalPositiveInt },
  }),
  EventLive: Route.make("/e/:slug/live", {
    params: { slug: Schema.String },
  }),
  EventVote: Route.make("/e/:slug/vote/:ballotId", {
    params: { slug: Schema.String, ballotId: Schema.String },
  }),
  DashboardIndex: Route.make("/dashboard"),
  OrgEvents: Route.make("/dashboard/:organizationId", {
    params: { organizationId: Schema.String },
  }),
  OrgMembers: Route.make("/dashboard/:organizationId/members", {
    params: { organizationId: Schema.String },
  }),
  OrgSettings: Route.make("/dashboard/:organizationId/settings", {
    params: { organizationId: Schema.String },
  }),
  EventNew: Route.make("/dashboard/:organizationId/events/new", {
    params: { organizationId: Schema.String },
  }),
  EventSetup: Route.make("/dashboard/:organizationId/events/:competitionId/setup/:step", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
      step: Schema.String,
    },
    search: {
      from: Schema.optional(Schema.Literals(["overview"])),
      template: Schema.optional(Schema.Literals(["marathon", "by-camera"])),
    },
  }),
  EventOverview: Route.make("/dashboard/:organizationId/events/:competitionId", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
  }),
  EventTopics: Route.make("/dashboard/:organizationId/events/:competitionId/topics", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
  }),
  EventClasses: Route.make("/dashboard/:organizationId/events/:competitionId/classes", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
  }),
  EventRules: Route.make("/dashboard/:organizationId/events/:competitionId/rules", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
  }),
  EventConfiguration: Route.make("/dashboard/:organizationId/events/:competitionId/configuration", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
  }),
  EventParticipants: Route.make("/dashboard/:organizationId/events/:competitionId/participants", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
    search: {
      page: optionalPositiveInt,
      query: optionalString,
      status: Schema.optional(Schema.Literals(["not_registered", "not_started", "working", "finished"])),
      validation_status: Schema.optional(Schema.Literals(["none", "passed", "unverified", "flagged"])),
      class_id: optionalString,
      division_id: optionalString,
      sorting: Schema.optional(
        Schema.Literals([
          "reference",
          "-reference",
          "name",
          "-name",
          "topics",
          "-topics",
          "last_submitted_at",
          "-last_submitted_at",
        ]),
      ),
    },
  }),
  EventParticipant: Route.make("/dashboard/:organizationId/events/:competitionId/participants/:participantId", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
      participantId: Schema.String,
    },
  }),
  EventJudging: Route.make("/dashboard/:organizationId/events/:competitionId/judging", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
  }),
  EventJudgingJuror: Route.make("/dashboard/:organizationId/events/:competitionId/judging/jurors/:jurorId", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
      jurorId: Schema.String,
    },
  }),
  EventJudgingRound: Route.make("/dashboard/:organizationId/events/:competitionId/judging/:roundId", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
      roundId: Schema.String,
    },
  }),
  EventContactSheets: Route.make("/dashboard/:organizationId/events/:competitionId/contact-sheets", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
  }),
  EventExports: Route.make("/dashboard/:organizationId/events/:competitionId/exports", {
    params: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
  }),
  NotFound: Route.make("/*"),
});

export type AppRoute = typeof AppRoute.Type;

export const AppNavigation = Router.navigable(AppRoute);

export const needsAuth = (route: AppRoute): boolean =>
  Match.value(route).pipe(
    Match.tags({
      Onboarding: () => true,
      DashboardIndex: () => true,
      OrgEvents: () => true,
      OrgMembers: () => true,
      OrgSettings: () => true,
      EventNew: () => true,
      EventSetup: () => true,
      EventOverview: () => true,
      EventTopics: () => true,
      EventClasses: () => true,
      EventRules: () => true,
      EventConfiguration: () => true,
      EventParticipants: () => true,
      EventParticipant: () => true,
      EventJudging: () => true,
      EventJudgingJuror: () => true,
      EventJudgingRound: () => true,
      EventContactSheets: () => true,
      EventExports: () => true,
    }),
    Match.orElse(() => false),
  );

export const isTranslatedRoute = (route: AppRoute): boolean =>
  Match.value(route).pipe(
    Match.tags({
      Index: () => true,
      Judge: () => true,
      PortalIndex: () => true,
      PortalEvent: () => true,
      EventWelcome: () => true,
      EventJoin: () => true,
      EventLive: () => true,
      EventVote: () => true,
    }),
    Match.orElse(() => false),
  );

export const isMutedSurfaceRoute = (route: AppRoute): boolean =>
  Match.value(route).pipe(
    Match.tags({
      Judge: () => true,
      PortalIndex: () => true,
      PortalEvent: () => true,
      EventJoin: () => true,
      EventLive: () => true,
      EventVote: () => true,
    }),
    Match.orElse(() => false),
  );
