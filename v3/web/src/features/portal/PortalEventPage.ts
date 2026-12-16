import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { Dialog } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { type Ballot, BallotsLayer, BallotsQuery } from "@/api/ballots.ts";
import { participantCaller } from "@/api/caller.ts";
import {
  type LiveCompetition,
  LiveCompetitionQuery,
  type LiveParticipant,
  type LiveTopic,
  LiveTopicsQuery,
  MyParticipantQuery,
} from "@/api/live.ts";
import { trustedJson } from "@/api/schema.ts";
import type { SessionUser } from "@/api/session.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import {
  IconArrowLeft,
  IconArrowRight,
  IconAspectRatio,
  IconChevronLeft,
  IconChevronRight,
  IconPhoto,
  IconX,
} from "@/components/icons.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiLinkButton } from "@/components/ui/kit.ts";
import { ariaBool, type UiChild } from "@/components/ui/types.ts";
import { VotingCard } from "@/components/VotingCard.ts";
import { position } from "@/lib/format.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { clockTime } from "@/lib/timeZone.ts";
import { windowDot, windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { AppRoute } from "@/routes/routes.ts";
import mockPhoto1 from "./mock-photos/mock-photo-1.jpg";
import mockPhoto2 from "./mock-photos/mock-photo-2.jpg";
import mockPhoto3 from "./mock-photos/mock-photo-3.jpg";
import { PortalShell, PortalSignIn } from "./PortalPage.ts";

// mock: stands in for submitted photo files until storage uploads are wired up.
const MOCK_PHOTOS = [mockPhoto1, mockPhoto2, mockPhoto3] as const;

const mockPhotoFor = (index: number) => MOCK_PHOTOS[index % MOCK_PHOTOS.length]!;

const CAROUSEL_TRACK_ID = "portal-carousel-track";
const LIGHTBOX_TRACK_ID = "portal-lightbox-track";

const CarouselTrackRef = Html.ref("CarouselTrack", "div");
const CarouselThumbRef = Html.ref("CarouselThumb", "button");
const LightboxTrackRef = Html.ref("LightboxTrack", "div");

type NumberedTopic = LiveTopic & { readonly number: number };

type SubmittedItem = {
  readonly topic: NumberedTopic;
  readonly photoUrl: string | null;
};

const buildSubmittedItems = (topics: ReadonlyArray<LiveTopic>): ReadonlyArray<SubmittedItem> =>
  topics.map((topic, index) => ({
    topic: { ...topic, number: index + 1 },
    photoUrl: topic.status === "done" ? mockPhotoFor(index) : null,
  }));

class ScrollTrackCommand extends Command.Service<ScrollTrackCommand>()("portal/ScrollTrack", {
  args: {
    elementId: Schema.String,
    index: Schema.Number,
    behavior: Schema.Literals(["smooth", "instant"]),
  },
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(({ elementId, index, behavior }) =>
    Effect.callback<void>((resume) => {
      if (typeof document === "undefined") {
        resume(Effect.void);

        return;
      }

      const track = document.getElementById(elementId);

      if (!track) {
        resume(Effect.void);

        return;
      }

      track.scrollTo({ left: index * track.clientWidth, behavior });

      if (behavior === "instant") {
        resume(Effect.void);

        return;
      }

      let settled = false;

      const finish = () => {
        if (settled) {
          return;
        }

        settled = true;
        track.removeEventListener("scrollend", onScrollEnd);
        window.clearTimeout(timer);
        resume(Effect.void);
      };

      const onScrollEnd = () => finish();
      const timer = window.setTimeout(finish, 450);

      track.addEventListener("scrollend", onScrollEnd, { once: true });

      return Effect.sync(() => {
        settled = true;
        track.removeEventListener("scrollend", onScrollEnd);
        window.clearTimeout(timer);
      });
    }),
  );
}

const PortalEventModel = Schema.Struct({
  activeIndex: Schema.Number,
  fit: Schema.Literals(["contain", "cover"]),
  carouselLockTarget: Schema.NullOr(Schema.Number),
  carouselLockGen: Schema.Number,
  inspectingId: Schema.NullOr(Schema.String),
  renderedId: Schema.NullOr(Schema.String),
  chromeVisible: Schema.Boolean,
  lightboxLockTarget: Schema.NullOr(Schema.Number),
  lightboxLockGen: Schema.Number,
});

type PortalEventModel = typeof PortalEventModel.Type;

const initialModel = (): PortalEventModel => ({
  activeIndex: 0,
  fit: "contain",
  carouselLockTarget: null,
  carouselLockGen: 0,
  inspectingId: null,
  renderedId: null,
  chromeVisible: true,
  lightboxLockTarget: null,
  lightboxLockGen: 0,
});

const PortalEventMessage = UiSchema.TaggedEnum({
  ResetState: {},
  ToggledFit: {},
  SelectedCarouselIndex: { index: Schema.Number },
  ScrolledCarouselTrack: { left: Schema.Number },
  MeasuredCarouselTrack: { left: Schema.Number, width: Schema.Number },
  ClearedCarouselLock: { gen: Schema.Number },
  OpenedLightbox: { topicId: Schema.String },
  AlignedLightboxTrack: { index: Schema.Number },
  SelectedLightboxIndex: { index: Schema.Number },
  ScrolledLightboxTrack: { left: Schema.Number },
  MeasuredLightboxTrack: { left: Schema.Number, width: Schema.Number },
  ClearedLightboxLock: { gen: Schema.Number },
  ToggledLightboxChrome: {},
  ClosedLightbox: {},
  SettledLightboxClose: {},
});

const PortalEventPageInner = Html.component({
  name: "PortalEventPage",
  props: Schema.Struct({
    slug: Schema.String,
    session: trustedJson<SessionUser | null>(),
    email: Schema.optional(Schema.String),
  }),
  model: PortalEventModel,
  message: PortalEventMessage,
  reads: { now: NowShared },
  queries: {
    competition: {
      query: LiveCompetitionQuery,
      args: ({ props }) => ({ slug: props.slug }),
    },
    participant: {
      query: MyParticipantQuery,
      args: ({ props, queries }) =>
        props.session && AsyncResult.isSuccess(queries.competition)
          ? { competitionId: queries.competition.value.id, signedIn: true }
          : undefined,
    },
    topics: {
      query: LiveTopicsQuery,
      args: ({ props, queries }) =>
        props.session && AsyncResult.isSuccess(queries.participant) && queries.participant.value !== null
          ? { participantId: queries.participant.value.id }
          : undefined,
    },
    ballots: {
      query: BallotsQuery,
      args: ({ props, queries }) =>
        props.session &&
        AsyncResult.isSuccess(queries.competition) &&
        AsyncResult.isSuccess(queries.participant) &&
        queries.participant.value !== null
          ? { caller: participantCaller(queries.competition.value.id), competitionId: queries.competition.value.id }
          : undefined,
    },
  },
}).make({
  init: () => initialModel(),
  onPropsChange: (props, previous) => (props.slug !== previous.slug ? PortalEventMessage.ResetState() : undefined),
  head: ({ queries }) => [
    Head.title(
      AsyncResult.isSuccess(queries.competition)
        ? `${queries.competition.value.name} · ${m.portal_title()} · Blikka`
        : `${m.portal_title()} · Blikka`,
    ),
  ],
  subscriptions: ({ model, queries }) => {
    if (model.inspectingId === null || !AsyncResult.isSuccess(queries.topics)) {
      return [];
    }

    const items = buildSubmittedItems(queries.topics.value);
    const viewable = items.filter((entry) => entry.photoUrl !== null);
    const currentIndex = viewable.findIndex((entry) => entry.topic.id === model.inspectingId);
    const hasPrev = currentIndex > 0;
    const hasNext = currentIndex >= 0 && currentIndex < viewable.length - 1;

    return [
      HtmlSubscription.onDocument(
        "keydown",
        ({ key }) => {
          if (key === "ArrowLeft" && hasPrev) {
            return PortalEventMessage.SelectedLightboxIndex({ index: currentIndex - 1 });
          }

          if (key === "ArrowRight" && hasNext) {
            return PortalEventMessage.SelectedLightboxIndex({ index: currentIndex + 1 });
          }

          return undefined;
        },
        { preventDefault: true },
      ),
    ];
  },
  update: {
    ResetState: () => initialModel(),
    ToggledFit: ($) => $.evolve({ fit: $.model.fit === "cover" ? "contain" : "cover" }),
    SelectedCarouselIndex: ($, { index }) => {
      if (!AsyncResult.isSuccess($.queries.topics) || $.queries.topics.value.length === 0) {
        return $.model;
      }

      const clamped = Math.max(0, Math.min($.queries.topics.value.length - 1, index));
      const gen = $.model.carouselLockGen + 1;

      return $.evolve({
        activeIndex: clamped,
        carouselLockTarget: clamped,
        carouselLockGen: gen,
      })
        .run(
          ScrollTrackCommand.make({
            elementId: CAROUSEL_TRACK_ID,
            index: clamped,
            behavior: "smooth",
          }).pipe(Command.as(PortalEventMessage.ClearedCarouselLock({ gen }))),
        )
        .run(
          HtmlCommand.scrollIntoView(CarouselThumbRef.at(String(clamped)), () => Component.noop, {
            behavior: "smooth",
            block: "nearest",
            inline: "center",
          }),
        );
    },
    ScrolledCarouselTrack: ($, { left }) =>
      $.run(
        HtmlCommand.measure(CarouselTrackRef, (rect) =>
          PortalEventMessage.MeasuredCarouselTrack({
            left,
            width: Option.isSome(rect) ? rect.value.width : 0,
          }),
        ),
      ),
    MeasuredCarouselTrack: ($, { left, width }) => {
      if (width <= 0 || !AsyncResult.isSuccess($.queries.topics) || $.queries.topics.value.length === 0) {
        return $.model;
      }

      if ($.model.carouselLockTarget !== null) {
        if (Math.abs(left - $.model.carouselLockTarget * width) < 2) {
          return $.evolve({ carouselLockTarget: null });
        }

        return $.model;
      }

      const next = Math.max(0, Math.min($.queries.topics.value.length - 1, Math.round(left / width)));

      if (next === $.model.activeIndex) {
        return $.model;
      }

      return $.evolve({ activeIndex: next }).run(
        HtmlCommand.scrollIntoView(CarouselThumbRef.at(String(next)), () => Component.noop, {
          behavior: "smooth",
          block: "nearest",
          inline: "center",
        }),
      );
    },
    ClearedCarouselLock: ($, { gen }) =>
      $.model.carouselLockGen === gen ? $.evolve({ carouselLockTarget: null }) : $.model,
    OpenedLightbox: ($, { topicId }) => {
      if (!AsyncResult.isSuccess($.queries.topics)) {
        return $.model;
      }

      const viewable = buildSubmittedItems($.queries.topics.value).filter((entry) => entry.photoUrl !== null);
      const index = viewable.findIndex((entry) => entry.topic.id === topicId);

      if (index < 0) {
        return $.model;
      }

      return $.evolve({
        inspectingId: topicId,
        renderedId: topicId,
        chromeVisible: true,
        lightboxLockTarget: null,
      }).run(HtmlCommand.waitForPaint(() => PortalEventMessage.AlignedLightboxTrack({ index })));
    },
    AlignedLightboxTrack: ($, { index }) => {
      if ($.model.inspectingId === null) {
        return $.model;
      }

      return $.run(
        ScrollTrackCommand.make({
          elementId: LIGHTBOX_TRACK_ID,
          index,
          behavior: "instant",
        }).pipe(Command.asNoop),
      );
    },
    SelectedLightboxIndex: ($, { index }) => {
      if (!AsyncResult.isSuccess($.queries.topics)) {
        return $.model;
      }

      const viewable = buildSubmittedItems($.queries.topics.value).filter((entry) => entry.photoUrl !== null);

      if (viewable.length === 0) {
        return $.model;
      }

      const clamped = Math.max(0, Math.min(viewable.length - 1, index));
      const target = viewable[clamped];

      if (!target) {
        return $.model;
      }

      const gen = $.model.lightboxLockGen + 1;

      return $.evolve({
        inspectingId: target.topic.id,
        renderedId: target.topic.id,
        lightboxLockTarget: clamped,
        lightboxLockGen: gen,
      }).run(
        ScrollTrackCommand.make({
          elementId: LIGHTBOX_TRACK_ID,
          index: clamped,
          behavior: "smooth",
        }).pipe(Command.as(PortalEventMessage.ClearedLightboxLock({ gen }))),
      );
    },
    ScrolledLightboxTrack: ($, { left }) => {
      if ($.model.inspectingId === null) {
        return $.model;
      }

      return $.run(
        HtmlCommand.measure(LightboxTrackRef, (rect) =>
          PortalEventMessage.MeasuredLightboxTrack({
            left,
            width: Option.isSome(rect) ? rect.value.width : 0,
          }),
        ),
      );
    },
    MeasuredLightboxTrack: ($, { left, width }) => {
      if (width <= 0 || $.model.inspectingId === null || !AsyncResult.isSuccess($.queries.topics)) {
        return $.model;
      }

      if ($.model.lightboxLockTarget !== null) {
        if (Math.abs(left - $.model.lightboxLockTarget * width) < 2) {
          return $.evolve({ lightboxLockTarget: null });
        }

        return $.model;
      }

      const viewable = buildSubmittedItems($.queries.topics.value).filter((entry) => entry.photoUrl !== null);

      if (viewable.length === 0) {
        return $.model;
      }

      const nextIdx = Math.max(0, Math.min(viewable.length - 1, Math.round(left / width)));
      const nextEntry = viewable[nextIdx];

      if (!nextEntry || nextEntry.topic.id === $.model.inspectingId) {
        return $.model;
      }

      return $.evolve({
        inspectingId: nextEntry.topic.id,
        renderedId: nextEntry.topic.id,
      });
    },
    ClearedLightboxLock: ($, { gen }) =>
      $.model.lightboxLockGen === gen ? $.evolve({ lightboxLockTarget: null }) : $.model,
    ToggledLightboxChrome: ($) => $.evolve({ chromeVisible: !$.model.chromeVisible }),
    ClosedLightbox: ($) =>
      $.evolve({
        inspectingId: null,
        lightboxLockTarget: null,
        lightboxLockGen: $.model.lightboxLockGen + 1,
      }),
    SettledLightboxClose: ($) =>
      $.model.inspectingId === null
        ? $.evolve({
            renderedId: null,
            chromeVisible: true,
          })
        : $.model,
  },
  view: (h, model) => {
    const { session, email } = h.props;
    const { competition, participant, topics, ballots } = h.queries;

    if (AsyncResult.isFailure(competition)) {
      const error = Cause.findErrorOption(competition.cause);
      const isNotFound = Option.isSome(error) && error.value.status === 404;

      return PortalShell(h, {
        session,
        children: isNotFound ? RouteNotFound(h) : RouteError(h),
      });
    }

    if (!AsyncResult.isSuccess(competition)) {
      return PortalShell(h, {
        session,
        children: RoutePending(h),
      });
    }

    const comp = competition.value;
    const callbackPath = AppRoute.PortalEvent.href({ params: { slug: comp.slug } });

    if (!session) {
      return PortalShell(h, {
        session: null,
        children: PortalSignIn(h, {
          initialEmail: email,
          callbackPath,
          title: comp.name,
          body: m.portal_event_sign_in_body(),
        }),
      });
    }

    if (AsyncResult.isFailure(participant)) {
      return PortalShell(h, { session, children: RouteError(h) });
    }

    if (!AsyncResult.isSuccess(participant)) {
      return PortalShell(h, { session, children: RoutePending(h) });
    }

    if (participant.value === null) {
      return PortalShell(h, {
        session,
        children: NotInEvent(h, comp),
      });
    }

    if (AsyncResult.isFailure(topics) || AsyncResult.isFailure(ballots)) {
      return PortalShell(h, { session, children: RouteError(h) });
    }

    if (!AsyncResult.isSuccess(topics) || !AsyncResult.isSuccess(ballots)) {
      return PortalShell(h, { session, children: RoutePending(h) });
    }

    return PortalShell(h, {
      session,
      children: EventDetail(h, {
        competition: comp,
        participant: participant.value,
        topics: topics.value,
        ballots: ballots.value,
        now: new Date(h.reads.now),
        model,
      }),
    });
  },
});

export const PortalEventPage = PortalEventPageInner.pipe(
  Component.provide(Layer.mergeAll(ScrollTrackCommand.layer, BallotsLayer)),
);

const NotInEvent = (h: Html.H<typeof PortalEventMessage.Type>, competition: LiveCompetition) =>
  h.section.class("flex flex-1 flex-col gap-5").children(
    UiLinkButton(h, {
      href: AppRoute.PortalIndex.href({}),
      "aria-label": m.portal_title(),
      class: "shrink-0 self-start [--button-bg:var(--ui-card)]",
      children: IconArrowLeft(h, { size: 16 }),
    }),
    h.div.class("rounded-3xl bg-card [corner-shape:squircle]").children(
      EmptyState(h, {
        icon: IconPhoto,
        title: competition.name,
        description: m.portal_not_in_event(),
      }),
    ),
  );

const EventDetail = (
  h: Html.H<typeof PortalEventMessage.Type>,
  opts: {
    readonly competition: LiveCompetition;
    readonly participant: LiveParticipant;
    readonly topics: ReadonlyArray<LiveTopic>;
    readonly ballots: ReadonlyArray<Ballot>;
    readonly now: Date;
    readonly model: PortalEventModel;
  },
) => {
  const { competition, participant, topics, ballots, now, model } = opts;
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });
  const items = buildSubmittedItems(topics);
  const done = items.filter((item) => item.topic.status === "done").length;
  const total = items.length;
  const state = windowState(competition, now);
  const openBallots = ballots.filter((ballot) => roundState(ballot, now) === "Open");
  const closedBallots = ballots.filter((ballot) => roundState(ballot, now) === "Closed");

  const windowRow =
    state === "open" && competition.closes_at
      ? { label: m.portal_closes(), value: at(competition.closes_at) }
      : state === "not-open" && competition.opens_at
        ? { label: m.portal_opens(), value: at(competition.opens_at) }
        : null;

  const showNumber = competition.reference_mode === "typed" || participant.added_in_advance;
  const numberValue = showNumber ? formatReference(competition, participant.reference) : null;
  const className = competition.classes.find((group) => group.id === participant.class_id)?.name ?? null;
  const divisionName = competition.divisions.find((group) => group.id === participant.division_id)?.name ?? null;
  const canGoLive = state !== "closed" && (total === 0 || done < total);

  const hasLedgerRows =
    total > 0 || windowRow !== null || numberValue !== null || className !== null || divisionName !== null;

  let liveDot = h.span.attr("aria-hidden", "true").class(`size-1.5 shrink-0 rounded-full ${windowDot[state]}`);

  if (state === "open") {
    liveDot = liveDot.attr("data-live", "");
  }

  return h.section.class("flex flex-1 flex-col gap-5").children(
    h.header.class("flex items-center gap-2.5").children(
      UiLinkButton(h, {
        href: AppRoute.PortalIndex.href({}),
        "aria-label": m.portal_title(),
        class: "shrink-0 [--button-bg:var(--ui-card)]",
        children: IconArrowLeft(h, { size: 16 }),
      }),
      h.div
        .class("min-w-0 flex-1")
        .children(
          h.h1.class("truncate text-lg leading-tight font-semibold tracking-[-0.02em]").children(competition.name),
          h.p.class("truncate text-xs text-muted-foreground").children(competition.organization_name),
        ),
    ),
    hasLedgerRows || canGoLive
      ? h.div.class("overflow-hidden rounded-3xl bg-card [corner-shape:squircle]").children(
          hasLedgerRows
            ? h.dl.class("divide-y divide-foreground/[0.06] px-4").children(
                total > 0
                  ? LedgerRow(h, {
                      label: m.portal_handed_in(),
                      children: h.span
                        .class("font-mono text-xs tracking-[0.04em] tabular-nums")
                        .children(
                          h.span.class("font-medium text-foreground").children(position(done)),
                          h.span.class("mx-1 text-muted-foreground/45").children("/"),
                          h.span.class("text-muted-foreground").children(position(total)),
                        ),
                    })
                  : null,
                windowRow
                  ? LedgerRow(h, {
                      label: windowRow.label,
                      children: h.span
                        .class("font-mono text-xs font-medium tracking-[0.04em] text-foreground uppercase tabular-nums")
                        .children(windowRow.value),
                    })
                  : null,
                numberValue
                  ? LedgerRow(h, {
                      label: m.live_your_number(),
                      children: h.span
                        .class("font-mono text-xs font-medium tracking-[0.06em] text-foreground uppercase tabular-nums")
                        .children(numberValue),
                    })
                  : null,
                className
                  ? LedgerRow(h, {
                      label: m.live_entry_class(),
                      children: h.span.class("truncate text-sm text-muted-foreground").children(className),
                    })
                  : null,
                divisionName
                  ? LedgerRow(h, {
                      label: m.live_entry_division(),
                      children: h.span.class("truncate text-sm text-muted-foreground").children(divisionName),
                    })
                  : null,
              )
            : null,
          canGoLive
            ? h.a
                .attr("href", AppRoute.EventLive.href({ params: { slug: competition.slug } }))
                .class(
                  `group flex items-center justify-between gap-3 px-4 py-3.5 text-sm font-medium text-foreground no-underline transition-colors duration-150 ease focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-muted/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/45 ${
                    hasLedgerRows ? "border-t border-foreground/[0.06]" : ""
                  }`,
                )
                .children(
                  h.span.class("flex items-center gap-2").children(liveDot, m.portal_go_to_live()),
                  IconArrowRight(h, {
                    size: 16,
                    class:
                      "shrink-0 text-muted-foreground transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
                  }),
                )
            : null,
        )
      : null,
    openBallots.length > 0 ? VotingCard(h, { slug: competition.slug, ballots: openBallots, at }) : null,
    openBallots.length === 0 && closedBallots.length > 0
      ? h.div
          .class("flex flex-col gap-1 rounded-3xl bg-card px-4 py-4 [corner-shape:squircle]")
          .children(
            h.h2.class("text-sm font-semibold").children(m.live_voting_closed()),
            h.p.class("text-sm text-muted-foreground").children(m.live_voting_thanks()),
          )
      : null,
    items.length > 0
      ? PhotoCarousel(h, {
          items,
          eventClosed: state === "closed",
          activeIndex: model.activeIndex,
          fit: model.fit,
        })
      : null,
    PhotoLightbox(h, { items, model }),
  );
};

