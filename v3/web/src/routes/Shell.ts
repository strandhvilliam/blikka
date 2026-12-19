import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import { Toaster, ToasterRelay, ToastProvider } from "effect/ui/kit";
import * as Router from "effect/ui/Router";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { LiveLayer } from "@/api/live.ts";
import { OrganizationsLayer, OrganizationsQuery } from "@/api/organizations.ts";
import { SessionLayer, SessionQuery, type SessionUser } from "@/api/session.ts";
import { ColorSchemeProvider, NowProvider } from "@/components/AppProviders.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiCommandsLayer } from "@/components/ui/toast.ts";
import { baseLocale, getLocale } from "@/paraglide/runtime.js";
import { AppNavigation, AppRoute, isMutedSurfaceRoute, isTranslatedRoute, needsAuth } from "./routes.ts";

const loadLandingPage = () => import("@/features/landing/LandingPage.ts");
const loadLoginPage = () => import("@/features/account/LoginPage.ts");
const loadOnboardingPage = () => import("@/features/account/OnboardingPage.ts");
const loadOrganizationLayout = () => import("@/features/dashboard/OrganizationLayout.ts");
const loadDashboardContent = () => import("./DashboardContent.ts");
const loadEventPage = () => import("@/features/live/EventPage.ts");
const loadEntryPage = () => import("@/features/live/EntryPage.ts");
const loadLivePage = () => import("@/features/live/LivePage.ts");
const loadVotePage = () => import("@/features/live/VotePage.ts");
const loadJurorPage = () => import("@/features/live/JurorPage.ts");
const loadPortalPage = () => import("@/features/portal/PortalPage.ts");
const loadPortalEventPage = () => import("@/features/portal/PortalEventPage.ts");
const loadNewEventPage = () => import("@/features/setup/NewEventPage.ts");
const loadSetupPage = () => import("@/features/setup/SetupPage.ts");

const LandingPage = Component.lazy("LandingPage", () => loadLandingPage().then((module) => module.LandingPage));

const LoginPage = Component.lazy("LoginPage", () => loadLoginPage().then((module) => module.LoginPage));

const OnboardingPage = Component.lazy("OnboardingPage", () =>
  loadOnboardingPage().then((module) => module.OnboardingPage),
);

const OrganizationLayout = Component.lazy("OrganizationLayout", () =>
  loadOrganizationLayout().then((module) => module.OrganizationLayout),
);

const DashboardContent = Component.lazy("DashboardContent", () =>
  loadDashboardContent().then((module) => module.DashboardContent),
);

const EventPage = Component.lazy("EventPage", () => loadEventPage().then((module) => module.EventPage));

const EntryPage = Component.lazy("EntryPage", () => loadEntryPage().then((module) => module.EntryPage));

const LivePage = Component.lazy("LivePage", () => loadLivePage().then((module) => module.LivePage));

const VotePage = Component.lazy("VotePage", () => loadVotePage().then((module) => module.VotePage));

const JurorPage = Component.lazy("JurorPage", () => loadJurorPage().then((module) => module.JurorPage));

const PortalPage = Component.lazy("PortalPage", () => loadPortalPage().then((module) => module.PortalPage));

const PortalEventPage = Component.lazy("PortalEventPage", () =>
  loadPortalEventPage().then((module) => module.PortalEventPage),
);

const NewEventPage = Component.lazy("NewEventPage", () => loadNewEventPage().then((module) => module.NewEventPage));

const SetupPage = Component.lazy("SetupPage", () => loadSetupPage().then((module) => module.SetupPage));

const routeFallback =
  <M>(h: Html.H<M>) =>
  (result: Component.Lazy.Result) =>
    AsyncResult.isFailure(result) ? RouteError(h) : RoutePending(h);

const DashboardRedirectMessage = UiSchema.TaggedEnum({
  Resolved: { organizationId: Schema.NullOr(Schema.String) },
});

