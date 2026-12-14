import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import { Toaster, ToasterRelay, ToastProvider } from "effect/ui/kit";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiLayers } from "@/api/layers.ts";
import { OrganizationsQuery } from "@/api/organizations.ts";
import { SessionQuery, type SessionUser } from "@/api/session.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiCommandsLayer } from "@/components/ui/toast.ts";
import { LoginPage } from "@/features/account/LoginPage.ts";
import { OnboardingPage } from "@/features/account/OnboardingPage.ts";
import { OrganizationLayout } from "@/features/dashboard/OrganizationLayout.ts";
import { LandingPage } from "@/features/landing/LandingPage.ts";
import { EntryPage } from "@/features/live/EntryPage.ts";
import { EventPage } from "@/features/live/EventPage.ts";
import { JurorPage } from "@/features/live/JurorPage.ts";
import { LivePage } from "@/features/live/LivePage.ts";
import { VotePage } from "@/features/live/VotePage.ts";
import { PortalEventPage } from "@/features/portal/PortalEventPage.ts";
import { PortalPage } from "@/features/portal/PortalPage.ts";
import { NewEventPage } from "@/features/setup/NewEventPage.ts";
import { SetupPage } from "@/features/setup/SetupPage.ts";
import { baseLocale, getLocale } from "@/paraglide/runtime.js";
import { DashboardContent } from "./DashboardContent.ts";
import { AppNavigation, AppRoute, isMutedSurfaceRoute, isTranslatedRoute } from "./routes.ts";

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
      onChange: (result) =>
        AsyncResult.isSuccess(result)
          ? DashboardRedirectMessage.Resolved({ organizationId: result.value[0]?.id ?? null })
          : undefined,
    },
  },
}).make({
  init: () => null,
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
  SessionChanged: { signedIn: Schema.Boolean },
});

const needsAuth = (route: AppRoute): boolean =>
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
      EventConfiguration: () => true,
      EventParticipants: () => true,
      EventParticipant: () => true,
      EventJudging: () => true,
      EventJudgingRound: () => true,
    }),
    Match.orElse(() => false),
  );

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
      EventJudgingRound: ({ params }) => ({
        organizationId: params.organizationId,
        competitionId: params.competitionId,
      }),
    }),
    Match.orElse(() => null),
  );

