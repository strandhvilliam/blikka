import * as Sentry from "@sentry/browser";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as BrowserRouter from "effect/ui/html/BrowserRouter";
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate";
import * as Router from "effect/ui/Router";
import { ApiClient } from "@/api/ApiClient.ts";
import { applyColorScheme, colorSchemeAtom, readColorScheme } from "@/lib/colorScheme.ts";
import { meta } from "@/lib/meta.ts";
import { isDesktopAtom, nowAtom } from "@/lib/now.ts";
import { AppRoute } from "@/routes/routes.ts";
import { Shell } from "@/routes/Shell.ts";
import "./styles.css";

const dsn = meta("sentry-dsn");

if (dsn) {
  Sentry.init({ dsn, environment: meta("sentry-environment") });
}

const initialScheme = readColorScheme();

applyColorScheme(initialScheme);

const root = document.getElementById("app");
const stateNode = document.getElementById("blikka-state");

if (root && stateNode?.textContent) {
  const state = JSON.parse(stateNode.textContent);
  const registry = AtomRegistry.make();

  registry.set(colorSchemeAtom, initialScheme);
  registry.set(nowAtom, Date.now());

  const media = window.matchMedia("(min-width: 1024px)");

  registry.set(isDesktopAtom, media.matches);
  media.addEventListener("change", (event) => {
    registry.set(isDesktopAtom, event.matches);
  });

  window.setInterval(() => {
    registry.set(nowAtom, Date.now());
  }, 1000);

  const main = HtmlHydrate.hydrate(Shell, Router.props(AppRoute), root, state).pipe(
    Layer.provide([
      BrowserRouter.layer({ routes: AppRoute }),
      ApiClient.layerBrowser(),
      Layer.succeed(AtomRegistry.AtomRegistry, registry),
    ]),
  );

  Layer.launch(main).pipe(Effect.runFork);
}