const DashboardRedirect = Html.component({
  name: "DashboardRedirect",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: DashboardRedirectMessage,
  queries: {
    organizations: {
      query: OrganizationsQuery,
      args: () => ({}),
    },
  },
}).make({
  init: () => null,
  subscriptions: ({ queries }) => [
    AsyncResult.isSuccess(queries.organizations)
      ? Subscription.make("dashboard-redirect", queries.organizations.value[0]?.id ?? null, (organizationId) =>
          Stream.make(DashboardRedirectMessage.Resolved({ organizationId })),
        )
      : false,
  ],
  update: {
    Resolved: ($, { organizationId }) =>
      $.run(
        organizationId
          ? AppNavigation.OrgEvents.replace({ params: { organizationId } }).pipe(Command.asNoop)
          : AppNavigation.Onboarding.replace().pipe(Command.asNoop),
      ),
  },
  view: (h) =>
    AsyncResult.match(h.queries.organizations, {
      onInitial: () => RoutePending(h),
      onFailure: () => RouteError(h),
      onSuccess: () => RoutePending(h),
    }),
});

const ShellMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  RedirectedToLogin: {},
  RedirectedToDashboard: {},
});

const isLoginRoute = (route: AppRoute): boolean =>
  Match.value(route).pipe(
    Match.tag("Login", () => true),
    Match.orElse(() => false),
  );

const dashboardShellTarget = (
  route: AppRoute,
): { readonly organizationId: string; readonly competitionId?: string } | null =>
  Match.value(route).pipe(
    Match.tags({
      OrgEvents: ({ params }) => ({ organizationId: params.organizationId }),
      OrgMembers: ({ params }) => ({ organizationId: params.organizationId }),
      OrgSettings: ({ params }) => ({ organizationId: params.organizationId }),
      EventOverview: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
      EventTopics: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
      EventClasses: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
      EventConfiguration: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
      EventParticipants: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
      EventParticipant: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
      EventJudging: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
      EventJudgingJuror: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
      EventJudgingRound: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
    }),
    Match.orElse(() => null),
  );

const authRedirectTarget = (route: AppRoute, signedIn: boolean): "login" | "dashboard" | null => {
  if (!signedIn && needsAuth(route)) {
    return "login";
  }

  if (signedIn && isLoginRoute(route)) {
    return "dashboard";
  }

  return null;
};

const nextPreloadTarget = (route: AppRoute): "entry" | "live" | null =>
  Match.value(route).pipe(
    Match.tags({
      EventWelcome: () => "entry" as const,
      EventJoin: () => "live" as const,
    }),
    Match.orElse(() => null),
  );

const preloadChunk = (target: "entry" | "live") =>
  Stream.fromEffect(
    Effect.tryPromise({
      try: () => (target === "entry" ? EntryPage.preload() : LivePage.preload()),
      catch: () => "preload_failed" as const,
    }).pipe(Effect.ignore),
  ).pipe(Stream.drain);

const setupPageProps = (
  params: {
    readonly organizationId: string;
    readonly competitionId: string;
    readonly step: string;
  },
  search: {
    readonly from?: "overview" | undefined;
    readonly template?: "marathon" | "by-camera" | undefined;
  },
) => {
  if (search.from !== undefined && search.template !== undefined) {
    return {
      organizationId: params.organizationId,
      competitionId: params.competitionId,
      step: params.step,
      from: search.from,
      template: search.template,
    };
  }

  if (search.from !== undefined) {
    return {
      organizationId: params.organizationId,
      competitionId: params.competitionId,
      step: params.step,
      from: search.from,
    };
  }

  if (search.template !== undefined) {
    return {
      organizationId: params.organizationId,
      competitionId: params.competitionId,
      step: params.step,
      template: search.template,
    };
  }

  return {
    organizationId: params.organizationId,
    competitionId: params.competitionId,
    step: params.step,
  };
};

const ShellPrefetchRoutes = AppRoute.subset(["Index", "Login", "EventWelcome", "EventJoin"]);

