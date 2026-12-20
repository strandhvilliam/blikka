import { afterEach, describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as Ssr from "effect/ui/html/testing/Ssr";
import * as Router from "effect/ui/Router";
import * as TestHost from "effect/ui/testing/TestHost";
import { Window } from "happy-dom";
import { ApiClient } from "@/api/ApiClient.ts";
import { AppRoute } from "./routes.ts";
import { Shell } from "./Shell.ts";

const installDom = (url = "http://localhost/") => {
  const win = new Window({ url });

  const previous = {
    document: globalThis.document,
    DOMParser: globalThis.DOMParser,
    window: globalThis.window,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    MutationObserver: globalThis.MutationObserver,
    Event: globalThis.Event,
    CustomEvent: globalThis.CustomEvent,
  };

  Object.assign(globalThis, {
    document: win.document,
    DOMParser: win.DOMParser,
    window: win,
    HTMLElement: win.HTMLElement,
    Node: win.Node,
    MutationObserver: win.MutationObserver,
    Event: win.Event,
    CustomEvent: win.CustomEvent,
  });

  return () => {
    Object.assign(globalThis, previous);
    win.close();
  };
};

let cleanupDom: (() => void) | undefined;

afterEach(() => {
  cleanupDom?.();
  cleanupDom = undefined;
});

const renderUrl = (url: string) =>
  HtmlServer.renderToHtml(Shell, Router.props(AppRoute), { budget: "500 millis" }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Router.static({ routes: AppRoute, url }),
        ApiClient.layerServer({ baseUrl: "http://127.0.0.1:9", cookie: null }),
      ),
    ),
    Effect.runPromise,
  );

describe("Shell SSR", () => {
  it("renders the landing page at /", async () => {
    const rendered = await renderUrl("/");

    expect(rendered.model?.route._tag).toBe("Index");
    expect(rendered.html).toContain("Blikka");
    expect(rendered.head).toContain("Blikka · Software for photo competitions");
  });

  it("renders the login page at /login", async () => {
    const rendered = await renderUrl("/login");

    expect(rendered.model?.route._tag).toBe("Login");
    expect(rendered.html).toContain("Sign in");
    expect(rendered.html).toContain("/terms");
    expect(rendered.html).toContain("/privacy");
  });

  it("renders Blikka terms and privacy pages at /terms and /privacy", async () => {
    const terms = await renderUrl("/terms");

    expect(terms.model?.route._tag).toBe("Terms");
    expect(terms.html).toContain("Terms of Service");
    expect(terms.head).toContain("Terms of Service · Blikka");

    const privacy = await renderUrl("/privacy");

    expect(privacy.model?.route._tag).toBe("Privacy");
    expect(privacy.html).toContain("Privacy Policy");
    expect(privacy.head).toContain("Privacy Policy · Blikka");
  });

  it("renders the not-found view for unknown paths", async () => {
    const rendered = await renderUrl("/does-not-exist-anywhere");

    expect(rendered.model?.route._tag).toBe("NotFound");
    expect(rendered.html).toContain("Page not found");
  });

  it("redirects to /login after SSR hydration when opening /dashboard signed out", async () => {
    const rendered = await renderUrl("/dashboard");

    cleanupDom = installDom("http://localhost/dashboard");

    const container = document.createElement("div");

    container.innerHTML = rendered.html;
    document.body.appendChild(container);

    const route = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const root = yield* HtmlHydrate.hydrateEffect(Shell, Router.props(AppRoute), container, rendered.state);

          yield* root.adopted;
          yield* Effect.sleep("20 millis");

          return yield* Router.currentRoute(AppRoute);
        }),
      ).pipe(
        Effect.provide(
          Layer.mergeAll(
            Router.memory({ routes: AppRoute, url: "/dashboard" }),
            ApiClient.layerServer({ baseUrl: "http://127.0.0.1:9", cookie: null }),
          ),
        ),
      ),
    );

    expect(AppRoute.printPath(route)).toBe("/login");
  });

  it("hydrates /login cleanly without rebuilding server nodes", async () => {
    cleanupDom = installDom("http://localhost/login");

    const adopted = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const result = yield* Ssr.ssr(Shell, Router.props(AppRoute));

          return result.adopted;
        }),
      ).pipe(
        Effect.provide(
          Layer.mergeAll(
            TestHost.layer(),
            TestClock.layer(),
            Router.memory({ routes: AppRoute, url: "/login" }),
            ApiClient.layerServer({ baseUrl: "http://127.0.0.1:9", cookie: null }),
          ),
        ),
      ),
    );

    expect(adopted).toContain("/BlikkaShell");
  });
});
