import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as Router from "effect/ui/Router";
import { AppRoute } from "@/routes/routes.ts";
import { LoginPage } from "./LoginPage.ts";

describe("LoginPage", () => {
  it("renders the grain-card dashboard sign-in layout with portal and home links", async () => {
    const rendered = await HtmlServer.renderToHtml(LoginPage, {}).pipe(
      Effect.provide(Layer.mergeAll(Router.static({ routes: AppRoute, url: "/login" }))),
      Effect.runPromise,
    );

    expect(rendered.head).toContain("Sign in · Blikka");
    expect(rendered.html).toContain('data-slot="login-card"');
    expect(rendered.html).toContain("grain-card");
    expect(rendered.html).toContain("Sign in to Blikka");
    expect(rendered.html).not.toContain("Organizer sign in");
    expect(rendered.html).toContain("Email me a code");
    expect(rendered.html).toContain("Continue with Google");
    expect(rendered.html).toContain('href="/portal"');
    expect(rendered.html).toContain("Open portal");
    expect(rendered.html).toContain("Back to home");
    expect(rendered.html).toContain("text-balance");
    expect(rendered.html).toContain("Privacy Policy");
    expect(rendered.html).not.toContain("FRAME 01");
  });
});
