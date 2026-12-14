import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { LiveCompetitionQuery } from "@/api/live.ts";
import type { SessionUser } from "@/api/session.ts";
import { IconArrowRight, IconClock } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { NowShared } from "@/lib/now.ts";
import { windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { eventWindow } from "./EventPage.logic.ts";
import { Registration } from "./Registration.ts";

const viewfinder = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
] as const;

const DetectBrowserZone = Mount.make("EventDetectBrowserZone", {}, () =>
  Effect.sync(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
);

const EventPageMessage = UiSchema.TaggedEnum({
  ResolvedBrowserZone: { zone: Schema.String },
});

export const EventPage = Html.component({
  name: "EventPage",
  props: Schema.Struct({
    slug: Schema.String,
    number: Schema.optional(Schema.Number),
    session: trustedJson<SessionUser | null>(),
  }),
  model: Schema.Struct({
    browserZone: Schema.NullOr(Schema.String),
    initialNow: Schema.Number,
  }),
  message: EventPageMessage,
  reads: { now: NowShared },
  queries: {
    competition: {
      query: LiveCompetitionQuery,
      args: ({ props }) => ({ slug: props.slug }),
    },
  },
}).make({
  init: () => ({
    browserZone: null,
    initialNow: Date.now(),
  }),
  head: ({ queries }) => [
    Head.title(AsyncResult.isSuccess(queries.competition) ? `${queries.competition.value.name} · Blikka` : "Blikka"),
  ],
  update: {
    ResolvedBrowserZone: ($, { zone }) => $.evolve({ browserZone: zone }),
  },
  view: (h, model) =>
    AsyncResult.match(h.queries.competition, {
      onInitial: () => RoutePending(h),
      onFailure: ({ cause }) => {
        const failure = Option.getOrUndefined(Cause.findErrorOption(cause));

        return failure && failure.status === 404 ? RouteNotFound(h) : RouteError(h);
      },
      onSuccess: ({ value: competition }) => {
        const locale = getLocale();
        const { opens_at: opens, closes_at: closes, time_zone: zone } = competition;
        const elsewhere = model.browserZone !== null && model.browserZone !== zone;
        const now = new Date(model.initialNow);
        const liveNow = new Date(h.reads.now);
        const when = eventWindow(opens, closes, { zone, locale, now });
        const closed = windowState(competition, liveNow) === "closed";

        const closedWindow =
          when.day ??
          (when.opens && when.closes
            ? `${when.opens} – ${when.closes}`
            : when.opens
              ? m.live_from({ at: when.opens })
              : when.closes
                ? m.live_until({ at: when.closes })
                : null);

        const photos =
          when.day ??
          (when.opens && when.closes
            ? [
                h.span.class("whitespace-nowrap").children(when.opens),
                h.span.class("flex items-center gap-1.5 whitespace-nowrap").children(
                  IconArrowRight(h, {
                    "aria-label": "–",
                    size: 14,
                    class: "shrink-0 text-muted-foreground",
                  }),
                  when.closes,
                ),
              ]
            : when.opens
              ? m.live_from({ at: when.opens })
              : when.closes
                ? m.live_until({ at: when.closes })
                : null);

        const registrationProps =
          h.props.number !== undefined
            ? { competition, session: h.props.session, number: h.props.number }
            : { competition, session: h.props.session };

        return h.div
          .class("flex min-h-svh flex-col")
          .onMount(
            DetectBrowserZone().pipe(
              Mount.map((browserZone) => EventPageMessage.ResolvedBrowserZone({ zone: browserZone })),
            ),
          )
          .children(
            h.main
              .class("mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-2 pb-5 sm:gap-6 sm:px-5 sm:pb-8")
              .children(
                h.div
                  .class("flex items-center justify-between")
                  .children(Wordmark(h), LanguageSelect(h, { key: "event-language", props: {} })),
                h.div
                  .class(
                    "relative mt-auto flex flex-col items-center gap-4 px-4 py-6 text-center sm:gap-5 sm:px-6 sm:py-8",
                  )
                  .children(
                    ...viewfinder.map((corner) =>
                      h.span
                        .key(corner)
                        .attr("aria-hidden", "true")
                        .class(`absolute size-3.5 border-foreground/20 ${corner}`),
                    ),
                    closed ? StatusPill(h, { tone: "closed", children: m.portal_closed() }) : null,
                    h.div
                      .class("flex flex-col gap-1.5")
                      .children(
                        h.h1
                          .class(
                            "text-[1.75rem] leading-tight font-semibold tracking-tight text-balance wrap-anywhere sm:text-[2rem]",
                          )
                          .children(competition.name),
                        h.p.class("text-muted-foreground").children(competition.organization_name),
                      ),
                    competition.description
                      ? h.p
                          .class("text-sm leading-relaxed text-balance whitespace-pre-line text-muted-foreground")
                          .children(competition.description)
                      : null,
                    closed
                      ? closedWindow
                        ? h.p
                            .class(
                              "inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-sm text-muted-foreground tabular-nums",
                            )
                            .children(
                              IconClock(h, { size: 14, class: "shrink-0" }),
                              h.span(closedWindow),
                              elsewhere && when.zoneAbbr
                                ? h.span
                                    .class("rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]")
                                    .children(when.zoneAbbr)
                                : null,
                            )
                        : null
                      : photos
                        ? h.p
                            .class(
                              "flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-2xl bg-muted px-3 py-1.5 text-sm font-medium tabular-nums",
                            )
                            .children(
                              IconClock(h, { size: 15, class: "shrink-0 text-muted-foreground" }),
                              ...(Array.isArray(photos) ? photos : [photos]),
                              elsewhere && when.zoneAbbr
                                ? h.span.class("whitespace-nowrap text-muted-foreground").children(`· ${when.zoneAbbr}`)
                                : null,
                            )
                        : null,
                  ),
                h.div
                  .class("mb-auto flex flex-col sm:pt-4")
                  .children(Registration(h, { key: competition.id, props: registrationProps })),
              ),
          );
      },
    }),
});
