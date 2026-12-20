import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as Router from "effect/ui/Router";
import { ApiClient } from "@/api/ApiClient.ts";
import { SURFACE_THEME_COLORS } from "@/lib/colorScheme.ts";
import type { WebsiteEnv } from "@/lib/env.ts";
import { captureServerError } from "@/lib/sentry.ts";
import { AppRoute, isMutedSurfaceRoute, needsAuth } from "./routes.ts";
import { Shell } from "./Shell.ts";

export type WebsiteAssets = {
  readonly isDev: boolean;
  readonly scripts: ReadonlyArray<string>;
  readonly styles: ReadonlyArray<string>;
  readonly routeChunks?: Readonly<Record<string, ReadonlyArray<string>>> | undefined;
  readonly routeStyles?: Readonly<Record<string, ReadonlyArray<string>>> | undefined;
};

const routeEntryKeys = (route: AppRoute | undefined): ReadonlyArray<string> => {
  if (route === undefined) {
    return [];
  }

  return Match.value(route).pipe(
    Match.tags({
      Index: () => ["src/features/landing/LandingPage.ts"],
      Terms: () => ["src/features/legal/PlatformLegalPage.ts"],
      Privacy: () => ["src/features/legal/PlatformLegalPage.ts"],
      Login: () => ["src/features/account/LoginPage.ts"],
      Onboarding: () => ["src/features/account/OnboardingPage.ts"],
      Judge: () => ["src/features/live/JurorPage.ts"],
      PortalIndex: () => ["src/features/portal/PortalPage.ts"],
      PortalEvent: () => ["src/features/portal/PortalEventPage.ts"],
      EventWelcome: () => ["src/features/live/EventPage.ts"],
      EventTerms: () => ["src/features/legal/EventTermsPage.ts"],
      EventJoin: () => ["src/features/live/EntryPage.ts"],
      EventLive: () => ["src/features/live/LivePage.ts"],
      EventGuestAccess: () => ["src/features/live/GuestAccessPage.ts"],
      EventVote: () => ["src/features/live/VotePage.ts"],
      EventNew: () => ["src/features/setup/NewEventPage.ts"],
      EventSetup: () => ["src/features/setup/SetupPage.ts"],
      OrgEvents: () => ["src/routes/DashboardContent.ts"],
      OrgMembers: () => ["src/routes/DashboardContent.ts"],
      OrgLibrary: () => ["src/routes/DashboardContent.ts"],
      OrgSettings: () => ["src/routes/DashboardContent.ts"],
      EventOverview: () => ["src/routes/DashboardContent.ts"],
      EventTopics: () => ["src/routes/DashboardContent.ts"],
      EventClasses: () => ["src/routes/DashboardContent.ts"],
      EventRules: () => ["src/routes/DashboardContent.ts"],
      EventConfiguration: () => ["src/routes/DashboardContent.ts"],
      EventParticipants: () => ["src/routes/DashboardContent.ts"],
      EventParticipant: () => ["src/routes/DashboardContent.ts"],
      EventJudging: () => ["src/routes/DashboardContent.ts"],
      EventJudgingJuror: () => ["src/routes/DashboardContent.ts"],
      EventJudgingRound: () => ["src/routes/DashboardContent.ts"],
      EventSponsors: () => ["src/routes/DashboardContent.ts"],
      EventContactSheets: () => ["src/routes/DashboardContent.ts"],
      EventExports: () => ["src/routes/DashboardContent.ts"],
    }),
    Match.orElse(() => []),
  );
};

const uniqueAssets = (
  base: ReadonlyArray<string>,
  byKey: Readonly<Record<string, ReadonlyArray<string>>> | undefined,
  keys: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  const seen = new Set(base);
  const out = [...base];

  if (byKey) {
    for (const key of keys) {
      for (const href of byKey[key] ?? []) {
        if (!seen.has(href)) {
          seen.add(href);
          out.push(href);
        }
      }
    }
  }

  return out;
};

