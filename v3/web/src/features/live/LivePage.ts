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
import { Popover } from "effect/ui/kit";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { type Ballot, BallotsLayer, BallotsQuery } from "@/api/ballots.ts";
import { participantCaller } from "@/api/caller.ts";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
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
import { FormError } from "@/components/FormError.ts";
import { IconArrowBackUp, IconChevronDown, IconPencil } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { fullName } from "@/lib/names.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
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
    tickNow: Date.now(),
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
      pollMs !== false
        ? Subscription.make("live-topics-poll", pollMs, (ms) =>
            Stream.tick(`${ms} millis`).pipe(Stream.as(LivePageMessage.RequestedRefreshTopics())),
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
          h.main.class("mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-2 pb-8 sm:px-5").children(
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

const StartOverSheet = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly participant: LiveParticipant;
    readonly open: boolean;
    readonly pending: boolean;
    readonly error: ApiError | null;
    readonly onOpenChange: (open: boolean) => M;
    readonly onConfirm: M;
  },
) => {
  const { competition, participant, open, pending, error } = opts;
  const numbered = competition.reference_mode === "typed" || participant.added_in_advance;

  return SheetView(h, {
    key: "live-start-over-sheet",
    open,
    onOpenChange: opts.onOpenChange,
    title: m.live_start_over_title(),
    description: numbered
      ? m.live_start_over_body_number({ number: formatReference(competition, participant.reference) })
      : m.live_start_over_body(),
    children: h.div.class("flex flex-col gap-2").children(
      FormError(
        h,
        error
          ? errorText(
              error,
              {
                EntryLocked: m.live_start_over_refused_locked(),
                RegistrationClosed: m.live_entry_refused_closed(),
              },
              m.live_start_over_failed(),
            )
          : null,
      ),
      h.div.class("grid grid-cols-2 gap-3").children(
        h.button
          .attr("type", "button")
          .attr("data-slot", "drawer-close")
          .class("h-12 rounded-full bg-transparent text-base")
          .on("click", opts.onOpenChange(false))
          .children(m.live_start_over_keep()),
        UiButton(h, {
          variant: "destructive",
          class: "h-12 rounded-full text-base",
          pending,
          onClick: opts.onConfirm,
          children: pending ? m.live_start_over_removing() : m.live_start_over_remove(),
        }),
      ),
    ),
  });
};

const EventMenu = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly participant: LiveParticipant;
    readonly groups: string;
    readonly open: boolean;
    readonly startOver: "open" | "ask-crew" | "hidden";
    readonly onOpenChange: (open: boolean) => M;
    readonly onEdit: M;
    readonly onStartOver: M;
  },
) => {
  const { competition, participant, groups, open, startOver } = opts;
  const displayName = fullName(participant);

  return Popover(h, {
    key: "live-event-menu",
    props: { open, align: "end", sideOffset: 6 },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.style({ display: "contents" }).children(
        popover
          .trigger({
            element: h.button
              .attr("data-slot", "popover-trigger")
              .class(
                "flex h-9 min-w-0 items-center gap-1 rounded-full bg-card ps-3.5 pe-2.5 text-sm font-medium transition-[scale,background-color] duration-100 ease-out hover:bg-card/70 active:scale-[0.97] motion-reduce:active:scale-100",
              ),
          })
          .children(
            h.span.class("truncate").children(competition.name),
            IconChevronDown(h, { size: 16, class: "shrink-0 text-muted-foreground" }),
          ),
        popover
          .portal(h.div)
          ?.children(
            popover
              .positioner(
                h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
              )
              .children(
                popover
                  .popup(
                    h.div
                      .attr("data-slot", "popover-content")
                      .class("flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4"),
                  )
                  .children(
                    h.div
                      .class("flex flex-col gap-0.5")
                      .children(
                        popover
                          .title(
                            h.h2
                              .attr("data-slot", "popover-title")
                              .class("leading-tight font-semibold text-balance wrap-anywhere"),
                          )
                          .children(competition.name),
                        h.span
                          .class("text-sm text-muted-foreground wrap-anywhere")
                          .children(competition.organization_name),
                      ),
                    h.div
                      .class("flex flex-col gap-0.5 border-t border-border pt-3 text-sm")
                      .children(
                        h.span.class("text-xs text-muted-foreground").children(m.live_entered_as()),
                        h.span.class("truncate font-medium").children(displayName || participant.email),
                        displayName ? h.span.class("truncate text-muted-foreground").children(participant.email) : null,
                        groups ? h.span.class("truncate text-muted-foreground").children(groups) : null,
                        h.div
                          .class(`mt-2 grid gap-2 ${startOver === "open" ? "grid-cols-2" : ""}`)
                          .children(
                            popover
                              .close(
                                h.button
                                  .attr("data-slot", "popover-close")
                                  .attr("aria-haspopup", "dialog")
                                  .class(
                                    "relative flex h-8 items-center justify-center gap-1.5 rounded-full px-2 font-medium whitespace-nowrap transition-[scale,background-color] duration-100 ease-out before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] hover:bg-muted active:scale-[0.97] motion-reduce:active:scale-100",
                                  )
                                  .on("click", opts.onEdit),
                              )
                              .children(IconPencil(h, { size: 15 }), m.live_entry_edit()),
                            startOver === "open"
                              ? popover
                                  .close(
                                    h.button
                                      .attr("data-slot", "popover-close")
                                      .attr("aria-haspopup", "dialog")
                                      .class(
                                        "relative flex h-8 items-center justify-center gap-1.5 rounded-full px-2 whitespace-nowrap text-muted-foreground transition-[scale,background-color] duration-100 ease-out before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] hover:bg-muted active:scale-[0.97] motion-reduce:active:scale-100",
                                      )
                                      .on("click", opts.onStartOver),
                                  )
                                  .children(IconArrowBackUp(h, { size: 15 }), m.live_start_over())
                              : null,
                          ),
                        startOver === "ask-crew"
                          ? h.span.class("pt-1 text-muted-foreground").children(m.live_start_over_ask_crew())
                          : null,
                      ),
                    h.div
                      .class("flex items-center justify-between gap-3 border-t border-border pt-3")
                      .children(
                        h.span.class("text-sm font-medium").children(m.live_language()),
                        LanguageSelect(h, { key: "live-menu-language", props: {} }),
                      ),
                  ),
              ),
          ),
      ),
  });
};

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
    },
  });
};

const LiveBallots = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly ballots: ReadonlyArray<Ballot>;
    readonly now: Date;
  },
) => {
  const open = opts.ballots.filter((ballot) => roundState(ballot, opts.now) === "Open");

  if (open.length === 0) {
    return null;
  }

  return h.section.class("flex flex-col gap-1 pt-2").children(
    h.h2.class("px-1 text-sm font-medium text-muted-foreground").children(m.live_voting_open()),
    h.ul.class("flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card").children(
      ...open.map((ballot) =>
        h.li
          .key(ballot.id)
          .class("flex min-h-15 items-center gap-3 px-4 py-2.5")
          .children(
            h.span.class("min-w-0 flex-1 font-medium wrap-anywhere").children(ballot.round_name),
            h.a
              .attr("href", AppRoute.EventVote.href({ params: { slug: opts.competition.slug, ballotId: ballot.id } }))
              .class("flex h-10 items-center rounded-full border border-border px-4 text-sm font-medium")
              .children(ballot.submitted_at ? m.live_see_votes() : m.live_vote()),
          ),
      ),
    ),
  );
};