const LedgerRow = <M>(
  h: Html.H<M>,
  opts: {
    readonly label: string;
    readonly children: UiChild<M>;
  },
) =>
  h.div
    .class("flex items-center justify-between gap-4 py-3")
    .children(
      h.dt.class("shrink-0 text-sm font-medium text-foreground").children(opts.label),
      h.dd.class("min-w-0 text-end").children(opts.children),
    );

const PhotoCarousel = (
  h: Html.H<typeof PortalEventMessage.Type>,
  opts: {
    readonly items: ReadonlyArray<SubmittedItem>;
    readonly eventClosed: boolean;
    readonly activeIndex: number;
    readonly fit: "contain" | "cover";
  },
) => {
  const { items, eventClosed, activeIndex, fit } = opts;
  const hasMultiple = items.length > 1;
  const safeIndex = Math.min(activeIndex, items.length - 1);
  const current = items[safeIndex]!;
  const currentName = current.topic.name ?? m.live_topic({ n: current.topic.number });

  const emptyLabel = (item: SubmittedItem) =>
    eventClosed || item.topic.status === "missed" ? m.live_missed() : m.portal_not_submitted();

  return h.div.class("flex flex-col gap-3").children(
    h.div.class("relative").children(
      h.div
        .attr("id", CAROUSEL_TRACK_ID)
        .ref(CarouselTrackRef)
        .on("scroll", ({ left }) => PortalEventMessage.ScrolledCarouselTrack({ left }))
        .class(
          "flex snap-x snap-mandatory overflow-x-auto rounded-[24px] bg-card [corner-shape:squircle] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        )
        .children(
          ...items.map((item) => {
            const topicName = item.topic.name ?? m.live_topic({ n: item.topic.number });

            let slideBtn = h.button
              .attr("type", "button")
              .class(
                "block aspect-[4/5] w-full bg-card focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) enabled:cursor-zoom-in",
              );

            if (!item.photoUrl) {
              slideBtn = slideBtn.disabled(true);
            } else {
              slideBtn = slideBtn.on("click", PortalEventMessage.OpenedLightbox({ topicId: item.topic.id }));
            }

            return h.div
              .key(item.topic.id)
              .class("w-full shrink-0 snap-center snap-always")
              .children(
                slideBtn.children(
                  item.photoUrl
                    ? h.img
                        .attr("src", item.photoUrl)
                        .attr("alt", topicName)
                        .class(`size-full ${fit === "cover" ? "object-cover" : "object-contain"}`)
                    : EmptyViewfinder(h, { number: item.topic.number, label: emptyLabel(item) }),
                ),
              );
          }),
        ),
      current.photoUrl
        ? h.button
            .attr("type", "button")
            .on("click", PortalEventMessage.ToggledFit())
            .class(
              "absolute top-3 right-3 flex h-8 items-center gap-1.5 rounded-full bg-black/55 px-3 text-xs font-medium text-white backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 motion-reduce:transition-colors motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/75",
            )
            .children(IconAspectRatio(h, { size: 14 }), fit === "cover" ? m.live_focus_fill() : m.live_focus_fit())
        : null,
      hasMultiple
        ? h.div.style({ display: "contents" }).children(
            h.button
              .attr("type", "button")
              .attr("aria-label", m.portal_prev_photo())
              .disabled(safeIndex === 0)
              .on("click", PortalEventMessage.SelectedCarouselIndex({ index: safeIndex - 1 }))
              .class(
                "absolute top-1/2 left-2.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65",
              )
              .children(IconChevronLeft(h, { size: 18 })),
            h.button
              .attr("type", "button")
              .attr("aria-label", m.portal_next_photo())
              .disabled(safeIndex === items.length - 1)
              .on("click", PortalEventMessage.SelectedCarouselIndex({ index: safeIndex + 1 }))
              .class(
                "absolute top-1/2 right-2.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65",
              )
              .children(IconChevronRight(h, { size: 18 })),
          )
        : null,
    ),
    h.div
      .class("flex items-baseline justify-between gap-3 px-1")
      .children(
        h.span.class("truncate text-sm font-semibold text-foreground").children(currentName),
        h.span
          .class("shrink-0 font-mono text-xs tracking-[0.04em] text-muted-foreground tabular-nums")
          .children(
            h.span.class("font-medium text-foreground").children(position(current.topic.number)),
            hasMultiple
              ? h.span
                  .style({ display: "contents" })
                  .children(h.span.class("mx-0.5 text-muted-foreground/45").children("/"), position(items.length))
              : null,
          ),
      ),
    hasMultiple
      ? h.div.class("overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden").children(
          h.div.class("mx-auto flex w-fit items-center gap-1.5 px-1").children(
            ...items.map((item, idx) => {
              const active = idx === safeIndex;
              const label = item.topic.name ?? m.live_topic({ n: item.topic.number });

              return h.button
                .key(item.topic.id)
                .ref(CarouselThumbRef.at(String(idx)))
                .attr("type", "button")
                .attr("aria-label", label)
                .attr("aria-pressed", ariaBool(active))
                .on("click", PortalEventMessage.SelectedCarouselIndex({ index: idx }))
                .class(
                  `relative size-12 shrink-0 overflow-hidden rounded-lg bg-card transition-[opacity,scale] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) active:scale-95 motion-reduce:transition-opacity motion-reduce:active:scale-100 ${
                    active
                      ? "opacity-100 ring-2 ring-foreground ring-offset-2 ring-offset-muted"
                      : "opacity-55 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-85"
                  }`,
                )
                .children(
                  item.photoUrl
                    ? h.img.attr("src", item.photoUrl).attr("alt", "").class("size-full object-cover")
                    : h.div
                        .class("relative flex size-full items-center justify-center bg-card")
                        .children(
                          h.span
                            .attr("aria-hidden", "true")
                            .class("absolute top-1.5 left-1.5 size-2 border-t border-l border-foreground/25"),
                          h.span
                            .attr("aria-hidden", "true")
                            .class("absolute top-1.5 right-1.5 size-2 border-t border-r border-foreground/25"),
                          h.span
                            .attr("aria-hidden", "true")
                            .class("absolute bottom-1.5 left-1.5 size-2 border-b border-l border-foreground/25"),
                          h.span
                            .attr("aria-hidden", "true")
                            .class("absolute right-1.5 bottom-1.5 size-2 border-r border-b border-foreground/25"),
                        ),
                  h.span
                    .class(
                      "absolute right-1 bottom-1 rounded bg-black/65 px-1 py-0.5 font-mono text-[0.5625rem] leading-none text-white tabular-nums",
                    )
                    .children(position(item.topic.number)),
                );
            }),
          ),
        )
      : null,
  );
};

const EmptyViewfinder = <M>(h: Html.H<M>, opts: { readonly number: number; readonly label: string }) =>
  h.div
    .class("relative flex size-full flex-col items-center justify-center p-6")
    .children(
      h.span
        .attr("aria-hidden", "true")
        .class("absolute top-6 left-6 size-5 border-t-[1.5px] border-l-[1.5px] border-foreground/25"),
      h.span
        .attr("aria-hidden", "true")
        .class("absolute top-6 right-6 size-5 border-t-[1.5px] border-r-[1.5px] border-foreground/25"),
      h.span
        .attr("aria-hidden", "true")
        .class("absolute bottom-6 left-6 size-5 border-b-[1.5px] border-l-[1.5px] border-foreground/25"),
      h.span
        .attr("aria-hidden", "true")
        .class("absolute right-6 bottom-6 size-5 border-r-[1.5px] border-b-[1.5px] border-foreground/25"),
      h.div
        .class("flex flex-col items-center gap-2.5 text-center")
        .children(
          h.span
            .class("font-mono text-4xl leading-none font-medium tracking-[-0.03em] text-foreground/20 tabular-nums")
            .children(position(opts.number)),
          h.span.class("text-sm text-muted-foreground").children(opts.label),
        ),
    );

const PhotoLightbox = (
  h: Html.H<typeof PortalEventMessage.Type>,
  opts: {
    readonly items: ReadonlyArray<SubmittedItem>;
    readonly model: PortalEventModel;
  },
) => {
  const { items, model } = opts;
  const viewable = items.filter((entry) => entry.photoUrl !== null);
  const displayId = model.inspectingId ?? model.renderedId;
  const display = displayId ? (viewable.find((entry) => entry.topic.id === displayId) ?? null) : null;
  const currentIndex = display ? viewable.findIndex((entry) => entry.topic.id === display.topic.id) : -1;
  const prevItem = currentIndex > 0 ? (viewable[currentIndex - 1] ?? null) : null;

  const nextItem =
    currentIndex >= 0 && currentIndex < viewable.length - 1 ? (viewable[currentIndex + 1] ?? null) : null;

  const topicName = display ? (display.topic.name ?? m.live_topic({ n: display.topic.number })) : "";

  return Dialog(h, {
    key: "portal-photo-lightbox",
    props: { open: model.inspectingId !== null },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => PortalEventMessage.ClosedLightbox(),
      Settled: ({ open }) => (!open ? PortalEventMessage.SettledLightboxClose() : undefined),
    },
    view: (dialog) =>
      h.div.style({ display: "contents" }).children(
        dialog.portal(h.div)?.children(
          dialog.backdrop(h.div.attr("data-slot", "dialog-backdrop").class("bg-black!")),
          dialog.viewport(h.div.class("fixed inset-0 z-50")).children(
            dialog
              .popup(
                h.div
                  .attr("data-slot", "dialog-content")
                  .class(
                    "fixed! inset-0! m-0! flex h-dvh! max-h-none! w-screen! max-w-none! flex-col rounded-none! border-0! bg-black! p-0! text-white shadow-none!",
                  ),
              )
              .children(
                display
                  ? h.div.class("relative size-full").children(
                      h.div
                        .attr("id", LIGHTBOX_TRACK_ID)
                        .ref(LightboxTrackRef)
                        .on("scroll", ({ left }) => PortalEventMessage.ScrolledLightboxTrack({ left }))
                        .on("click", PortalEventMessage.ToggledLightboxChrome())
                        .class(
                          "flex size-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                        )
                        .children(
                          ...viewable.map((entry) => {
                            const name = entry.topic.name ?? m.live_topic({ n: entry.topic.number });

                            return h.div
                              .key(entry.topic.id)
                              .class("flex size-full shrink-0 snap-center snap-always items-center justify-center px-3")
                              .children(
                                entry.photoUrl
                                  ? h.img
                                      .attr("src", entry.photoUrl)
                                      .attr("alt", name)
                                      .class("max-h-full max-w-full object-contain select-none")
                                  : null,
                              );
                          }),
                        ),
                      h.header
                        .class(
                          `absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-4 bg-gradient-to-b from-black/75 via-black/40 to-transparent px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6 transition-opacity duration-200 ease-(--ease-snappy) ${
                            model.chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                          }`,
                        )
                        .children(
                          h.div
                            .class("flex min-w-0 items-baseline gap-2.5")
                            .children(
                              h.span
                                .class("shrink-0 font-mono text-xs tracking-[0.04em] tabular-nums")
                                .children(
                                  h.span.class("font-medium text-white").children(position(display.topic.number)),
                                  items.length > 1
                                    ? h.span
                                        .style({ display: "contents" })
                                        .children(
                                          h.span.class("mx-0.5 text-white/40").children("/"),
                                          h.span.class("text-white/60").children(position(items.length)),
                                        )
                                    : null,
                                ),
                              dialog
                                .title(
                                  h.h2
                                    .attr("data-slot", "dialog-title")
                                    .class("truncate text-sm! font-medium! text-white"),
                                )
                                .children(topicName),
                            ),
                          dialog
                            .close(
                              h.button
                                .attr("data-slot", "dialog-close")
                                .attr("aria-label", m.live_close())
                                .class(
                                  "flex size-10 shrink-0 items-center justify-center rounded-full! border-0! bg-white/12! p-0! text-white! shadow-none! backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-95 motion-reduce:transition-colors motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22!",
                                ),
                            )
                            .children(IconX(h, { size: 18 })),
                        ),
                      viewable.length > 1
                        ? h.div.style({ display: "contents" }).children(
                            h.button
                              .attr("type", "button")
                              .attr("aria-label", m.portal_prev_photo())
                              .disabled(!prevItem || !model.chromeVisible)
                              .on("click", PortalEventMessage.SelectedLightboxIndex({ index: currentIndex - 1 }))
                              .class(
                                `absolute top-1/2 left-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${
                                  model.chromeVisible ? "" : "pointer-events-none opacity-0"
                                }`,
                              )
                              .children(IconChevronLeft(h, { size: 20 })),
                            h.button
                              .attr("type", "button")
                              .attr("aria-label", m.portal_next_photo())
                              .disabled(!nextItem || !model.chromeVisible)
                              .on("click", PortalEventMessage.SelectedLightboxIndex({ index: currentIndex + 1 }))
                              .class(
                                `absolute top-1/2 right-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${
                                  model.chromeVisible ? "" : "pointer-events-none opacity-0"
                                }`,
                              )
                              .children(IconChevronRight(h, { size: 20 })),
                            h.div
                              .class(
                                `absolute inset-x-0 bottom-0 z-10 overflow-x-auto bg-gradient-to-t from-black/75 via-black/40 to-transparent px-4 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] transition-opacity duration-200 ease-(--ease-snappy) [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                                  model.chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                                }`,
                              )
                              .children(
                                h.div.class("mx-auto flex w-fit items-center gap-1.5").children(
                                  ...viewable.map((entry, idx) => {
                                    const active = idx === currentIndex;
                                    const name = entry.topic.name ?? m.live_topic({ n: entry.topic.number });

                                    return h.button
                                      .key(entry.topic.id)
                                      .attr("type", "button")
                                      .attr("tabindex", model.chromeVisible ? "0" : "-1")
                                      .attr("aria-label", name)
                                      .attr("aria-pressed", ariaBool(active))
                                      .on("click", PortalEventMessage.SelectedLightboxIndex({ index: idx }))
                                      .class(
                                        `relative size-11 shrink-0 overflow-hidden rounded-lg bg-white/10 transition-[opacity,scale] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 motion-reduce:transition-opacity motion-reduce:active:scale-100 ${
                                          active
                                            ? "opacity-100 ring-2 ring-white ring-offset-2 ring-offset-black"
                                            : "opacity-45 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-80"
                                        }`,
                                      )
                                      .children(
                                        entry.photoUrl
                                          ? h.img
                                              .attr("src", entry.photoUrl)
                                              .attr("alt", "")
                                              .class("size-full object-cover")
                                          : null,
                                      );
                                  }),
                                ),
                              ),
                          )
                        : null,
                    )
                  : null,
              ),
          ),
        ),
      ),
  });
};