const escapeAttr = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const renderDocument = <M>(
  env: WebsiteEnv,
  assets: WebsiteAssets,
  route: AppRoute | undefined,
  rendered: HtmlServer.Rendered<M>,
) => {
  const entryKeys = routeEntryKeys(route);
  const allStyles = uniqueAssets(assets.styles, assets.routeStyles, entryKeys);
  const preloadChunks = uniqueAssets([], assets.routeChunks, entryKeys);
  const styleLinks = allStyles.map((href) => `<link rel="stylesheet" href="${escapeAttr(href)}">`).join("");

  const modulePreloads = preloadChunks.map((href) => `<link rel="modulepreload" href="${escapeAttr(href)}">`).join("");

  const scripts = assets.scripts.map((src) => `<script type="module" src="${escapeAttr(src)}"></script>`).join("");

  const surface = route !== undefined && isMutedSurfaceRoute(route) ? "muted" : "default";
  const themeColors = SURFACE_THEME_COLORS[surface];

  const colorSchemeScript = `<script>(function(){try{var s=localStorage.getItem("blikka-color-scheme");if(s==="light"||s==="dark"){document.documentElement.dataset.colorScheme=s;var c=s==="light"?"${themeColors.light}":"${themeColors.dark}";document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.content=c;});}}catch(e){}})()</script>`;

  return `<!doctype html>
<html ${rendered.htmlAttributes}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="color-scheme" content="light dark">
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="${themeColors.light}">
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="${themeColors.dark}">
    <meta name="api-url" content="${escapeAttr(env.API_URL)}">
    <meta name="sentry-dsn" content="${escapeAttr(env.SENTRY_DSN)}">
    <meta name="sentry-environment" content="${escapeAttr(env.SENTRY_ENVIRONMENT)}">
    ${rendered.head}
    ${styleLinks}
    ${modulePreloads}
    ${colorSchemeScript}
  </head>
  <body ${rendered.bodyAttributes}>
    <div id="app">${rendered.html}</div>
    <script type="application/json" id="blikka-state">${HtmlServer.serializeState(rendered.state)}</script>
    ${scripts}
  </body>
</html>`;
};

type SessionProbe = "signed_in" | "signed_out" | "error";

const probeSession = Effect.fn("ssr.probeSession")(function* () {
  const api = yield* ApiClient;

  if (!api.mayBeSignedIn()) {
    return "signed_out" satisfies SessionProbe;
  }

  return yield* Effect.tryPromise({
    try: async (): Promise<SessionProbe> => {
      const { response } = await api.client().GET("/users/me");

      if (response.ok) {
        return "signed_in";
      }

      if (response.status === 401) {
        return "signed_out";
      }

      return "error";
    },
    catch: () => "error" satisfies SessionProbe,
  }).pipe(Effect.orElseSucceed(() => "error" satisfies SessionProbe));
});

const probeDashboardLanding = Effect.fn("ssr.probeDashboardLanding")(function* () {
  const api = yield* ApiClient;

  return yield* Effect.tryPromise({
    try: async (): Promise<string | null> => {
      const { data, response } = await api.client().GET("/organizations");

      if (!response.ok || !data) {
        return null;
      }

      const firstOrg = data.items[0];

      return firstOrg ? AppRoute.OrgEvents.href({ params: { orgSlug: firstOrg.slug } }) : AppRoute.Onboarding.href();
    },
    catch: () => null,
  }).pipe(Effect.orElseSucceed(() => null));
});

type CompetitionProbe =
  | { readonly kind: "ok"; readonly id: string }
  | { readonly kind: "not_found" }
  | { readonly kind: "error" };

const probeCompetition = Effect.fn("ssr.probeCompetition")(function* (slug: string) {
  const api = yield* ApiClient;

  return yield* Effect.tryPromise({
    try: async (): Promise<CompetitionProbe> => {
      const { data, response } = await api.client().GET("/portal/live/competitions", { params: { query: { slug } } });

      if (response.status === 404) {
        return { kind: "not_found" };
      }

      if (response.ok && data) {
        return { kind: "ok", id: data.id };
      }

      return { kind: "error" };
    },
    catch: (): CompetitionProbe => ({ kind: "error" }),
  }).pipe(Effect.orElseSucceed((): CompetitionProbe => ({ kind: "error" })));
});

type ParticipantProbe = "registered" | "unregistered" | "error";

const probeParticipant = Effect.fn("ssr.probeParticipant")(function* (competitionId: string, signedIn: boolean) {
  const api = yield* ApiClient;

  if (!signedIn && !api.mayHaveGuestCookie(competitionId)) {
    return "unregistered" satisfies ParticipantProbe;
  }

  return yield* Effect.tryPromise({
    try: async (): Promise<ParticipantProbe> => {
      const { data, response } = await api
        .client()
        .GET("/portal/live/participants", { params: { query: { competition_id: competitionId } } });

      if (response.ok && data) {
        return data.items.length > 0 ? "registered" : "unregistered";
      }

      return "error";
    },
    catch: () => "error" satisfies ParticipantProbe,
  }).pipe(Effect.orElseSucceed(() => "error" satisfies ParticipantProbe));
});

