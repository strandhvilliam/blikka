import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import { Menu } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { type Juror, jurorLink, JurorsQuery, RenewJurorLink, RevokeJuror } from "@/api/jurors.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { CompetitionSubmissionsPreviewQuery } from "@/api/participants.ts";
import {
  CloseRound,
  CreateRoundsBatch,
  DeleteRound,
  OpenRound,
  ReopenRound,
  type Round,
  RoundsQuery,
} from "@/api/rounds.ts";
import { type Topic, TopicsQuery } from "@/api/topics.ts";
import { ActionsMenuView, type ActionMenuItem } from "@/components/ActionsMenu.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { Count } from "@/components/EmptyState.ts";
import {
  IconAdjustmentsHorizontal,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconPlus,
  type IconRenderer,
  IconSparkles,
  IconUserPlus,
  IconUsers,
} from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RoundStateBadge } from "@/components/RoundStateBadge.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { copyWithToast, toastError, toastSuccess } from "@/components/ui/toast.ts";
import { formatRelative, plural } from "@/lib/format.ts";
import { NowShared } from "@/lib/now.ts";
import { describeShortlist, roundState, scopeSummary } from "@/lib/rounds.ts";
import { AppRoute } from "@/routes/routes.ts";
import { InviteJurorDialog, type JurorDialogMode } from "./InviteJurorDialog.ts";
import {
  jurorInitials,
  progressBucketCount,
  progressFilledBuckets,
  resolveJudgingWorkspace,
  uncoveredTopics,
} from "./judging.logic.ts";
import { PeerVoteContactSheet } from "./PeerVoteContactSheet.ts";
import { type RoundDialogMode, RoundFormDialog } from "./RoundFormDialog.ts";
import { RoundJurorAssignPopover } from "./RoundJurorAssignPopover.ts";
import { RoundWorkspace } from "./RoundPage.ts";
import { RoundsEmptyStarter } from "./RoundsEmptyStarter.ts";

type ConfirmTarget =
  | { readonly kind: "delete-round"; readonly round: Round }
  | { readonly kind: "revoke-juror"; readonly juror: Juror };

const JudgingPageModel = Schema.Struct({
  selectedRoundId: Schema.NullOr(Schema.String),
  roundDialog: trustedJson<RoundDialogMode>(),
  jurorDialog: trustedJson<JurorDialogMode>(),
  newMenuOpen: Schema.Boolean,
  openMenuId: Schema.NullOr(Schema.String),
  confirm: Schema.NullOr(trustedJson<ConfirmTarget>()),
  confirmError: Schema.NullOr(Schema.String),
});

const JudgingPageMessage = UiSchema.TaggedEnum({
  SelectRound: { roundId: Schema.NullOr(Schema.String) },
  SetNewMenuOpen: { open: Schema.Boolean },
  PickNewMenu: { action: Schema.String },
  OpenRoundDialog: { mode: trustedJson<RoundDialogMode>() },
  CloseRoundDialog: {},
  OpenJurorDialog: { mode: trustedJson<JurorDialogMode>() },
  CloseJurorDialog: {},
  SetOpenMenu: { id: Schema.NullOr(Schema.String) },
  CreateTopicRoundsBatch: {},
  ToastSuccess: { message: Schema.String },
  ToastError: { message: Schema.String },
  QuickOpenRound: { round: trustedJson<Round>() },
  QuickCloseRound: { round: trustedJson<Round>() },
  QuickReopenRound: { round: trustedJson<Round>() },
  RenewLink: { juror: trustedJson<Juror>() },
  RenewSucceeded: { name: Schema.String, token: Schema.String },
  AskConfirm: { target: trustedJson<ConfirmTarget>() },
  SetConfirmOpen: { open: Schema.Boolean },
  RunConfirm: {},
  ConfirmSucceeded: { message: Schema.String },
  ConfirmFailed: { message: Schema.String },
  PickRoundMenu: { round: trustedJson<Round>(), action: Schema.String },
  PickJurorMenu: { juror: trustedJson<Juror>(), action: Schema.String },
  RoundSaved: { round: trustedJson<Round>() },
});

