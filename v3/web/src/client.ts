import * as Sentry from "@sentry/browser";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as BrowserRouter from "effect/ui/html/BrowserRouter";
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate";
import * as Router from "effect/ui/Router";
import { ApiClient } from "@/api/ApiClient.ts";
import { applyColorScheme, readColorScheme } from "@/lib/colorScheme.ts";
import { meta } from "@/lib/meta.ts";
import { store, stored } from "@/lib/storage.ts";
import { AppRoute } from "@/routes/routes.ts";
import { Shell } from "@/routes/Shell.ts";
import "./styles.css";

const PRELOAD_RELOAD_KEY = "blikka:chunk-reload";

window.addEventListener("vite:preloadError", (event) => {
  const target = window.location.pathname + window.location.search;

  if (stored("session", PRELOAD_RELOAD_KEY) === target) {
    return;
  }

  event.preventDefault();
  store("session", PRELOAD_RELOAD_KEY, target);

  // oxlint-disable-next-line web-guardrails/no-window-reload -- recovers once from stale lazy-chunk hashes after a deploy
  window.location.reload();
});

const dsn = meta("sentry-dsn");

if (dsn) {
  Sentry.init({ dsn, environment: meta("sentry-environment") });
}

applyColorScheme(readColorScheme());

const root = document.getElementById("app");
const stateNode = document.getElementById("blikka-state");

if (root && stateNode?.textContent) {
  const state = JSON.parse(stateNode.textContent);

  const main = HtmlHydrate.hydrate(Shell, Router.props(AppRoute), root, state).pipe(
    Layer.provide([BrowserRouter.layer({ routes: AppRoute }), ApiClient.layerBrowser()]),
  );

  Layer.launch(main).pipe(Effect.runFork);
}
