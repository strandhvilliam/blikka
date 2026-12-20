import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { BallotsLayer, BallotsQuery } from "@/api/ballots.ts";
import { participantCaller } from "@/api/caller.ts";
import { ApiError, trustedJson } from "@/api/client.ts";
import {
  type LiveCompetition,
  LiveCompetitionQuery,
  type LiveParticipant,
  LiveTopicsQuery,
  LiveTopicsTag,
  MyParticipantQuery,
  RemoveEntry,
} from "@/api/live.ts";
import type { SessionUser } from "@/api/session.ts";
import { UploadsLayer } from "@/api/uploads.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { fullName } from "@/lib/names.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference } from "@/lib/reference.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { AppNavigation } from "@/routes/routes.ts";
import { EntrySheet } from "./EntrySheet.ts";
import { forgetEntry } from "./EntryStepFrame.ts";
import { Finished } from "./Finished.ts";
import { Big, countdownLeft, countdownSubscription, refetchAtSubscription, Time } from "./LiveCountdown.ts";
import { Focus, UploadSheet } from "./LiveFocus.ts";
import {
  clockTime,
  countdown,
  type LiveView,
  liveView,
  type NumberedTopic,
  topicsPollInterval,
} from "./LivePage.logic.ts";
import { EventMenu, LiveBallots, StartOverSheet } from "./LivePageViews.ts";
import { Roll } from "./LiveRoll.ts";

class InvalidateLiveTopics extends Command.Service<InvalidateLiveTopics>()("live/InvalidateTopics", {
  args: {},
  success: Schema.Void,
  invalidates: () => [LiveTopicsTag],
}) {
  static readonly layer = this.toLayer(() => Effect.void);
}

const ForgetEntryCommand = Command.make(
  "LiveForgetEntry",
  { args: { competitionId: Schema.String } },
  ({ competitionId }) =>
    Effect.sync(() => {
      forgetEntry(competitionId);

      return Component.noop;
    }),
);

const LivePageMessage = UiSchema.TaggedEnum({
  ParticipantMissing: {},
  SetMenuOpen: { open: Schema.Boolean },
  SetEditing: { open: Schema.Boolean },
  SetStartingOver: { open: Schema.Boolean },
  ConfirmedStartOver: {},
  StartOverSucceeded: { competitionId: Schema.String },
  StartOverFailed: { error: trustedJson<ApiError>() },
  OpenedUploadSheet: { topic: trustedJson<NumberedTopic>() },
  UploadSheetOpenChanged: { open: Schema.Boolean },
  FocusUploadActivityChanged: { active: Schema.Boolean },
  FocusUploadCompleted: {},
  RequestedRefreshTopics: {},
  WaitingTicked: { nowMs: Schema.Number },
});

