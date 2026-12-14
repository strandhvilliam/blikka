import * as Sentry from "@sentry/cloudflare";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as Router from "effect/ui/Router";
import { assets } from "virtual:blikka-assets";
import { ApiClient } from "@/api/ApiClient.ts";
import type { WebsiteEnv } from "@/lib/env.ts";
import { captureServerError } from "@/lib/sentry.ts";
import { paraglideMiddleware } from "@/paraglide/server.js";
import { AppRoute } from "@/routes/routes.ts";
import { Shell } from "@/routes/Shell.ts";

const escapeAttr = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const renderDocument = (env: WebsiteEnv, rendered: HtmlServer.Rendered<unknown>) => {
  const styleLinks = assets.styles.map((href) => `<link rel="stylesheet" href="${escapeAttr(href)}">`).join("");

  const scripts = assets.scripts.map((src) => `<script type="module" src="${escapeAttr(src)}"></script>`).join("");

  const colorSchemeScript = `<script>(function(){try{var s=localStorage.getItem("blikka-color-scheme");if(s==="light"||s==="dark")document.documentElement.dataset.colorScheme=s;}catch(e){}})()</script>`;

  return `<!doctype html>
<html ${rendered.htmlAttributes}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="api-url" content="${escapeAttr(env.API_URL)}">
    <meta name="sentry-dsn" content="${escapeAttr(env.SENTRY_DSN)}">
    <meta name="sentry-environment" content="${escapeAttr(env.SENTRY_ENVIRONMENT)}">
    ${rendered.head}
    ${styleLinks}
    ${colorSchemeScript}
  </head>
  <body ${rendered.bodyAttributes}>
    <div id="app">${rendered.html}</div>
    <script type="application/json" id="blikka-state">${HtmlServer.serializeState(rendered.state)}</script>
    ${scripts}
  </body>
</html>`;
};

const renderRequest = async (request: Request, env: WebsiteEnv): Promise<Response> => {
  const url = new URL(request.url);
  const pathWithSearch = `${url.pathname}${url.search}${url.hash}`;

  const program = HtmlServer.renderToHtml(Shell, Router.props(AppRoute), {
    budget: "2 seconds",
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Router.static({ routes: AppRoute, url: pathWithSearch }),
        ApiClient.layerServer({ baseUrl: env.API_URL, cookie: request.headers.get("cookie") }),
        AtomRegistry.layer,
      ),
    ),
  );

  try {
    const rendered = await Effect.runPromise(program);
    const status = rendered.model?.route._tag === "NotFound" ? 404 : 200;

    return new Response(renderDocument(env, rendered), {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        vary: "Cookie, Accept-Language",
      },
    });
  } catch (cause) {
    captureServerError(cause instanceof Error ? cause : new Error(String(cause)));

    return new Response("Internal Server Error", { status: 500 });
  }
};

export default Sentry.withSentry<WebsiteEnv>((env) => ({ dsn: env.SENTRY_DSN, environment: env.SENTRY_ENVIRONMENT }), {
  fetch: (request, env) => paraglideMiddleware(request, () => renderRequest(request, env)),
} satisfies ExportedHandler<WebsiteEnv>);
