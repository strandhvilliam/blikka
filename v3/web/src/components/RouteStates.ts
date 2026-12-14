import type * as Html from "effect/ui/html/Html";
import { UiButton } from "./ui/kit.ts";

const frame = "flex min-h-[50svh] flex-col items-center justify-center gap-2 p-6 text-center";

export const RoutePending = <M>(h: Html.H<M>) =>
  h.div.attr("role", "status").class(`${frame} text-sm text-muted-foreground`).children("Loading…");

export const RouteNotFound = <M>(h: Html.H<M>) =>
  h.div
    .class(frame)
    .children(
      h.h1.class("text-xl font-semibold").children("Page not found"),
      h.p.class("max-w-sm text-sm text-muted-foreground").children("It may have been moved or deleted."),
      h.a.attr("href", "/").class("mt-2 text-sm font-medium").children("Go to the start"),
    );

export const RouteError = <M>(h: Html.H<M>, onRetry?: M) =>
  h.div
    .class(frame)
    .children(
      h.h1.class("text-xl font-semibold").children("Something went wrong"),
      h.p.class("max-w-sm text-sm text-muted-foreground").children("The page couldn't be loaded."),
      onRetry !== undefined ? UiButton(h, { class: "mt-2", onClick: onRetry, children: "Try again" }) : null,
    );
