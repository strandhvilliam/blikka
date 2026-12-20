import { describe, expect, it } from "bun:test";
import type { LiveCompetition, LiveParticipant } from "@/api/live.ts";
import type { WebsiteEnv } from "@/lib/env.ts";
import { handleServerRequest, type WebsiteAssets } from "./serverHandler.ts";

const testAssets: WebsiteAssets = {
  isDev: false,
  scripts: ["/assets/client.js"],
  styles: ["/assets/styles.css"],
  routeChunks: {
    "src/features/landing/LandingPage.ts": ["/assets/LandingPage.js"],
    "src/features/live/EventPage.ts": ["/assets/EventPage.js", "/assets/live-shared.js"],
  },
  routeStyles: {
    "src/features/landing/LandingPage.ts": ["/assets/landing.css"],
  },
};

const competition: LiveCompetition = {
  id: "comp-1",
  slug: "marathon-test",
  name: "Marathon test",
  description: "",
  organization: {
    name: "Södermalms Fotoklubb",
    avatar_url: "https://api.example.test/media/avatar/organizations/org-1/asset-1",
    social_avatar_url: "https://api.example.test/media/avatar-png/organizations/org-1/asset-1",
  },
  topic_count: 3,
  time_zone: "Europe/Stockholm",
  opens_at: "2026-11-05T11:00:00.000Z",
  closes_at: "2027-12-24T12:15:00.000Z",
  reference_mode: "assigned",
  reference_prefix: null,
  reference_digits: null,
  validation_rules: [],
  classes: [],
  divisions: [],
  sponsors: [],
  terms: null,
};

const participant: LiveParticipant = {
  id: "part-1",
  competition_id: "comp-1",
  reference: 1,
  first_name: "Ada",
  last_name: "Lovelace",
  email: "ada@example.com",
  class_id: null,
  division_id: null,
  created_at: "2026-11-05T11:05:00.000Z",
  updated_at: "2026-11-05T11:05:00.000Z",
  signed_in: false,
  added_in_advance: false,
};

const jsonResponse = <T>(body: T, init?: ResponseInit) => {
  const headers = new Headers(init?.headers);

  if (!headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  return new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers,
  });
};

const makeEnv = (handler: (request: Request) => Response | Promise<Response>): WebsiteEnv => ({
  API: { fetch: async (request) => handler(request) },
  API_URL: "https://api.example.test",
  SENTRY_DSN: "",
  SENTRY_ENVIRONMENT: "test",
});