type ServerDecision =
  | { readonly kind: "redirect"; readonly location: string }
  | { readonly kind: "render"; readonly status: 200 | 404 };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isUuid = (value: string): boolean => UUID_PATTERN.test(value);

const dashboardSlugsOf = (route: AppRoute): { readonly orgSlug: string; readonly eventSlug?: string } | null =>
  Match.value(route).pipe(
    Match.tags({
      OrgEvents: ({ params }) => ({ orgSlug: params.orgSlug }),
      OrgMembers: ({ params }) => ({ orgSlug: params.orgSlug }),
      OrgLibrary: ({ params }) => ({ orgSlug: params.orgSlug }),
      OrgSettings: ({ params }) => ({ orgSlug: params.orgSlug }),
      EventNew: ({ params }) => ({ orgSlug: params.orgSlug }),
      EventSetup: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventOverview: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventTopics: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventClasses: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventRules: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventConfiguration: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventParticipants: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventParticipant: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventJudging: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventJudgingJuror: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventJudgingRound: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventSponsors: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventContactSheets: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
      EventExports: ({ params }) => ({ orgSlug: params.orgSlug, eventSlug: params.eventSlug }),
    }),
    Match.orElse(() => null),
  );

const rewriteDashboardSlugs = (route: AppRoute, orgSlug: string, eventSlug?: string): string | null =>
  Match.value(route).pipe(
    Match.tags({
      OrgEvents: () => AppRoute.OrgEvents.href({ params: { orgSlug } }),
      OrgMembers: () => AppRoute.OrgMembers.href({ params: { orgSlug } }),
      OrgLibrary: () => AppRoute.OrgLibrary.href({ params: { orgSlug } }),
      OrgSettings: () => AppRoute.OrgSettings.href({ params: { orgSlug } }),
      EventNew: () => AppRoute.EventNew.href({ params: { orgSlug } }),
      EventSetup: ({ params, search }) =>
        eventSlug ? AppRoute.EventSetup.href({ params: { orgSlug, eventSlug, step: params.step }, search }) : null,
      EventOverview: () => (eventSlug ? AppRoute.EventOverview.href({ params: { orgSlug, eventSlug } }) : null),
      EventTopics: () => (eventSlug ? AppRoute.EventTopics.href({ params: { orgSlug, eventSlug } }) : null),
      EventClasses: () => (eventSlug ? AppRoute.EventClasses.href({ params: { orgSlug, eventSlug } }) : null),
      EventRules: () => (eventSlug ? AppRoute.EventRules.href({ params: { orgSlug, eventSlug } }) : null),
      EventConfiguration: () =>
        eventSlug ? AppRoute.EventConfiguration.href({ params: { orgSlug, eventSlug } }) : null,
      EventParticipants: ({ search }) =>
        eventSlug ? AppRoute.EventParticipants.href({ params: { orgSlug, eventSlug }, search }) : null,
      EventParticipant: ({ params }) =>
        eventSlug
          ? AppRoute.EventParticipant.href({ params: { orgSlug, eventSlug, participantId: params.participantId } })
          : null,
      EventJudging: () => (eventSlug ? AppRoute.EventJudging.href({ params: { orgSlug, eventSlug } }) : null),
      EventJudgingJuror: ({ params }) =>
        eventSlug ? AppRoute.EventJudgingJuror.href({ params: { orgSlug, eventSlug, jurorId: params.jurorId } }) : null,
      EventJudgingRound: ({ params }) =>
        eventSlug ? AppRoute.EventJudgingRound.href({ params: { orgSlug, eventSlug, roundId: params.roundId } }) : null,
      EventSponsors: () => (eventSlug ? AppRoute.EventSponsors.href({ params: { orgSlug, eventSlug } }) : null),
      EventContactSheets: () =>
        eventSlug ? AppRoute.EventContactSheets.href({ params: { orgSlug, eventSlug } }) : null,
      EventExports: () => (eventSlug ? AppRoute.EventExports.href({ params: { orgSlug, eventSlug } }) : null),
    }),
    Match.orElse(() => null),
  );