const PeerRoundSwitcher = <M>(
  h: Html.H<M>,
  opts: {
    readonly rounds: ReadonlyArray<Round>;
    readonly activeRoundId: string;
    readonly now: Date;
    readonly onSelect: (roundId: string) => M;
  },
) =>
  h.div
    .attr("role", "tablist")
    .attr("aria-label", "Voting rounds")
    .class("inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/45 p-1")
    .children(
      ...opts.rounds.map((round) => {
        const active = round.id === opts.activeRoundId;
        const state = roundState(round, opts.now);

        const dotClass = Match.value(state).pipe(
          Match.when("Open", () => "bg-safelight"),
          Match.when("Draft", () => "border border-muted-foreground/60 bg-transparent"),
          Match.when("Closed", () => "bg-muted-foreground/40"),
          Match.exhaustive,
        );

        const dot = h.span.attr("aria-hidden", "true").class(`size-1.5 shrink-0 rounded-full ${dotClass}`);

        return h.button
          .key(round.id)
          .attr("type", "button")
          .attr("role", "tab")
          .attr("aria-selected", active ? "true" : "false")
          .on("click", () => opts.onSelect(round.id))
          .class(
            `inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-transform duration-150 ease-out motion-safe:active:scale-[0.98] ${
              active ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
            }`,
          )
          .children(
            state === "Open" ? dot.attr("data-live", "") : dot,
            h.span.class("max-w-64 truncate").children(round.name),
          );
      }),
    );

const SegmentedProgress = <M>(h: Html.H<M>, done: number, total: number) => {
  const count = progressBucketCount(total, 10);

  if (count === 0) {
    return null;
  }

  const filled = progressFilledBuckets(done, total, 10);
  const complete = done >= total && total > 0;
  const fillClass = complete ? "bg-leaf" : "bg-foreground";

  return h.ol
    .attr("aria-hidden", "true")
    .class("flex w-16 shrink-0 items-center gap-0.5")
    .children(
      ...Array.from({ length: count }, (_, index) =>
        h.li.key(`seg-${index}`).class(`h-1 flex-1 rounded-full ${index < filled ? fillClass : "bg-foreground/12"}`),
      ),
    );
};

const openRoundCommand = (competitionId: string, round: Round) =>
  OpenRound.make({
    competitionId,
    roundId: round.id,
    closesAt: round.closes_at,
  }).pipe(
    Command.match({
      onSuccess: (updated) => JudgingPageMessage.ToastSuccess({ message: `Opened "${updated.name}"` }),
      onFailure: (cause) =>
        JudgingPageMessage.ToastError({
          message: errorText(
            cause,
            { RoundHasNoEntries: "No submissions are in this round yet." },
            "Could not open round.",
          ),
        }),
    }),
  );

const closeRoundCommand = (competitionId: string, round: Round) =>
  CloseRound.make({ competitionId, roundId: round.id }).pipe(
    Command.match({
      onSuccess: (updated) => JudgingPageMessage.ToastSuccess({ message: `Closed "${updated.name}"` }),
      onFailure: (cause) => JudgingPageMessage.ToastError({ message: errorText(cause, {}, "Could not close round.") }),
    }),
  );

const reopenRoundCommand = (competitionId: string, round: Round) =>
  ReopenRound.make({ competitionId, roundId: round.id, closesAt: undefined }).pipe(
    Command.match({
      onSuccess: (updated) => JudgingPageMessage.ToastSuccess({ message: `Reopened "${updated.name}"` }),
      onFailure: (cause) => JudgingPageMessage.ToastError({ message: errorText(cause, {}, "Could not reopen round.") }),
    }),
  );

const renewJurorCommand = (competitionId: string, juror: Juror) =>
  RenewJurorLink.make({ competitionId, jurorId: juror.id }).pipe(
    Command.match({
      onSuccess: ({ juror: updated, token }) => JudgingPageMessage.RenewSucceeded({ name: updated.name, token }),
      onFailure: (cause) =>
        JudgingPageMessage.ToastError({ message: errorText(cause, {}, "Could not generate a new link.") }),
    }),
  );

const createTopicBatchCommand = (
  competitionId: string,
  topics: ReadonlyArray<{ readonly id: string; readonly name: string; readonly position: number }>,
) =>
  CreateRoundsBatch.make({
    competitionId,
    rounds: topics.map((topic) => ({
      name: `${topic.position}. ${topic.name}`,
      voters: "jury" as const,
      scope: "topic" as const,
      topic_id: topic.id,
      shortlist_size: 3,
      ranking: "ranked" as const,
    })),
  }).pipe(
    Command.match({
      onSuccess: ({ items }) =>
        JudgingPageMessage.ToastSuccess({ message: `Created ${plural(items.length, "topic round")}` }),
      onFailure: (cause) =>
        JudgingPageMessage.ToastError({ message: errorText(cause, {}, "Could not create topic rounds.") }),
    }),
  );

