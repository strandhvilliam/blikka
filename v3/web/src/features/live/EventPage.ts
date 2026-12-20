import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { LiveCompetitionQuery } from "@/api/live.ts";
import type { SessionUser } from "@/api/session.ts";
import { IconArrowRight, IconClock } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { OrgAvatar } from "@/components/OrgAvatar.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { SponsorStrip } from "@/components/SponsorStrip.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { NowShared } from "@/lib/now.ts";
import { windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { eventWindow } from "./EventPage.logic.ts";
import { Registration } from "./Registration.ts";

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
  }),
  head: ({ queries }) => {
    if (!AsyncResult.isSuccess(queries.competition)) {
      return [Head.title("Blikka")];
    }

    const competition = queries.competition.value;
    const description = competition.description.trim() || competition.organization.name;

    return [
      Head.title(`${competition.name} · Blikka`),
      HtmlHead.meta({ name: "description", content: description }),
      HtmlHead.meta({ property: "og:title", content: competition.name }),
      HtmlHead.meta({ property: "og:description", content: description }),
      HtmlHead.meta({ name: "twitter:card", content: "summary" }),
      ...(competition.organization.social_avatar_url
        ? [HtmlHead.meta({ property: "og:image", content: competition.organization.social_avatar_url })]
        : []),
    ];
  },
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
        const liveNow = new Date(h.reads.now);
        const when = eventWindow(opens, closes, { zone, locale, now: liveNow });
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
              .class(
                "mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:gap-6 sm:px-5 sm:pb-8",
              )
              .children(
                h.div
                  .class("flex items-center justify-between")
                  .children(Wordmark(h), LanguageSelect(h, { key: "event-language", props: {} })),
                h.div
                  .class("mt-auto flex flex-col items-center gap-4 px-2 py-6 text-center sm:gap-5 sm:px-4 sm:py-8")
                  .children(
                    closed ? StatusPill(h, { tone: "closed", children: m.portal_closed() }) : null,
                    competition.organization.avatar_url
                      ? OrgAvatar(h, {
                          name: competition.organization.name,
                          avatarUrl: competition.organization.avatar_url,
                          class: "size-14 rounded-2xl text-xl [corner-shape:squircle] sm:size-16",
                        })
                      : null,
                    h.div
                      .class("flex flex-col gap-1.5")
                      .children(
                        h.h1
                          .class(
                            "text-[2rem] leading-[1.1] font-semibold tracking-[-0.025em] text-balance wrap-anywhere sm:text-[2.25rem]",
                          )
                          .children(competition.name),
                        h.p.class("text-muted-foreground").children(competition.organization.name),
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
                                    .class("rounded bg-foreground/[0.07] px-1.5 py-0.5 font-mono text-[11px]")
                                    .children(when.zoneAbbr)
                                : null,
                            )
                        : null
                      : photos
                        ? h.p
                            .class(
                              "flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-2xl bg-foreground/[0.06] px-3 py-1.5 text-sm font-medium tabular-nums",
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
                  .class("mb-auto flex flex-col gap-6 sm:pt-4")
                  .children(
                    Registration(h, { key: competition.id, props: registrationProps }),
                    SponsorStrip(h, { sponsors: competition.sponsors, surface: "welcome" }),
                  ),
              ),
          );
      },
    }),
});