describe("handleServerRequest", () => {
  it("sets public edge caching and emits route preload and stylesheet links for /", async () => {
    const env = makeEnv(() => new Response("unexpected", { status: 500 }));
    const response = await handleServerRequest(new Request("https://blikka.test/"), env, testAssets);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('<meta name="theme-color" media="(prefers-color-scheme: light)" content="#fafafa">');
    expect(html).toContain('<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0f0f0e">');
    expect(html).toContain("Blikka");
    expect(html).toContain('<link rel="stylesheet" href="/assets/landing.css">');
    expect(html).toContain('<link rel="modulepreload" href="/assets/LandingPage.js">');
    expect(html).not.toContain("/assets/EventPage.js");
  });

  it("emits muted theme-color meta tags on muted surface routes", async () => {
    const env = makeEnv(() => new Response("unexpected", { status: 500 }));
    const response = await handleServerRequest(new Request("https://blikka.test/portal"), env, testAssets);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('data-surface="muted"');
    expect(html).toContain('<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f0f0f0">');
    expect(html).toContain('<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#2a2926">');
  });

  it("redirects signed-out /dashboard requests to /login with 302", async () => {
    let apiCalls = 0;

    const env = makeEnv(() => {
      apiCalls += 1;

      return new Response("unexpected", { status: 500 });
    });

    const response = await handleServerRequest(new Request("https://blikka.test/dashboard"), env, testAssets);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(apiCalls).toBe(0);
  });

  it("redirects signed-in /login directly to the first organization", async () => {
    const env = makeEnv((request) => {
      const url = new URL(request.url);

      if (url.pathname === "/users/me") {
        return jsonResponse({ id: "u-1", email: "ada@example.com", name: "Ada" });
      }

      if (url.pathname === "/organizations") {
        return jsonResponse({
          items: [{ id: "org-1", slug: "club", name: "Club", role: "owner" }],
          pagination: { total_count: 1 },
        });
      }

      return new Response("not found", { status: 404 });
    });

    const response = await handleServerRequest(
      new Request("https://blikka.test/login", { headers: { cookie: "better-auth.session_token=abc" } }),
      env,
      testAssets,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/dashboard/club");
  });

  it("redirects legacy UUID dashboard URLs to canonical slug URLs with 302", async () => {
    const orgId = "5eed0000-0000-7000-8000-000000000001";
    const compId = "5eed0000-0000-7000-8000-000000000002";

    const env = makeEnv((request) => {
      const url = new URL(request.url);

      if (url.pathname === "/users/me") {
        return jsonResponse({ id: "u-1", email: "ada@example.com", name: "Ada" });
      }

      if (url.pathname === `/organizations/${orgId}`) {
        return jsonResponse({ id: orgId, slug: "sodermalms-fotoklubb", name: "Södermalms Fotoklubb", role: "owner" });
      }

      if (url.pathname === `/competitions/${compId}`) {
        return jsonResponse({ id: compId, organization_id: orgId, slug: "marathon-2026", name: "Marathon 2026" });
      }

      return new Response("not found", { status: 404 });
    });

    const response = await handleServerRequest(
      new Request(`https://blikka.test/dashboard/${orgId}/events/${compId}/participants?status=finished`, {
        headers: { cookie: "better-auth.session_token=abc" },
      }),
      env,
      testAssets,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "/dashboard/sodermalms-fotoklubb/events/marathon-2026/participants?status=finished",
    );
  });

  it("redirects already-registered participants on /e/:slug to /e/:slug/live with 302", async () => {
    const env = makeEnv((request) => {
      const url = new URL(request.url);

      if (url.pathname === "/users/me") {
        return new Response(null, { status: 401 });
      }

      if (url.pathname === "/portal/live/competitions") {
        return jsonResponse(competition);
      }

      if (url.pathname === "/portal/live/participants") {
        return jsonResponse({ items: [participant], pagination: { total_count: 1 } });
      }

      return new Response("not found", { status: 404 });
    });

    const response = await handleServerRequest(
      new Request("https://blikka.test/e/marathon-test", {
        headers: { cookie: "blikka_guest_comp-1=token" },
      }),
      env,
      testAssets,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/e/marathon-test/live");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("deduplicates competition GET requests across preflight and SSR render", async () => {
    let competitionCalls = 0;

    const env = makeEnv((request) => {
      const url = new URL(request.url);

      if (url.pathname === "/portal/live/competitions") {
        competitionCalls += 1;

        return jsonResponse(competition);
      }

      return new Response("not found", { status: 404 });
    });

    const response = await handleServerRequest(new Request("https://blikka.test/e/marathon-test"), env, testAssets);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain("Marathon test");
    expect(html).toContain("Continue as guest");
    expect(html).toContain("https://api.example.test/media/avatar/organizations/org-1/asset-1");
    expect(html).toContain(
      '<meta property="og:image" content="https://api.example.test/media/avatar-png/organizations/org-1/asset-1" data-eui>',
    );
    expect(html).toContain('<meta name="twitter:card" content="summary" data-eui>');
    expect(html).toContain('<link rel="modulepreload" href="/assets/EventPage.js">');
    expect(html).toContain('<link rel="modulepreload" href="/assets/live-shared.js">');
    expect(html).not.toContain("/assets/landing.css");
    expect(competitionCalls).toBe(1);
  });

  it("redirects unregistered /e/:slug/live to /e/:slug and forwards Set-Cookie", async () => {
    const env = makeEnv((request) => {
      const url = new URL(request.url);

      if (url.pathname === "/users/me") {
        return new Response(null, { status: 401 });
      }

      if (url.pathname === "/portal/live/competitions") {
        return jsonResponse(competition);
      }

      if (url.pathname === "/portal/live/participants") {
        return jsonResponse(
          { items: [], pagination: { total_count: 0 } },
          { headers: { "set-cookie": "blikka_guest_comp-1=; Max-Age=0; Path=/" } },
        );
      }

      return new Response("not found", { status: 404 });
    });

    const response = await handleServerRequest(
      new Request("https://blikka.test/e/marathon-test/live", {
        headers: { cookie: "blikka_guest_comp-1=stale" },
      }),
      env,
      testAssets,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/e/marathon-test");
    expect(response.headers.getSetCookie()).toContain("blikka_guest_comp-1=; Max-Age=0; Path=/");
  });

  it("returns HTTP 404 when a competition slug does not exist", async () => {
    const env = makeEnv(() => new Response('{"_tag":"NotFound"}', { status: 404 }));
    const response = await handleServerRequest(new Request("https://blikka.test/e/no-such-event"), env, testAssets);

    expect(response.status).toBe(404);
    expect(await response.text()).toContain("Page not found");
  });
});