export const JudgingPage = Html.component({
  name: "JudgingPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.String,
    eventSlug: Schema.String,
  }),
  model: JudgingPageModel,
  message: JudgingPageMessage,
  reads: {
    now: NowShared,
  },
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    rounds: {
      query: RoundsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    jurors: {
      query: JurorsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    classes: {
      query: ClassesQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    divisions: {
      query: DivisionsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    submissionsPreview: {
      query: CompetitionSubmissionsPreviewQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: () => ({
    selectedRoundId: null,
    roundDialog: { kind: "closed" },
    jurorDialog: { kind: "closed" },
    newMenuOpen: false,
    openMenuId: null,
    confirm: null,
    confirmError: null,
  }),
  head: ({ queries }) => [
    Head.title(
      AsyncResult.isSuccess(queries.competition)
        ? `Judging · ${queries.competition.value.name} · Blikka`
        : "Judging · Blikka",
    ),
  ],
  update: {
    SelectRound: ($, { roundId }) => $.evolve({ selectedRoundId: roundId }),
    SetNewMenuOpen: ($, { open }) => $.evolve({ newMenuOpen: open }),
    PickNewMenu: ($, { action }) => {
      const closed = $.evolve({ newMenuOpen: false });

      if (action === "jury") {
        return closed.evolve({ roundDialog: { kind: "create", defaultVoters: "jury" } });
      }

      if (action === "peer") {
        return closed.evolve({ roundDialog: { kind: "create", defaultVoters: "participants" } });
      }

      if (action === "batch-topics") {
        const topics = AsyncResult.isSuccess($.queries.topics) ? $.queries.topics.value : [];
        const rounds = AsyncResult.isSuccess($.queries.rounds) ? $.queries.rounds.value : [];
        const missing = uncoveredTopics(topics, rounds);

        if (missing.length === 0) {
          return closed;
        }

        return closed.run(createTopicBatchCommand($.props.competitionId, missing));
      }

      return closed;
    },
    OpenRoundDialog: ($, { mode }) => $.evolve({ roundDialog: mode, openMenuId: null, newMenuOpen: false }),
    CloseRoundDialog: ($) => $.evolve({ roundDialog: { kind: "closed" } }),
    OpenJurorDialog: ($, { mode }) => $.evolve({ jurorDialog: mode, openMenuId: null, newMenuOpen: false }),
    CloseJurorDialog: ($) => $.evolve({ jurorDialog: { kind: "closed" } }),
    SetOpenMenu: ($, { id }) => $.evolve({ openMenuId: id }),
    CreateTopicRoundsBatch: ($) => {
      const topics = AsyncResult.isSuccess($.queries.topics) ? $.queries.topics.value : [];
      const rounds = AsyncResult.isSuccess($.queries.rounds) ? $.queries.rounds.value : [];
      const missing = uncoveredTopics(topics, rounds);

      if (missing.length === 0) {
        return $.model;
      }

      return $.evolve({ newMenuOpen: false }).run(createTopicBatchCommand($.props.competitionId, missing));
    },
    ToastSuccess: ($, { message }) => $.evolve({}).run(toastSuccess(message)),
    ToastError: ($, { message }) => $.evolve({}).run(toastError(message)),
    QuickOpenRound: ($, { round }) => $.evolve({}).run(openRoundCommand($.props.competitionId, round)),
    QuickCloseRound: ($, { round }) => $.evolve({}).run(closeRoundCommand($.props.competitionId, round)),
    QuickReopenRound: ($, { round }) => $.evolve({}).run(reopenRoundCommand($.props.competitionId, round)),
    RenewLink: ($, { juror }) => $.evolve({}).run(renewJurorCommand($.props.competitionId, juror)),
    RenewSucceeded: ($, { name, token }) =>
      $.evolve({}).run(copyWithToast(jurorLink(token), `New link copied for ${name}`)),
    AskConfirm: ($, { target }) => $.evolve({ confirm: target, confirmError: null, openMenuId: null }),
    SetConfirmOpen: ($, { open }) => (open ? $.model : $.evolve({ confirm: null, confirmError: null })),
    RunConfirm: ($) => {
      const target = $.model.confirm;

      if (!target) {
        return $.model;
      }

      if (target.kind === "delete-round") {
        return $.evolve({ confirmError: null }).run(
          DeleteRound.make({ competitionId: $.props.competitionId, roundId: target.round.id }).pipe(
            Command.match({
              onSuccess: () => JudgingPageMessage.ConfirmSucceeded({ message: `Deleted "${target.round.name}"` }),
              onFailure: (cause) =>
                JudgingPageMessage.ConfirmFailed({ message: errorText(cause, {}, "Could not delete round.") }),
            }),
          ),
        );
      }

      return $.evolve({ confirmError: null }).run(
        RevokeJuror.make({ competitionId: $.props.competitionId, jurorId: target.juror.id }).pipe(
          Command.match({
            onSuccess: () => JudgingPageMessage.ConfirmSucceeded({ message: `Removed ${target.juror.name}` }),
            onFailure: (cause) =>
              JudgingPageMessage.ConfirmFailed({ message: errorText(cause, {}, "Could not remove judge.") }),
          }),
        ),
      );
    },
    ConfirmSucceeded: ($, { message }) => $.evolve({ confirm: null, confirmError: null }).run(toastSuccess(message)),
    ConfirmFailed: ($, { message }) => $.evolve({ confirmError: message }),
    PickRoundMenu: ($, { round, action }) => {
      const closed = $.evolve({ openMenuId: null });

      return Match.value(action).pipe(
        Match.when("edit", () => closed.evolve({ roundDialog: { kind: "edit", round } })),
        Match.when("open", () => closed.run(openRoundCommand($.props.competitionId, round))),
        Match.when("close", () => closed.run(closeRoundCommand($.props.competitionId, round))),
        Match.when("reopen", () => closed.run(reopenRoundCommand($.props.competitionId, round))),
        Match.when("delete", () => closed.evolve({ confirm: { kind: "delete-round", round }, confirmError: null })),
        Match.orElse(() => closed),
      );
    },
    PickJurorMenu: ($, { juror, action }) => {
      const closed = $.evolve({ openMenuId: null });

      return Match.value(action).pipe(
        Match.when("edit", () => closed.evolve({ jurorDialog: { kind: "edit", juror } })),
        Match.when("renew", () => closed.run(renewJurorCommand($.props.competitionId, juror))),
        Match.when("revoke", () => closed.evolve({ confirm: { kind: "revoke-juror", juror }, confirmError: null })),
        Match.orElse(() => closed),
      );
    },
    RoundSaved: ($, { round }) => $.evolve({ roundDialog: { kind: "closed" }, selectedRoundId: round.id }),
  },
  view: (h, model) => {
    const core = AsyncResult.all({
      organization: h.queries.organization,
      competition: h.queries.competition,
      rounds: h.queries.rounds,
      jurors: h.queries.jurors,
    });

    return AsyncResult.match(core, {
      onInitial: () => RoutePending(h),
      onFailure: () => RouteError(h),
      onSuccess: ({ value: { organization, competition, rounds, jurors } }) => {
        const topics = AsyncResult.isSuccess(h.queries.topics) ? h.queries.topics.value : [];
        const classes = AsyncResult.isSuccess(h.queries.classes) ? h.queries.classes.value : [];
        const divisions = AsyncResult.isSuccess(h.queries.divisions) ? h.queries.divisions.value : [];
        const canWrite = organization.permissions.includes("judging:write");
        const now = new Date(h.reads.now);
        const batchCreating = h.isRunning(CreateRoundsBatch);

        const workspace = resolveJudgingWorkspace({
          topics,
          classesCount: classes.length,
          jurorsCount: jurors.length,
          rounds,
          selectedRoundId: model.selectedRoundId,
          now,
        });

        const peerMenuItem = {
          value: "peer",
          label: "Participant vote",
          description: "All participants vote on all photos",
          icon: IconUsers,
        };

        const newMenuItems: Array<{
          readonly value: string;
          readonly label: string;
          readonly description: string;
          readonly icon: IconRenderer;
        }> = Match.value(workspace).pipe(
          Match.when({ mode: "peer-setup" }, () => [
            peerMenuItem,
            {
              value: "jury",
              label: "Jury round",
              description: "Assign external judges with private links",
              icon: IconAdjustmentsHorizontal,
            },
          ]),
          Match.when({ mode: "peer-round" }, () => [
            peerMenuItem,
            {
              value: "jury",
              label: "Jury round",
              description: "Assign external judges with private links",
              icon: IconAdjustmentsHorizontal,
            },
          ]),
          Match.when({ mode: "ledger" }, ({ uncoveredTopics: missing }) => [
            {
              value: "jury",
              label: "Jury round",
              description: "One topic, class series, or all photos",
              icon: IconAdjustmentsHorizontal,
            },
            peerMenuItem,
            ...(missing.length >= 2
              ? [
                  {
                    value: "batch-topics",
                    label: `Create ${missing.length} topic rounds`,
                    description: "One draft round per uncovered topic",
                    icon: IconSparkles,
                  },
                ]
              : []),
          ]),
          Match.exhaustive,
        );

        const headerAction = canWrite
          ? Menu(h, {
              key: "new-round-menu",
              props: {
                open: model.newMenuOpen,
                align: "end",
                sideOffset: 8,
                items: newMenuItems.map((item) => ({ value: item.value, label: item.label })),
              },
              onEmit: {
                RequestedOpen: () => JudgingPageMessage.SetNewMenuOpen({ open: true }),
                RequestedClose: () => JudgingPageMessage.SetNewMenuOpen({ open: false }),
                Picked: ({ value }) => JudgingPageMessage.PickNewMenu({ action: value }),
                Settled: () => undefined,
                Highlighted: () => undefined,
                RequestedQuery: () => undefined,
              },
              view: (menu) =>
                h.div.style({ display: "contents" }).children(
                  menu
                    .trigger({
                      element: h.button
                        .attr("type", "button")
                        .attr("data-slot", "menu-trigger")
                        .attr("data-variant", "raised")
                        .class("gap-1.5"),
                    })
                    .children(IconPlus(h, { size: 15 }), "New round", IconChevronDown(h, { size: 14 })),
                  menu
                    .positioner(
                      h.div.style({
                        margin: "0",
                        border: "0",
                        padding: "0",
                        background: "transparent",
                        overflow: "visible",
                      }),
                    )
                    ?.children(
                      menu.popup(h.div.attr("data-slot", "menu-content").class("w-72")).children(
                        ...newMenuItems.map((item) =>
                          menu
                            .item({
                              element: h.div.attr("data-slot", "menu-item").attr("data-layout", "rich"),
                              value: item.value,
                            })
                            .children(
                              h.span.attr("data-slot", "menu-item-icon").children(item.icon(h, { size: 16 })),
                              h.span
                                .class("flex min-w-0 flex-1 flex-col gap-0.5")
                                .children(
                                  h.span
                                    .class("text-[13px] leading-snug font-medium text-foreground")
                                    .children(item.label),
                                  h.span
                                    .class("text-xs leading-snug font-normal text-muted-foreground")
                                    .children(item.description),
                                ),
                            ),
                        ),
                      ),
                    ),
                ),
            })
          : null;

        const renderRoundsLedger = (missingTopics: ReadonlyArray<Topic>) => {
          return rounds.length === 0
            ? RoundsEmptyStarter(h, {
                topicCount: missingTopics.length,
                jurorsCount: jurors.length,
                canWrite,
                batchCreating,
                moreMenuOpen: model.openMenuId === "starter-more",
                onMoreMenuOpenChange: (open) => JudgingPageMessage.SetOpenMenu({ id: open ? "starter-more" : null }),
                onCreateTopicRounds: JudgingPageMessage.CreateTopicRoundsBatch(),
                onCreateCustomRound: JudgingPageMessage.OpenRoundDialog({
                  mode: { kind: "create", defaultVoters: "jury" },
                }),
                onStartParticipantVote: JudgingPageMessage.OpenRoundDialog({
                  mode: { kind: "create", defaultVoters: "participants" },
                }),
              })
            : h.div.class("rounded-xl border border-border bg-card").children(
                h.div
                  .class(
                    "hidden grid-cols-[minmax(180px,1.4fr)_130px_minmax(150px,1fr)_124px_92px_118px] items-center gap-3 rounded-t-xl border-b border-border bg-page px-4 py-2 text-xs font-medium text-muted-foreground lg:grid",
                  )
                  .children(
                    h.span.children("Round"),
                    h.span.children("Scope"),
                    h.span.children("Assigned"),
                    h.span.children("Progress"),
                    h.span.children("Status"),
                    h.span.class("text-right").children("Action"),
                  ),
                h.div.class("divide-y divide-border").children(
                  ...rounds.map((round) => {
                    const state = roundState(round, now);
                    const total = round.voters === "jury" ? round.jurors.length : round.eligible_voters;
                    const done = round.voted;

                    const href = AppRoute.EventJudgingRound.href({
                      params: {
                        orgSlug: h.props.orgSlug,
                        eventSlug: h.props.eventSlug,
                        roundId: round.id,
                      },
                    });

                    const scopeText = scopeSummary(round, { topics, classes, divisions });
                    const scopeMeta = round.entries > 0 ? `${scopeText} · ${round.entries}` : scopeText;

                    const menuItems: Array<ActionMenuItem> = [
                      { value: "edit", label: "Edit round" },
                      ...(state === "Draft" ? [{ value: "open", label: "Open round" }] : []),
                      ...(state === "Open" ? [{ value: "close", label: "Close round" }] : []),
                      ...(state === "Closed" ? [{ value: "reopen", label: "Reopen round" }] : []),
                      { value: "delete", label: "Delete round", destructive: true },
                    ];

                    const quickLifecycleAction = canWrite
                      ? Match.value(state).pipe(
                          Match.when("Draft", () =>
                            UiButton(h, {
                              variant: "outline",
                              class: "h-7.5 px-2.5 text-xs",
                              onClick: JudgingPageMessage.QuickOpenRound({ round }),
                              children: "Open",
                            }),
                          ),
                          Match.when("Open", () =>
                            UiButton(h, {
                              variant: "ghost",
                              class: "h-7.5 px-2.5 text-xs",
                              onClick: JudgingPageMessage.QuickCloseRound({ round }),
                              children: "Close",
                            }),
                          ),
                          Match.when("Closed", () =>
                            UiButton(h, {
                              variant: "ghost",
                              class: "h-7.5 px-2.5 text-xs",
                              onClick: JudgingPageMessage.QuickReopenRound({ round }),
                              children: "Reopen",
                            }),
                          ),
                          Match.exhaustive,
                        )
                      : null;

                    return h.div
                      .key(round.id)
                      .class(
                        "flex flex-col gap-3 px-4 py-3 hover:bg-muted/35 lg:grid lg:grid-cols-[minmax(180px,1.4fr)_130px_minmax(150px,1fr)_124px_92px_118px] lg:items-center lg:gap-3",
                      )
                      .children(
                        h.div
                          .class("min-w-0")
                          .children(
                            h.a
                              .attr("href", href)
                              .class("block truncate text-sm font-medium text-foreground no-underline hover:underline")
                              .children(round.name),
                            h.div.class("truncate text-xs text-muted-foreground").children(describeShortlist(round)),
                          ),
                        h.div.class("truncate text-xs text-muted-foreground").children(scopeMeta),
                        h.div.class("min-w-0").children(
                          RoundJurorAssignPopover(h, {
                            key: `round-assign-${round.id}`,
                            props: {
                              competitionId: h.props.competitionId,
                              round,
                              jurors,
                              canWrite,
                            },
                          }),
                        ),
                        h.div
                          .class("flex items-center gap-2")
                          .children(
                            state === "Draft"
                              ? h.span.class("font-mono text-xs text-muted-foreground").children("—")
                              : total > 0
                                ? [
                                    SegmentedProgress(h, done, total),
                                    h.span
                                      .class("font-mono text-xs text-muted-foreground tabular-nums")
                                      .children(`${done}/${total}`),
                                  ]
                                : h.span.class("text-xs text-muted-foreground").children("0 assigned"),
                          ),
                        h.div.children(RoundStateBadge(h, round, h.reads.now)),
                        h.div.class("flex items-center justify-end gap-1").children(
                          quickLifecycleAction,
                          canWrite
                            ? ActionsMenuView(h, {
                                key: `round-menu-${round.id}`,
                                open: model.openMenuId === `round:${round.id}`,
                                label: `Actions for ${round.name}`,
                                items: menuItems,
                                onOpenChange: (open) =>
                                  JudgingPageMessage.SetOpenMenu({ id: open ? `round:${round.id}` : null }),
                                onPick: (action) => JudgingPageMessage.PickRoundMenu({ round, action }),
                              })
                            : null,
                        ),
                      );
                  }),
                ),
              );
        };

        const renderJuryLedger = () =>
          jurors.length === 0
            ? h.div.class("flex flex-wrap items-center justify-between gap-3 px-4 py-3").children(
                h.div
                  .class("flex min-w-0 items-center gap-2.5")
                  .children(
                    IconUsers(h, { size: 16, stroke: 1.75, class: "shrink-0 text-muted-foreground" }),
                    h.p
                      .class("text-xs text-muted-foreground")
                      .children(
                        h.span.class("font-medium text-foreground").children("No judges yet. "),
                        "Each judge gets one private link for all their assigned rounds.",
                      ),
                  ),
                canWrite
                  ? UiButton(h, {
                      variant: "outline",
                      class: "h-8 shrink-0 gap-1.5 px-3 text-xs",
                      onClick: JudgingPageMessage.OpenJurorDialog({ mode: { kind: "invite" } }),
                      children: [IconUserPlus(h, { size: 14 }), "Invite judge"],
                    })
                  : null,
              )
            : h.div.children(
                h.div
                  .class(
                    "hidden grid-cols-[minmax(160px,1.1fr)_minmax(140px,1fr)_minmax(180px,1.3fr)_124px_124px] items-center gap-3 rounded-t-xl border-b border-border bg-page px-4 py-2 text-xs font-medium text-muted-foreground lg:grid",
                  )
                  .children(
                    h.span.children("Judge"),
                    h.span.children("Contact"),
                    h.span.children("Assigned rounds"),
                    h.span.children("Activity"),
                    h.span.class("text-right").children("Link"),
                  ),
                h.div.class("divide-y divide-border").children(
                  ...jurors.map((juror) => {
                    const jurorHref = AppRoute.EventJudgingJuror.href({
                      params: {
                        orgSlug: h.props.orgSlug,
                        eventSlug: h.props.eventSlug,
                        jurorId: juror.id,
                      },
                    });

                    const menuItems: Array<ActionMenuItem> = [
                      { value: "edit", label: "Edit & assign rounds" },
                      { value: "renew", label: "Generate new link" },
                      { value: "revoke", label: "Remove judge", destructive: true },
                    ];

                    return h.div
                      .key(juror.id)
                      .class(
                        "flex flex-col gap-3 px-4 py-3 hover:bg-muted/35 lg:grid lg:grid-cols-[minmax(160px,1.1fr)_minmax(140px,1fr)_minmax(180px,1.3fr)_124px_124px] lg:items-center lg:gap-3",
                      )
                      .children(
                        h.a
                          .attr("href", jurorHref)
                          .class(
                            "flex min-w-0 items-center gap-2.5 text-sm font-medium text-foreground no-underline hover:underline",
                          )
                          .children(
                            h.span
                              .class(
                                "inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-foreground",
                              )
                              .children(jurorInitials(juror.name)),
                            h.span.class("truncate").children(juror.name),
                          ),
                        h.div.class("truncate text-xs text-muted-foreground").children(juror.email ?? "Link only"),
                        h.div.class("flex flex-wrap items-center gap-1.5").children(
                          juror.rounds.length > 0
                            ? juror.rounds.map((r) =>
                                h.a
                                  .key(r.round_id)
                                  .attr(
                                    "href",
                                    AppRoute.EventJudgingRound.href({
                                      params: {
                                        orgSlug: h.props.orgSlug,
                                        eventSlug: h.props.eventSlug,
                                        roundId: r.round_id,
                                      },
                                    }),
                                  )
                                  .class(
                                    `inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium no-underline transition-colors ${
                                      r.submitted_at
                                        ? "bg-leaf/15 text-foreground hover:bg-leaf/25"
                                        : "bg-muted text-foreground hover:bg-muted/80"
                                    }`,
                                  )
                                  .children(
                                    r.submitted_at ? IconCheck(h, { size: 11, class: "text-leaf" }) : null,
                                    r.round_name,
                                  ),
                              )
                            : h.span.class("text-xs text-muted-foreground").children("Unassigned"),
                        ),
                        h.div
                          .class("flex items-center gap-1.5 text-xs text-muted-foreground")
                          .children(
                            h.span.class(
                              `size-1.5 shrink-0 rounded-full ${juror.last_seen_at ? "bg-leaf" : "bg-foreground/25"}`,
                            ),
                            h.span
                              .class("truncate")
                              .children(juror.last_seen_at ? formatRelative(juror.last_seen_at, now) : "Not opened"),
                          ),
                        h.div.class("flex items-center justify-end gap-1").children(
                          canWrite
                            ? UiButton(h, {
                                variant: "ghost",
                                class: "h-7.5 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground",
                                title: "Generate and copy a fresh private link for this judge",
                                onClick: JudgingPageMessage.RenewLink({ juror }),
                                children: [IconCopy(h, { size: 13 }), "New link"],
                              })
                            : null,
                          canWrite
                            ? ActionsMenuView(h, {
                                key: `juror-menu-${juror.id}`,
                                open: model.openMenuId === `juror:${juror.id}`,
                                label: `Actions for ${juror.name}`,
                                items: menuItems,
                                onOpenChange: (open) =>
                                  JudgingPageMessage.SetOpenMenu({ id: open ? `juror:${juror.id}` : null }),
                                onPick: (action) => JudgingPageMessage.PickJurorMenu({ juror, action }),
                              })
                            : null,
                        ),
                      );
                  }),
                ),
              );

        const headerDescription = Match.value(workspace).pipe(
          Match.when({ mode: "peer-setup" }, () => `Participant voting for ${competition.name}.`),
          Match.when({ mode: "peer-round" }, () => `Participant voting for ${competition.name}.`),
          Match.when({ mode: "ledger" }, () => `Rounds and jury members for ${competition.name}.`),
          Match.exhaustive,
        );

        const workspaceBody = Match.value(workspace).pipe(
          Match.when({ mode: "peer-setup" }, () => {
            const submissionsPreview = AsyncResult.isSuccess(h.queries.submissionsPreview)
              ? h.queries.submissionsPreview.value
              : { items: [], total: 0 };

            const themeName = topics[0]?.name ?? competition.name;
            const totalSubmissions = Math.max(topics[0]?.submissions ?? 0, submissionsPreview.total);

            return [
              PeerVoteContactSheet(h, {
                key: "peer-vote-contact-sheet",
                props: {
                  competitionId: h.props.competitionId,
                  themeName,
                  submissions: submissionsPreview.items,
                  totalSubmissions,
                  canWrite,
                },
                onEmit: {
                  RequestJury: () =>
                    JudgingPageMessage.OpenRoundDialog({ mode: { kind: "create", defaultVoters: "jury" } }),
                },
              }),
            ];
          }),
          Match.when({ mode: "peer-round" }, ({ activeRound, rounds: peerRounds }) => [
            h.div.class("flex flex-col gap-5").children(
              peerRounds.length > 1
                ? PeerRoundSwitcher(h, {
                    rounds: peerRounds,
                    activeRoundId: activeRound.id,
                    now,
                    onSelect: (roundId) => JudgingPageMessage.SelectRound({ roundId }),
                  })
                : null,
              RoundWorkspace(h, {
                key: activeRound.id,
                props: {
                  organizationId: h.props.organizationId,
                  orgSlug: h.props.orgSlug,
                  competitionId: h.props.competitionId,
                  eventSlug: h.props.eventSlug,
                  roundId: activeRound.id,
                  layout: "inline",
                },
                onEmit: {
                  FollowupCreated: ({ roundId }) => JudgingPageMessage.SelectRound({ roundId }),
                  Deleted: () => JudgingPageMessage.SelectRound({ roundId: null }),
                },
              }),
            ),
          ]),
          Match.when({ mode: "ledger" }, ({ uncoveredTopics: missingTopics }) => [
            h.section.class("flex flex-col gap-2.5").children(
              h.div.class("flex items-center justify-between gap-3").children(
                h.div
                  .class("flex items-center gap-2")
                  .children(
                    h.h2.class("text-sm font-semibold text-foreground").children("Rounds"),
                    Count(h, String(rounds.length)),
                  ),
                rounds.length > 0 && missingTopics.length >= 2 && canWrite
                  ? UiButton(h, {
                      variant: "ghost",
                      pending: batchCreating,
                      class: "h-7.5 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground",
                      onClick: JudgingPageMessage.CreateTopicRoundsBatch(),
                      children: [IconPlus(h, { size: 13 }), `Create remaining ${missingTopics.length} topic rounds`],
                    })
                  : null,
              ),
              renderRoundsLedger(missingTopics),
            ),
            h.section.class("flex flex-col gap-2.5").children(
              h.div.class("flex items-center justify-between gap-3").children(
                h.div
                  .class("flex items-center gap-2")
                  .children(
                    h.h2.class("text-sm font-semibold text-foreground").children("Jury"),
                    Count(h, String(jurors.length)),
                  ),
                canWrite && jurors.length > 0
                  ? UiButton(h, {
                      variant: "outline",
                      class: "h-8 gap-1.5 px-3 text-xs",
                      onClick: JudgingPageMessage.OpenJurorDialog({ mode: { kind: "invite" } }),
                      children: [IconUserPlus(h, { size: 14 }), "Invite judge"],
                    })
                  : null,
              ),
              h.div.class("rounded-xl border border-border bg-card").children(renderJuryLedger()),
            ),
          ]),
          Match.exhaustive,
        );

        return h.div.class("mx-auto flex w-full max-w-5xl flex-col gap-8").children(
          workspace.mode !== "peer-round"
            ? PageHeader(h, {
                title: "Judging",
                description: headerDescription,
                actions: headerAction,
              })
            : null,
          ...workspaceBody,
          RoundFormDialog(h, {
            key: "judging-round-dialog",
            props: {
              competitionId: h.props.competitionId,
              timeZone: competition.time_zone,
              mode: model.roundDialog,
              topics,
              classes,
              divisions,
              jurors,
            },
            onEmit: {
              Closed: () => JudgingPageMessage.CloseRoundDialog(),
              Saved: ({ round }) => JudgingPageMessage.RoundSaved({ round }),
            },
          }),
          InviteJurorDialog(h, {
            key: "judging-juror-dialog",
            props: {
              competitionId: h.props.competitionId,
              mode: model.jurorDialog,
              rounds,
              topics,
              classes,
            },
            onEmit: {
              Closed: () => JudgingPageMessage.CloseJurorDialog(),
              Saved: () => undefined,
            },
          }),
          ConfirmDialogView(h, {
            key: "judging-confirm",
            open: model.confirm !== null,
            title: Match.value(model.confirm).pipe(
              Match.when({ kind: "delete-round" }, ({ round }) => `Delete "${round.name}"?`),
              Match.when({ kind: "revoke-juror" }, ({ juror }) => `Remove ${juror.name}?`),
              Match.orElse(() => ""),
            ),
            description:
              model.confirm?.kind === "delete-round"
                ? "This removes the round along with its entries and votes. This cannot be undone."
                : "Their private link will stop working immediately. Any ballots they already submitted stay in round results.",
            action: model.confirm?.kind === "delete-round" ? "Delete round" : "Remove judge",
            variant: "destructive",
            pending: h.isRunning(DeleteRound) || h.isRunning(RevokeJuror),
            error: model.confirmError,
            onOpenChange: (open) => JudgingPageMessage.SetConfirmOpen({ open }),
            onConfirm: JudgingPageMessage.RunConfirm(),
          }),
        );
      },
    });
  },
});
