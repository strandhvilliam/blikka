import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { BallotsLayer } from "@/api/ballots.ts";
import { GetLiveContactSheetDownload, LiveContactSheetsLayer } from "@/api/contactSheets.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { toastError } from "@/components/ui/toast.ts";
import { triggerFileDownload } from "@/lib/download.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";
import {
  buildSubmittedItems,
  CarouselThumbRef,
  CarouselTrackRef,
  initialModel,
  LightboxTrackRef,
  PortalEventMessage,
  PortalEventPageDef,
  ScrollTrackCommand,
} from "./PortalEvent.def.ts";
import { EventDetailFragment, NotInEventFragment } from "./PortalEventDetail.ts";
import { PortalShell, PortalSignIn } from "./PortalPage.ts";

const StartPortalDownload = Command.make(
  "portal/DownloadContactSheet",
  {
    args: {
      url: Schema.String,
      filename: Schema.String,
    },
  },
  ({ url, filename }) =>
    Effect.sync(() => {
      triggerFileDownload(url, filename);
    }).pipe(Effect.as(Component.noop)),
);

const PortalEventPageInner = PortalEventPageDef.make({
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
            ref: CarouselTrackRef,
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
          ref: LightboxTrackRef,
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
          ref: LightboxTrackRef,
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
    SettledLightboxClose: ($) => ($.model.inspectingId === null ? $.evolve({ renderedId: null }) : $.model),
    ClickedDownloadContactSheet: ($, { sheetId }) =>
      $.run(
        GetLiveContactSheetDownload.make({ id: sheetId }).pipe(
          Command.match({
            onSuccess: ({ url, filename }) => PortalEventMessage.ReadyContactSheetDownload({ url, filename }),
            onFailure: () => PortalEventMessage.FailedDownloadContactSheet(),
          }),
        ),
      ),
    ReadyContactSheetDownload: ($, { url, filename }) => $.run(StartPortalDownload.make({ url, filename })),
    FailedDownloadContactSheet: ($) => $.run(toastError(m.portal_contact_sheet_download_failed())),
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
        children: NotInEventFragment(h, comp),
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
      children: EventDetailFragment(h, {
        competition: comp,
        participant: participant.value,
        topics: topics.value,
        ballots: ballots.value,
        contactSheets: AsyncResult.isSuccess(h.queries.contactSheets) ? h.queries.contactSheets.value : [],
        downloadingSheet: h.isRunning(GetLiveContactSheetDownload),
        now: new Date(h.reads.now),
        model,
      }),
    });
  },
});

export const PortalEventPage = PortalEventPageInner.pipe(
  Component.provide(Layer.mergeAll(BallotsLayer, LiveContactSheetsLayer)),
);
