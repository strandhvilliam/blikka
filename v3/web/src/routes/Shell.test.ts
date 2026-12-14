import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as Router from "effect/ui/Router";
import { ApiClient } from "@/api/ApiClient.ts";
import { AppRoute } from "./routes.ts";
import { Shell } from "./Shell.ts";

const renderUrl = (url: string) =>
  HtmlServer.renderToHtml(Shell, Router.props(AppRoute), { budget: "500 millis" }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Router.static({ routes: AppRoute, url }),
        ApiClient.layerServer({ baseUrl: "http://127.0.0.1:9", cookie: null }),
        AtomRegistry.layer,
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
  });

  it("renders the not-found view for unknown paths", async () => {
    const rendered = await renderUrl("/does-not-exist-anywhere");

    expect(rendered.model?.route._tag).toBe("NotFound");
    expect(rendered.html).toContain("Page not found");
  });
});