const probeLegacyDashboardRedirect = Effect.fn("ssr.probeLegacyDashboardRedirect")(function* (route: AppRoute) {
  const slugs = dashboardSlugsOf(route);

  if (!slugs || (!isUuid(slugs.orgSlug) && (slugs.eventSlug === undefined || !isUuid(slugs.eventSlug)))) {
    return null;
  }

  const api = yield* ApiClient;

  return yield* Effect.tryPromise({
    try: async (): Promise<string | null> => {
      const orgResponse = isUuid(slugs.orgSlug)
        ? await api.client().GET("/organizations/{id}", { params: { path: { id: slugs.orgSlug } } })
        : await api.client().GET("/organizations/by-slug/{slug}", { params: { path: { slug: slugs.orgSlug } } });

      if (!orgResponse.response.ok || !orgResponse.data) {
        return null;
      }

      const org = orgResponse.data;

      if (slugs.eventSlug === undefined) {
        return org.slug !== slugs.orgSlug ? rewriteDashboardSlugs(route, org.slug) : null;
      }

      const compResponse = isUuid(slugs.eventSlug)
        ? await api.client().GET("/competitions/{id}", { params: { path: { id: slugs.eventSlug } } })
        : await api.client().GET("/competitions/by-slug/{slug}", { params: { path: { slug: slugs.eventSlug } } });

      if (!compResponse.response.ok || !compResponse.data || compResponse.data.organization_id !== org.id) {
        return null;
      }

      const comp = compResponse.data;

      return org.slug !== slugs.orgSlug || comp.slug !== slugs.eventSlug
        ? rewriteDashboardSlugs(route, org.slug, comp.slug)
        : null;
    },
    catch: () => null,
  }).pipe(Effect.orElseSucceed(() => null));
});

const decideRoute = Effect.fn("ssr.decideRoute")(function* (
  route: AppRoute,
): Effect.fn.Return<ServerDecision, never, ApiClient> {
  return yield* Match.value(route).pipe(
    Match.tags({
      NotFound: () => Effect.succeed<ServerDecision>({ kind: "render", status: 404 }),
      Index: () => Effect.succeed<ServerDecision>({ kind: "render", status: 200 }),
      Terms: () => Effect.succeed<ServerDecision>({ kind: "render", status: 200 }),
      Privacy: () => Effect.succeed<ServerDecision>({ kind: "render", status: 200 }),
      Judge: () => Effect.succeed<ServerDecision>({ kind: "render", status: 200 }),
      PortalIndex: () => Effect.succeed<ServerDecision>({ kind: "render", status: 200 }),
      Login: () =>
        Effect.gen(function* () {
          const session = yield* probeSession();

          if (session === "signed_in") {
            const landing = (yield* probeDashboardLanding()) ?? AppRoute.DashboardIndex.href();

            return { kind: "redirect", location: landing } satisfies ServerDecision;
          }

          return { kind: "render", status: 200 } satisfies ServerDecision;
        }),
      DashboardIndex: () =>
        Effect.gen(function* () {
          const session = yield* probeSession();

          if (session === "signed_out") {
            return { kind: "redirect", location: AppRoute.Login.href() } satisfies ServerDecision;
          }

          if (session === "signed_in") {
            const landing = yield* probeDashboardLanding();

            if (landing) {
              return { kind: "redirect", location: landing } satisfies ServerDecision;
            }
          }

          return { kind: "render", status: 200 } satisfies ServerDecision;
        }),
      EventWelcome: ({ params }) =>
        Effect.gen(function* () {
          const [session, competition] = yield* Effect.all([probeSession(), probeCompetition(params.slug)], {
            concurrency: "unbounded",
          });

          if (competition.kind === "not_found") {
            return { kind: "render", status: 404 } satisfies ServerDecision;
          }

          if (competition.kind === "ok" && session !== "error") {
            const status = yield* probeParticipant(competition.id, session === "signed_in");

            if (status === "registered") {
              return {
                kind: "redirect",
                location: AppRoute.EventLive.href({ params: { slug: params.slug } }),
              } satisfies ServerDecision;
            }
          }

          return { kind: "render", status: 200 } satisfies ServerDecision;
        }),
      EventLive: ({ params }) =>
        Effect.gen(function* () {
          const [session, competition] = yield* Effect.all([probeSession(), probeCompetition(params.slug)], {
            concurrency: "unbounded",
          });

          if (competition.kind === "not_found") {
            return { kind: "render", status: 404 } satisfies ServerDecision;
          }

          if (competition.kind === "ok" && session !== "error") {
            const status = yield* probeParticipant(competition.id, session === "signed_in");

            if (status === "unregistered") {
              return {
                kind: "redirect",
                location: AppRoute.EventWelcome.href({ params: { slug: params.slug }, search: {} }),
              } satisfies ServerDecision;
            }
          }

          return { kind: "render", status: 200 } satisfies ServerDecision;
        }),
      EventJoin: ({ params }) =>
        probeCompetition(params.slug).pipe(
          Effect.map((competition): ServerDecision => ({
            kind: "render",
            status: competition.kind === "not_found" ? 404 : 200,
          })),
        ),
      EventTerms: ({ params }) =>
        probeCompetition(params.slug).pipe(
          Effect.map((competition): ServerDecision => ({
            kind: "render",
            status: competition.kind === "not_found" ? 404 : 200,
          })),
        ),
      EventVote: ({ params }) =>
        probeCompetition(params.slug).pipe(
          Effect.map((competition): ServerDecision => ({
            kind: "render",
            status: competition.kind === "not_found" ? 404 : 200,
          })),
        ),
      PortalEvent: ({ params }) =>
        probeCompetition(params.slug).pipe(
          Effect.map((competition): ServerDecision => ({
            kind: "render",
            status: competition.kind === "not_found" ? 404 : 200,
          })),
        ),
    }),
    Match.orElse(() =>
      Effect.gen(function* () {
        if (needsAuth(route)) {
          const session = yield* probeSession();

          if (session === "signed_out") {
            return { kind: "redirect", location: AppRoute.Login.href() } satisfies ServerDecision;
          }

          if (session === "signed_in") {
            const legacyRedirect = yield* probeLegacyDashboardRedirect(route);

            if (legacyRedirect) {
              return { kind: "redirect", location: legacyRedirect } satisfies ServerDecision;
            }
          }
        }

        return { kind: "render", status: 200 } satisfies ServerDecision;
      }),
    ),
  );
});