const LivePageInner = Html.component({
  name: "LivePage",
  props: Schema.Struct({
    slug: Schema.String,
    session: trustedJson<SessionUser | null>(),
  }),
  model: Schema.Struct({
    menuOpen: Schema.Boolean,
    editing: Schema.Boolean,
    startingOver: Schema.Boolean,
    startOverError: Schema.NullOr(trustedJson<ApiError>()),
    uploadSheet: Schema.NullOr(
      Schema.Struct({
        topic: trustedJson<NumberedTopic>(),
        open: Schema.Boolean,
      }),
    ),
    focusUploading: Schema.Boolean,
    tickNow: Schema.Number,
  }),
  message: LivePageMessage,
  reads: { now: NowShared },
  queries: {
    competition: {
      query: LiveCompetitionQuery,
      args: ({ props }) => ({ slug: props.slug }),
    },
    participant: {
      query: MyParticipantQuery,
      args: ({ queries, props }) =>
        AsyncResult.isSuccess(queries.competition)
          ? { competitionId: queries.competition.value.id, signedIn: props.session !== null }
          : undefined,
    },
    topics: {
      query: LiveTopicsQuery,
      args: ({ queries }) =>
        AsyncResult.isSuccess(queries.participant) && queries.participant.value !== null
          ? { participantId: queries.participant.value.id }
          : undefined,
    },
    ballots: {
      query: BallotsQuery,
      args: ({ queries }) =>
        AsyncResult.isSuccess(queries.competition) &&
        AsyncResult.isSuccess(queries.participant) &&
        queries.participant.value !== null
          ? {
              caller: participantCaller(queries.competition.value.id),
              competitionId: queries.competition.value.id,
            }
          : undefined,
    },
  },
}).make({
  init: () => ({
    menuOpen: false,
    editing: false,
    startingOver: false,
    startOverError: null,
    uploadSheet: null,
    focusUploading: false,
    tickNow: 0,
  }),
  head: ({ queries }) => [
    Head.title(AsyncResult.isSuccess(queries.competition) ? `${queries.competition.value.name} · Blikka` : "Blikka"),
  ],
  subscriptions: ({ model, props, queries }) => {
    const missingParticipant = AsyncResult.isSuccess(queries.participant) && queries.participant.value === null;

    const ready =
      !missingParticipant && AsyncResult.isSuccess(queries.competition) && AsyncResult.isSuccess(queries.topics);

    const competition = ready ? queries.competition.value : null;
    const topics = ready ? queries.topics.value : null;
    const now = new Date(Math.max(Date.now(), model.tickNow));
    const pollMs = competition && topics ? topicsPollInterval(topics, competition, now) : false;
    const view = competition && topics ? liveView(topics, competition, now) : null;

    return [
      missingParticipant
        ? Subscription.make("redirect-welcome", props.slug, () => Stream.make(LivePageMessage.ParticipantMissing()))
        : false,
      !model.focusUploading && pollMs !== false
        ? Subscription.make("live-topics-poll", pollMs, (ms) =>
            Stream.tick(`${ms} millis`).pipe(Stream.drop(1), Stream.as(LivePageMessage.RequestedRefreshTopics())),
          )
        : false,
      competition?.closes_at
        ? refetchAtSubscription("live-competition-closes", competition.closes_at, () =>
            LivePageMessage.RequestedRefreshTopics(),
          )
        : false,
      view && view.state === "waiting" && view.startsAt
        ? countdownSubscription("live-waiting-starts", view.startsAt, {
            onTick: (nowMs) => LivePageMessage.WaitingTicked({ nowMs }),
            onDue: () => LivePageMessage.RequestedRefreshTopics(),
          })
        : false,
    ];
  },
  update: {
    ParticipantMissing: ($) =>
      $.run(AppNavigation.EventWelcome.replace({ params: { slug: $.props.slug }, search: {} }).pipe(Command.asNoop)),
    SetMenuOpen: ($, { open }) => $.evolve({ menuOpen: open }),
    SetEditing: ($, { open }) => $.evolve({ editing: open, menuOpen: open ? false : $.model.menuOpen }),
    SetStartingOver: ($, { open }) =>
      $.evolve({
        startingOver: open,
        startOverError: open ? null : $.model.startOverError,
        menuOpen: open ? false : $.model.menuOpen,
      }),
    ConfirmedStartOver: ($) => {
      if (
        !AsyncResult.isSuccess($.queries.competition) ||
        !AsyncResult.isSuccess($.queries.participant) ||
        $.queries.participant.value === null
      ) {
        return $.model;
      }

      const competition = $.queries.competition.value;
      const participant = $.queries.participant.value;

      return $.evolve({ startOverError: null }).run(
        RemoveEntry.make({ competitionId: competition.id, participantId: participant.id }).pipe(
          Command.match({
            onSuccess: () => LivePageMessage.StartOverSucceeded({ competitionId: competition.id }),
            onFailure: (error) => LivePageMessage.StartOverFailed({ error }),
          }),
        ),
      );
    },
    StartOverSucceeded: ($, { competitionId }) =>
      $.evolve({ startingOver: false, startOverError: null }).run(
        ForgetEntryCommand.make({ competitionId }),
        AppNavigation.EventWelcome.replace({ params: { slug: $.props.slug }, search: {} }).pipe(Command.asNoop),
      ),
    StartOverFailed: ($, { error }) => $.evolve({ startOverError: error }),
    OpenedUploadSheet: ($, { topic }) => $.evolve({ uploadSheet: { topic, open: true } }),
    UploadSheetOpenChanged: ($, { open }) =>
      $.model.uploadSheet ? $.evolve({ uploadSheet: { ...$.model.uploadSheet, open } }) : $.model,
    FocusUploadActivityChanged: ($, { active }) => $.evolve({ focusUploading: active }),
    FocusUploadCompleted: ($) =>
      $.evolve({ focusUploading: false }).run(InvalidateLiveTopics.make({}).pipe(Command.asNoop)),
    RequestedRefreshTopics: ($) => $.run(InvalidateLiveTopics.make({}).pipe(Command.asNoop)),
    WaitingTicked: ($, { nowMs }) => $.evolve({ tickNow: nowMs }),
  },
  view: (h, model) =>
    AsyncResult.match(h.queries.competition, {
      onInitial: () => RoutePending(h),
      onFailure: ({ cause }) => {
        const failure = Option.getOrUndefined(Cause.findErrorOption(cause));

        return failure && failure.status === 404 ? RouteNotFound(h) : RouteError(h);
      },
      onSuccess: ({ value: competition }) => {
        const participantResult = h.queries.participant;

        if (!AsyncResult.isSuccess(participantResult)) {
          return AsyncResult.isFailure(participantResult) ? RouteError(h) : RoutePending(h);
        }

        const participant = participantResult.value;

        if (participant === null) {
          return RoutePending(h);
        }

        const topicsResult = h.queries.topics;
        const ballotsResult = h.queries.ballots;

        if (!AsyncResult.isSuccess(topicsResult)) {
          return AsyncResult.isFailure(topicsResult) ? RouteError(h) : RoutePending(h);
        }

        const topics = topicsResult.value;
        const ballots = AsyncResult.isSuccess(ballotsResult) ? ballotsResult.value : [];
        const nowMs = Math.max(h.reads.now, model.tickNow);
        const now = new Date(nowMs);
        const view = liveView(topics, competition, now);
        const uploaded = topics.some((topic) => topic.status === "done");
        const closed = Boolean(competition.closes_at && new Date(competition.closes_at) <= now);
        const name = fullName(participant) || participant.email;

        const inClass = competition.classes.find((c) => c.id === participant.class_id);
        const division = competition.divisions.find((d) => d.id === participant.division_id);
        const groupParts: Array<string> = [];

        if (inClass?.name) {
          groupParts.push(inClass.name);
        }

        if (division?.name) {
          groupParts.push(division.name);
        }

        const groups = groupParts.join(" · ");
        const startOverState = closed || participant.added_in_advance ? "hidden" : uploaded ? "ask-crew" : "open";
        const numbered = competition.reference_mode === "typed" || participant.added_in_advance;

        return h.div.class("flex min-h-svh flex-col bg-muted").children(
          h.main
            .class(
              "mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] pb-8 sm:px-5",
            )
            .children(
              h.div.class("flex items-center justify-between gap-4").children(
                Wordmark(h),
                EventMenu(h, {
                  competition,
                  participant,
                  groups,
                  open: model.menuOpen,
                  startOver: startOverState,
                  onOpenChange: (open) => LivePageMessage.SetMenuOpen({ open }),
                  onEdit: LivePageMessage.SetEditing({ open: true }),
                  onStartOver: LivePageMessage.SetStartingOver({ open: true }),
                }),
              ),
              h.h1.class("sr-only").children(competition.name),
              numbered
                ? h.div
                    .class(
                      "-mb-2 inline-flex h-7 items-center self-start overflow-hidden rounded-md border border-foreground/15 font-mono leading-none tabular-nums",
                    )
                    .children(
                      h.span
                        .attr("aria-hidden", "true")
                        .class(
                          "flex h-full items-center border-r border-foreground/15 bg-foreground/[0.04] px-2 text-[0.6875rem] tracking-wider text-muted-foreground uppercase",
                        )
                        .children(m.live_number_short()),
                      h.span
                        .class("px-2.5 text-sm font-semibold")
                        .children(
                          h.span.class("sr-only").children(`${m.live_your_number()} `),
                          formatReference(competition, participant.reference),
                        ),
                    )
                : null,
              view.state === "finished"
                ? Finished(h, { view, competition, participant, ballots, now })
                : [
                    DayView(h, { view, competition, participant, name, nowMs }),
                    LiveBallots(h, { competition, ballots, now }),
                  ],
            ),
          EntrySheet(h, {
            key: `entry-sheet-${participant.id}`,
            props: { competition, participant, uploaded, open: model.editing },
            onEmit: {
              OpenChanged: ({ open }) => LivePageMessage.SetEditing({ open }),
            },
          }),
          StartOverSheet(h, {
            competition,
            participant,
            open: model.startingOver,
            pending: h.isRunning(RemoveEntry),
            error: model.startOverError,
            onOpenChange: (open) => LivePageMessage.SetStartingOver({ open }),
            onConfirm: LivePageMessage.ConfirmedStartOver(),
          }),
          model.uploadSheet
            ? UploadSheet(h, {
                key: `upload-sheet-${model.uploadSheet.topic.id}`,
                props: {
                  topic: model.uploadSheet.topic,
                  open: model.uploadSheet.open,
                  participantId: participant.id,
                },
                onEmit: {
                  OpenChanged: ({ open }) => LivePageMessage.UploadSheetOpenChanged({ open }),
                },
              })
            : null,
        );
      },
    }),
});