const AppShell = Html.component({
  name: "BlikkaShell",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: ShellMessage,
  queries: {
    session: {
      query: SessionQuery,
      args: () => ({}),
      onChange: (result) =>
        AsyncResult.isSuccess(result) ? ShellMessage.SessionChanged({ signedIn: result.value !== null }) : undefined,
    },
  },
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: ($, { route }) => {
      const next = $.evolve({ route });

      if (AsyncResult.isSuccess($.queries.session)) {
        if ($.queries.session.value === null && needsAuth(route)) {
          return next.run(AppNavigation.Login.replace().pipe(Command.asNoop));
        }

        if ($.queries.session.value !== null && isLoginRoute(route)) {
          return next.run(AppNavigation.DashboardIndex.replace().pipe(Command.asNoop));
        }
      }

      return next;
    },
    SessionChanged: ($, { signedIn }) => {
      if (!signedIn && needsAuth($.model.route)) {
        return $.run(AppNavigation.Login.replace().pipe(Command.asNoop));
      }

      if (signedIn && isLoginRoute($.model.route)) {
        return $.run(AppNavigation.DashboardIndex.replace().pipe(Command.asNoop));
      }

      return $.model;
    },
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => ShellMessage.ChangedRoute({ route })),
  ],
  head: ({ model }) => [
    Head.title("Blikka"),
    HtmlHead.lang(isTranslatedRoute(model.route) ? getLocale() : baseLocale),
    ...(isMutedSurfaceRoute(model.route) ? [HtmlHead.htmlData("data-surface", "muted")] : []),
  ],
  view: (h, { route }) => {
    const renderRoute = (session: SessionUser | null) => {
      const routeKey = AppRoute.printPath(route);
      const dashboardTarget = dashboardShellTarget(route);

      if (dashboardTarget !== null) {
        if (!session) {
          return LoginPage(h, { key: "auth-login", props: {} });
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
          slots: {
            content: DashboardContent(h, {
              key: "dashboard-content",
              props: { route, session },
            }),
          },
        });
      }

      return Match.value(route).pipe(
        Match.tags({
          Index: () => LandingPage(h, { key: routeKey, props: { signedIn: session !== null } }),
          Login: () =>
            session
              ? DashboardRedirect(h, { key: "dashboard-redirect", props: {} })
              : LoginPage(h, { key: routeKey, props: {} }),
          Onboarding: () =>
            session
              ? OnboardingPage(h, { key: routeKey, props: { session } })
              : LoginPage(h, { key: "auth-login", props: {} }),
          Judge: ({ params }) => JurorPage(h, { key: routeKey, props: { token: params.token } }),
          PortalIndex: ({ search }) =>
            PortalPage(h, {
              key: routeKey,
              props: search.email !== undefined ? { session, email: search.email } : { session },
            }),
          PortalEvent: ({ params, search }) =>
            PortalEventPage(h, {
              key: routeKey,
              props:
                search.email !== undefined
                  ? { slug: params.slug, session, email: search.email }
                  : { slug: params.slug, session },
            }),
          EventWelcome: ({ params, search }) =>
            EventPage(h, {
              key: routeKey,
              props:
                search.number !== undefined
                  ? { slug: params.slug, session, number: search.number }
                  : { slug: params.slug, session },
            }),
          EventJoin: ({ params, search }) =>
            EntryPage(h, {
              key: `/e/${params.slug}/join`,
              props:
                search.number !== undefined
                  ? { slug: params.slug, step: params.step, session, number: search.number }
                  : { slug: params.slug, step: params.step, session },
            }),
          EventLive: ({ params }) => LivePage(h, { key: routeKey, props: { slug: params.slug, session } }),
          EventVote: ({ params }) =>
            VotePage(h, { key: routeKey, props: { slug: params.slug, ballotId: params.ballotId, session } }),
          DashboardIndex: () =>
            session
              ? DashboardRedirect(h, { key: "dashboard-redirect", props: {} })
              : LoginPage(h, { key: "auth-login", props: {} }),
          EventNew: ({ params }) =>
            session
              ? NewEventPage(h, { key: routeKey, props: { organizationId: params.organizationId } })
              : LoginPage(h, { key: "auth-login", props: {} }),
          EventSetup: ({ params, search }) => {
            if (!session) {
              return LoginPage(h, { key: "auth-login", props: {} });
            }

            const key = `/dashboard/${params.organizationId}/events/${params.competitionId}/setup`;

            if (search.from !== undefined && search.template !== undefined) {
              return SetupPage(h, {
                key,
                props: {
                  organizationId: params.organizationId,
                  competitionId: params.competitionId,
                  step: params.step,
                  from: search.from,
                  template: search.template,
                },
              });
            }

            if (search.from !== undefined) {
              return SetupPage(h, {
                key,
                props: {
                  organizationId: params.organizationId,
                  competitionId: params.competitionId,
                  step: params.step,
                  from: search.from,
                },
              });
            }

            if (search.template !== undefined) {
              return SetupPage(h, {
                key,
                props: {
                  organizationId: params.organizationId,
                  competitionId: params.competitionId,
                  step: params.step,
                  template: search.template,
                },
              });
            }

            return SetupPage(h, {
              key,
              props: {
                organizationId: params.organizationId,
                competitionId: params.competitionId,
                step: params.step,
              },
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

    return ToastProvider(h, {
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
                  toastProvider.title({ element: h.div.attr("data-slot", "toast-title"), toast }).children(toast.title),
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
    });
  },
});

export const Shell = AppShell.pipe(
  Component.provide(Layer.mergeAll(Toaster.layer, UiCommandsLayer.pipe(Layer.provide(Toaster.layer)), ApiLayers)),
);