const cacheControlFor = (
  route: AppRoute | undefined,
  cookie: string | null,
  status: number,
  hasSetCookies: boolean,
) => {
  if (
    route !== undefined &&
    Match.value(route).pipe(
      Match.tags({
        Index: () => true,
        Terms: () => true,
        Privacy: () => true,
      }),
      Match.orElse(() => false),
    ) &&
    cookie === null &&
    status === 200 &&
    !hasSetCookies
  ) {
    return "public, max-age=0, s-maxage=60, stale-while-revalidate=300";
  }

  return "private, no-store";
};

export const handleServerRequest = async (
  request: Request,
  env: WebsiteEnv,
  assets: WebsiteAssets,
  reportError: (error: Error | string) => void = captureServerError,
): Promise<Response> => {
  const url = new URL(request.url);
  const pathWithSearch = `${url.pathname}${url.search}${url.hash}`;
  const cookie = request.headers.get("cookie");
  const setCookies: Array<string> = [];
  const parsedRoute = Option.getOrUndefined(AppRoute.parse(pathWithSearch));

  const apiLayer = ApiClient.layerServer({
    baseUrl: env.API_URL,
    cookie,
    fetcher: env.API,
    onSetCookie: (cookies) => {
      setCookies.push(...cookies);
    },
  });

  const appendCookies = (headers: Headers) => {
    for (const value of setCookies) {
      headers.append("set-cookie", value);
    }
  };

  try {
    const decision =
      parsedRoute !== undefined
        ? await Effect.runPromise(decideRoute(parsedRoute).pipe(Effect.provide(apiLayer)))
        : ({ kind: "render", status: 404 } satisfies ServerDecision);

    if (decision.kind === "redirect") {
      const headers = new Headers({
        location: decision.location,
        "cache-control": "private, no-store",
        vary: "Cookie, Accept-Language",
      });

      appendCookies(headers);

      return new Response(null, { status: 302, headers });
    }

    const budget = parsedRoute !== undefined && needsAuth(parsedRoute) ? "750 millis" : "2 seconds";

    const program = HtmlServer.renderToHtml(Shell, Router.props(AppRoute), { budget }).pipe(
      Effect.provide(Layer.mergeAll(Router.static({ routes: AppRoute, url: pathWithSearch }), apiLayer)),
    );

    const rendered = await Effect.runPromise(program);

    for (const failure of rendered.failures) {
      reportError(new Error(`SSR failure at ${failure.path} (${failure.in}): ${Cause.pretty(failure.cause)}`));
    }

    const isNotFoundModel =
      rendered.model !== undefined &&
      Match.value(rendered.model.route).pipe(
        Match.tag("NotFound", () => true),
        Match.orElse(() => false),
      );

    const status = decision.status === 404 || isNotFoundModel ? 404 : 200;

    const headers = new Headers({
      "content-type": "text/html; charset=utf-8",
      "cache-control": cacheControlFor(parsedRoute, cookie, status, setCookies.length > 0),
      vary: "Cookie, Accept-Language",
    });

    appendCookies(headers);

    return new Response(renderDocument(env, assets, parsedRoute, rendered), { status, headers });
  } catch (cause) {
    reportError(cause instanceof Error ? cause : new Error(String(cause)));

    return new Response("Internal Server Error", {
      status: 500,
      headers: { "cache-control": "private, no-store" },
    });
  }
};
