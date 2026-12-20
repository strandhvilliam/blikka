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
  Terms: Route.make("/terms"),
  Privacy: Route.make("/privacy"),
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
  EventTerms: Route.make("/e/:slug/terms", {
    params: { slug: Schema.String },
  }),
  EventJoin: Route.make("/e/:slug/join/:step", {
    params: { slug: Schema.String, step: Schema.String },
    search: { number: optionalPositiveInt },
  }),
  EventLive: Route.make("/e/:slug/live", {
    params: { slug: Schema.String },
  }),
  EventGuestAccess: Route.make("/e/:slug/guest/:token", {
    params: { slug: Schema.String, token: Schema.String },
  }),
  EventVote: Route.make("/e/:slug/vote/:ballotId", {
    params: { slug: Schema.String, ballotId: Schema.String },
  }),
  DashboardIndex: Route.make("/dashboard"),
  OrgEvents: Route.make("/dashboard/:orgSlug", {
    params: { orgSlug: Schema.String },
  }),
  OrgMembers: Route.make("/dashboard/:orgSlug/members", {
    params: { orgSlug: Schema.String },
  }),
  OrgLibrary: Route.make("/dashboard/:orgSlug/library", {
    params: { orgSlug: Schema.String },
  }),
  OrgSettings: Route.make("/dashboard/:orgSlug/settings", {
    params: { orgSlug: Schema.String },
  }),
  EventNew: Route.make("/dashboard/:orgSlug/events/new", {
    params: { orgSlug: Schema.String },
  }),
  EventSetup: Route.make("/dashboard/:orgSlug/events/:eventSlug/setup/:step", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
      step: Schema.String,
    },
    search: {
      from: Schema.optional(Schema.Literals(["overview"])),
      template: Schema.optional(Schema.Literals(["marathon", "by-camera"])),
    },
  }),
  EventOverview: Route.make("/dashboard/:orgSlug/events/:eventSlug", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
    },
  }),
  EventTopics: Route.make("/dashboard/:orgSlug/events/:eventSlug/topics", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
    },
  }),
  EventClasses: Route.make("/dashboard/:orgSlug/events/:eventSlug/classes", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
    },
  }),
  EventRules: Route.make("/dashboard/:orgSlug/events/:eventSlug/rules", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
    },
  }),
  EventConfiguration: Route.make("/dashboard/:orgSlug/events/:eventSlug/configuration", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
    },
  }),
  EventParticipants: Route.make("/dashboard/:orgSlug/events/:eventSlug/participants", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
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
  EventParticipant: Route.make("/dashboard/:orgSlug/events/:eventSlug/participants/:participantId", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
      participantId: Schema.String,
    },
  }),
  EventJudging: Route.make("/dashboard/:orgSlug/events/:eventSlug/judging", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
    },
  }),
  EventJudgingJuror: Route.make("/dashboard/:orgSlug/events/:eventSlug/judging/jurors/:jurorId", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
      jurorId: Schema.String,
    },
  }),
  EventJudgingRound: Route.make("/dashboard/:orgSlug/events/:eventSlug/judging/:roundId", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
      roundId: Schema.String,
    },
  }),
  EventSponsors: Route.make("/dashboard/:orgSlug/events/:eventSlug/sponsors", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
    },
  }),
  EventContactSheets: Route.make("/dashboard/:orgSlug/events/:eventSlug/contact-sheets", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
    },
  }),
  EventExports: Route.make("/dashboard/:orgSlug/events/:eventSlug/exports", {
    params: {
      orgSlug: Schema.String,
      eventSlug: Schema.String,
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
      OrgLibrary: () => true,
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
      EventSponsors: () => true,
      EventContactSheets: () => true,
      EventExports: () => true,
    }),
    Match.orElse(() => false),
  );

export const isTranslatedRoute = (route: AppRoute): boolean =>
  Match.value(route).pipe(
    Match.tags({
      Index: () => true,
      Terms: () => true,
      Privacy: () => true,
      Judge: () => true,
      PortalIndex: () => true,
      PortalEvent: () => true,
      EventWelcome: () => true,
      EventTerms: () => true,
      EventJoin: () => true,
      EventLive: () => true,
      EventGuestAccess: () => true,
      EventVote: () => true,
    }),
    Match.orElse(() => false),
  );

export const isMutedSurfaceRoute = (route: AppRoute): boolean =>
  Match.value(route).pipe(
    Match.tags({
      Login: () => true,
      Judge: () => true,
      PortalIndex: () => true,
      PortalEvent: () => true,
      EventWelcome: () => true,
      EventJoin: () => true,
      EventLive: () => true,
      EventGuestAccess: () => true,
      EventVote: () => true,
    }),
    Match.orElse(() => false),
  );