const prefetchForSession = (session: SessionUser | null) =>
  Router.prefetch(ShellPrefetchRoutes, {
    Index: () => [Router.page(LandingPage, { signedIn: session !== null })],
    Login: () => (session ? [] : [Router.page(LoginPage, {})]),
    EventWelcome: ({ params, search }) => [
      Router.page(
        EventPage,
        search.number !== undefined
          ? { slug: params.slug, session, number: search.number }
          : { slug: params.slug, session },
      ),
    ],
    EventJoin: ({ params, search }) => [
      Router.page(
        EntryPage,
        search.number !== undefined
          ? { slug: params.slug, step: params.step, session, number: search.number }
          : { slug: params.slug, step: params.step, session },
      ),
    ],
  });

const AppShell = Html.component({
  name: "BlikkaShell",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: ShellMessage,
  queries: {
    session: {
      query: SessionQuery,
      args: () => ({}),
    },
  },
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
    RedirectedToLogin: ($) => $.run(AppNavigation.Login.replace().pipe(Command.asNoop)),
    RedirectedToDashboard: ($) => $.run(AppNavigation.DashboardIndex.replace().pipe(Command.asNoop)),
  },
  subscriptions: ({ model, queries }) => {
    const session = AsyncResult.isSuccess(queries.session) ? queries.session.value : null;

    const redirectTarget = AsyncResult.isSuccess(queries.session)
      ? authRedirectTarget(model.route, session !== null)
      : null;

    const preloadTarget = nextPreloadTarget(model.route);

    return [
      Router.subscription(AppRoute, model.route, (route) => ShellMessage.ChangedRoute({ route })),
      prefetchForSession(session),
      redirectTarget === "login"
        ? Subscription.make("auth-redirect-login", AppRoute.printPath(model.route), () =>
            Stream.make(ShellMessage.RedirectedToLogin()),
          )
        : false,
      redirectTarget === "dashboard"
        ? Subscription.make("auth-redirect-dashboard", AppRoute.printPath(model.route), () =>
            Stream.make(ShellMessage.RedirectedToDashboard()),
          )
        : false,
      preloadTarget !== null
        ? Subscription.make("preload-next", preloadTarget, () => preloadChunk(preloadTarget))
        : false,
    ];
  },
  head: ({ model }) => [
    Head.title("Blikka"),
    HtmlHead.lang(isTranslatedRoute(model.route) ? getLocale() : baseLocale),
    ...(isMutedSurfaceRoute(model.route) ? [HtmlHead.htmlData("data-surface", "muted")] : []),
  ],
  view: (h, { route }) => {
    const fallback = routeFallback(h);

    const renderRoute = (session: SessionUser | null) => {
      const routeKey = AppRoute.printPath(route);
      const dashboardTarget = dashboardShellTarget(route);

      if (dashboardTarget !== null) {
        if (!session) {
          return LoginPage(h, { key: "auth-login", props: {}, fallback });
        }

        return OrganizationLayout(h, {
          key: `org-layout:${dashboardTarget.organizationId}`,
          props:
            dashboardTarget.competitionId !== undefined
              ? {
                  organizationId: dashboardTarget.organizationId,
                  competitionId: dashboardTarget.competitionId,
                  activeSection: route._tag,
                  session,
                }
              : {
                  organizationId: dashboardTarget.organizationId,
                  activeSection: route._tag,
                  session,
                },
          fallback,
          slots: {
            content: DashboardContent(h, {
              key: "dashboard-content",
              props: { route, session },
              fallback,
            }),
          },
        });
      }

      return Match.value(route).pipe(
        Match.tags({
          Index: () => LandingPage(h, { key: routeKey, props: { signedIn: session !== null }, fallback }),
          Login: () =>
            session
              ? DashboardRedirect(h, { key: "dashboard-redirect", props: {} })
              : LoginPage(h, { key: routeKey, props: {}, fallback }),
          Onboarding: () =>
            session
              ? OnboardingPage(h, { key: routeKey, props: { session }, fallback })
              : LoginPage(h, { key: "auth-login", props: {}, fallback }),
          Judge: ({ params }) => JurorPage(h, { key: routeKey, props: { token: params.token }, fallback }),
          PortalIndex: ({ search }) =>
            PortalPage(h, {
              key: routeKey,
              props: search.email !== undefined ? { session, email: search.email } : { session },
              fallback,
            }),
          PortalEvent: ({ params, search }) =>
            PortalEventPage(h, {
              key: routeKey,
              props:
                search.email !== undefined
                  ? { slug: params.slug, session, email: search.email }
                  : { slug: params.slug, session },
              fallback,
            }),
          EventWelcome: ({ params, search }) =>
            EventPage(h, {
              key: routeKey,
              props:
                search.number !== undefined
                  ? { slug: params.slug, session, number: search.number }
                  : { slug: params.slug, session },
              fallback,
            }),
          EventJoin: ({ params, search }) =>
            EntryPage(h, {
              key: `/e/${params.slug}/join`,
              props:
                search.number !== undefined
                  ? { slug: params.slug, step: params.step, session, number: search.number }
                  : { slug: params.slug, step: params.step, session },
              fallback,
            }),
          EventLive: ({ params }) => LivePage(h, { key: routeKey, props: { slug: params.slug, session }, fallback }),
          EventVote: ({ params }) =>
            VotePage(h, { key: routeKey, props: { slug: params.slug, ballotId: params.ballotId, session }, fallback }),
          DashboardIndex: () =>
            session
              ? DashboardRedirect(h, { key: "dashboard-redirect", props: {} })
              : LoginPage(h, { key: "auth-login", props: {}, fallback }),
          EventNew: ({ params }) =>
            session
              ? NewEventPage(h, { key: routeKey, props: { organizationId: params.organizationId }, fallback })
              : LoginPage(h, { key: "auth-login", props: {}, fallback }),
          EventSetup: ({ params, search }) => {
            if (!session) {
              return LoginPage(h, { key: "auth-login", props: {}, fallback });
            }

            const key = `/dashboard/${params.organizationId}/events/${params.competitionId}/setup`;

            return SetupPage(h, {
              key,
              props: setupPageProps(params, search),
              fallback,
            });
          },
        }),
        Match.orElse(() => RouteNotFound(h)),
      );
    };

    const page = AsyncResult.match(h.queries.session, {
      onInitial: () => (needsAuth(route) ? RoutePending(h) : renderRoute(null)),
      onFailure: () => (needsAuth(route) ? RouteError(h) : renderRoute(null)),
      onSuccess: ({ value }) => renderRoute(value),
    });

    return NowProvider(h, {
      key: "app-now",
      props: {},
      view: () =>
        ColorSchemeProvider(h, {
          key: "app-color-scheme",
          props: {},
          view: () =>
            ToastProvider(h, {
              props: { limit: 4, swipeDirections: ["right"] },
              view: (toastProvider) =>
                h.div.style({ display: "contents" }).children(
                  page,
                  ToasterRelay(h, {}),
                  toastProvider.viewport(h.div.attr("data-slot", "toast-viewport")).children(
                    toastProvider.toasts.map((toast) =>
                      toastProvider
                        .root({
                          element: h.div.attr("data-slot", "toast"),
                          toast,
                        })
                        .children(
                          toastProvider
                            .title({ element: h.div.attr("data-slot", "toast-title"), toast })
                            .children(toast.title),
                          toast.description !== undefined &&
                            toastProvider
                              .description({ element: h.div.attr("data-slot", "toast-description"), toast })
                              .children(toast.description),
                          toastProvider
                            .close({
                              element: h.button.attr("data-slot", "toast-close").attr("aria-label", "Dismiss"),
                              toast,
                            })
                            .children("×"),
                        ),
                    ),
                  ),
                ),
            }),
        }),
    });
  },
});

export const Shell = AppShell.pipe(
  Component.provide(
    Layer.mergeAll(
      Toaster.layer,
      UiCommandsLayer.pipe(Layer.provide(Toaster.layer)),
      SessionLayer,
      OrganizationsLayer,
      LiveLayer,
    ),
  ),
);