export const LivePage = LivePageInner.pipe(
  Component.provide(Layer.mergeAll(InvalidateLiveTopics.layer, UploadsLayer, BallotsLayer)),
);

const DayView = (
  h: Html.H<typeof LivePageMessage.Type>,
  opts: {
    readonly view: Exclude<LiveView, { state: "finished" }>;
    readonly competition: LiveCompetition;
    readonly participant: LiveParticipant;
    readonly name: string;
    readonly nowMs: number;
  },
) => {
  const { view, competition, participant, name, nowMs } = opts;
  const now = new Date(nowMs);
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });

  if (view.state === "waiting") {
    const startsLeft = view.startsAt ? countdownLeft(view.startsAt, nowMs) : null;

    return h.section
      .class("grain-card flex flex-col items-center gap-2 rounded-3xl px-5 py-8 text-center [corner-shape:squircle]")
      .children(
        view.startsAt
          ? startsLeft !== null
            ? [
                h.span
                  .class("text-sm text-muted-foreground")
                  .children(`${m.live_starts()} `, Time(h, { at: view.startsAt, children: at(view.startsAt) })),
                Big(h, countdown(startsLeft)),
              ]
            : [h.span.class("text-sm text-muted-foreground").children(m.live_starts()), Big(h, at(view.startsAt))]
          : h.h2.class("text-[1.75rem] leading-tight font-semibold tracking-tight").children(m.live_starts_later()),
        h.p
          .class("text-sm text-balance text-muted-foreground")
          .children(`${m.live_topics({ count: view.total })} · ${m.live_show_up()}`),
      );
  }

  if (view.state === "roll") {
    return Roll(h, {
      key: `roll-${participant.id}`,
      props: { view, competition, participantId: participant.id, name, nowMs },
      onEmit: {
        RequestedRefreshTopics: () => LivePageMessage.RequestedRefreshTopics(),
      },
    });
  }

  return Focus(h, {
    key: view.current.id,
    props: { view, competition, participantId: participant.id, nowMs },
    onEmit: {
      RequestedUpload: ({ topic }) => LivePageMessage.OpenedUploadSheet({ topic }),
      RequestedRefreshTopics: () => LivePageMessage.RequestedRefreshTopics(),
      UploadActivityChanged: ({ active }) => LivePageMessage.FocusUploadActivityChanged({ active }),
      UploadCompleted: () => LivePageMessage.FocusUploadCompleted(),
    },
  });
};
