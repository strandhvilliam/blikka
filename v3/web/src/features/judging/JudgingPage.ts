import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { type Juror, jurorLink, JurorsQuery, RenewJurorLink, RevokeJuror } from "@/api/jurors.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import {
  CloseRound,
  CreateRoundsBatch,
  DeleteRound,
  OpenRound,
  ReopenRound,
  type Round,
  RoundsQuery,
} from "@/api/rounds.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { ActionsMenuView, type ActionMenuItem } from "@/components/ActionsMenu.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import {
  IconCheck,
  IconChevronRight,
  IconCopy,
  IconPhoto,
  IconPlayerPlay,
  IconPlus,
  IconSparkles,
  IconUserPlus,
  IconUsers,
} from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RoundStateBadge } from "@/components/RoundStateBadge.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import { copyWithToast, toastError, toastSuccess } from "@/components/ui/toast.ts";
import { formatRelative, plural } from "@/lib/format.ts";
import { NowShared } from "@/lib/now.ts";
import { describeShortlist, roundState, scopeSummary } from "@/lib/rounds.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { InviteJurorDialog, type JurorDialogMode } from "./InviteJurorDialog.ts";
import { progressBucketCount, progressFilledBuckets, uncoveredTopics } from "./judging.logic.ts";
import { type RoundDialogMode, RoundFormDialog } from "./RoundFormDialog.ts";

type ConfirmTarget =
  | { readonly kind: "delete-round"; readonly round: Round }
  | { readonly kind: "revoke-juror"; readonly juror: Juror };

const JudgingPageModel = Schema.Struct({
  tab: Schema.Literals(["rounds", "judges"]),
  roundDialog: trustedJson<RoundDialogMode>(),
  jurorDialog: trustedJson<JurorDialogMode>(),
  openMenuId: Schema.NullOr(Schema.String),
  confirm: Schema.NullOr(trustedJson<ConfirmTarget>()),
  confirmError: Schema.NullOr(Schema.String),
});

const JudgingPageMessage = UiSchema.TaggedEnum({
  SetTab: { tab: Schema.Literals(["rounds", "judges"]) },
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
  RenewLink: { juror: trustedJson<Juror>() },
  RenewSucceeded: { name: Schema.String, token: Schema.String },
  AskConfirm: { target: trustedJson<ConfirmTarget>() },
  SetConfirmOpen: { open: Schema.Boolean },
  RunConfirm: {},
  ConfirmSucceeded: { message: Schema.String },
  ConfirmFailed: { message: Schema.String },
  PickRoundMenu: { round: trustedJson<Round>(), action: Schema.String },
  PickJurorMenu: { juror: trustedJson<Juror>(), action: Schema.String },
  RoundSaved: {},
});

const SegmentedProgress = <M>(h: Html.H<M>, done: number, total: number) => {
  const count = progressBucketCount(total, 20);

  if (count === 0) {
    return null;
  }

  const filled = progressFilledBuckets(done, total, 20);
  const complete = done >= total && total > 0;
  const fillClass = complete ? "bg-leaf" : "bg-foreground";

  return h.ol
    .attr("aria-hidden", "true")
    .class("flex w-full max-w-40 items-center gap-0.5")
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

export const JudgingPage = Html.component({
  name: "JudgingPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
    initialTab: Schema.UndefinedOr(Schema.Literals(["rounds", "judges"])),
  }),
  model: JudgingPageModel,
  message: JudgingPageMessage,
  reads: { now: NowShared },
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
  },
}).make({
  init: ({ props }) => ({
    tab: props.initialTab ?? "rounds",
    roundDialog: { kind: "closed" },
    jurorDialog: { kind: "closed" },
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
    SetTab: ($, { tab }) =>
      $.evolve({ tab }).run(
        AppNavigation.EventJudging.replace({
          params: { organizationId: $.props.organizationId, competitionId: $.props.competitionId },
          search: tab === "judges" ? { tab: "judges" } : {},
        }).pipe(Command.asNoop),
      ),
    OpenRoundDialog: ($, { mode }) => $.evolve({ roundDialog: mode, openMenuId: null }),
    CloseRoundDialog: ($) => $.evolve({ roundDialog: { kind: "closed" } }),
    OpenJurorDialog: ($, { mode }) => $.evolve({ jurorDialog: mode, openMenuId: null }),
    CloseJurorDialog: ($) => $.evolve({ jurorDialog: { kind: "closed" } }),
    SetOpenMenu: ($, { id }) => $.evolve({ openMenuId: id }),
    CreateTopicRoundsBatch: ($) => {
      const topics = AsyncResult.isSuccess($.queries.topics) ? $.queries.topics.value : [];
      const rounds = AsyncResult.isSuccess($.queries.rounds) ? $.queries.rounds.value : [];
      const missing = uncoveredTopics(topics, rounds);

      if (missing.length === 0) {
        return $.model;
      }

      return $.run(
        CreateRoundsBatch.make({
          competitionId: $.props.competitionId,
          rounds: missing.map((topic) => ({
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
        ),
      );
    },
    ToastSuccess: ($, { message }) => $.run(toastSuccess(message)),
    ToastError: ($, { message }) => $.run(toastError(message)),
    QuickOpenRound: ($, { round }) =>
      $.evolve({ openMenuId: null }).run(openRoundCommand($.props.competitionId, round)),
    QuickCloseRound: ($, { round }) =>
      $.evolve({ openMenuId: null }).run(closeRoundCommand($.props.competitionId, round)),
    RenewLink: ($, { juror }) => $.evolve({ openMenuId: null }).run(renewJurorCommand($.props.competitionId, juror)),
    RenewSucceeded: ($, { name, token }) => $.run(copyWithToast(jurorLink(token), `New link for ${name} copied`)),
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
      if (action === "edit") {
        return $.evolve({ roundDialog: { kind: "edit", round }, openMenuId: null });
      }

      if (action === "open") {
        return $.evolve({ openMenuId: null }).run(openRoundCommand($.props.competitionId, round));
      }

      if (action === "close") {
        return $.evolve({ openMenuId: null }).run(closeRoundCommand($.props.competitionId, round));
      }

      if (action === "reopen") {
        return $.evolve({ openMenuId: null }).run(reopenRoundCommand($.props.competitionId, round));
      }

      if (action === "delete") {
        return $.evolve({ confirm: { kind: "delete-round", round }, confirmError: null, openMenuId: null });
      }

      return $.evolve({ openMenuId: null });
    },
    PickJurorMenu: ($, { juror, action }) => {
      if (action === "edit") {
        return $.evolve({ jurorDialog: { kind: "edit", juror }, openMenuId: null });
      }

      if (action === "renew") {
        return $.evolve({ openMenuId: null }).run(renewJurorCommand($.props.competitionId, juror));
      }

      if (action === "revoke") {
        return $.evolve({ confirm: { kind: "revoke-juror", juror }, confirmError: null, openMenuId: null });
      }

      return $.evolve({ openMenuId: null });
    },
    RoundSaved: ($) => $.evolve({ roundDialog: { kind: "closed" } }),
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
        const missingTopics = uncoveredTopics(topics, rounds);
        const scopeNames = { topics, classes, divisions };
        const busyBatch = h.isRunning(CreateRoundsBatch);
        const confirmPending = h.isRunning(DeleteRound) || h.isRunning(RevokeJuror);

        const confirmCopy = model.confirm
          ? Match.value(model.confirm).pipe(
              Match.when({ kind: "delete-round" }, ({ round }) => ({
                title: `Delete "${round.name}"?`,
                description:
                  "This removes the round and hides its ballots from voters. Submitted photos are untouched.",
                action: "Delete round",
              })),
              Match.when({ kind: "revoke-juror" }, ({ juror }) => ({
                title: `Remove ${juror.name}?`,
                description:
                  "Their judging link will stop working immediately and they will be removed from assigned rounds.",
                action: "Remove judge",
              })),
              Match.exhaustive,
            )
          : { title: "", description: "", action: "Confirm" };

        return h.div.class("mx-auto flex w-full max-w-5xl flex-col gap-6").children(
          PageHeader(h, {
            title: "Judging",
            description: "Set up judging rounds, invite judges, or start participant peer voting.",
            actions: canWrite
              ? [
                  UiButton(h, {
                    variant: "outline",
                    class: "gap-1.5",
                    onClick: JudgingPageMessage.OpenJurorDialog({ mode: { kind: "invite" } }),
                    children: [IconUserPlus(h, { size: 15 }), "Invite judge"],
                  }),
                  UiButton(h, {
                    variant: "solid",
                    class: "gap-1.5",
                    onClick: JudgingPageMessage.OpenRoundDialog({
                      mode: { kind: "create", defaultVoters: "jury" },
                    }),
                    children: [IconPlus(h, { size: 15 }), "New round"],
                  }),
                ]
              : undefined,
          }),
          h.div.class("flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3").children(
            h.div
              .attr("role", "tablist")
              .class("inline-flex items-center gap-1 rounded-full bg-muted/70 p-1")
              .children(
                ...(
                  [
                    { id: "rounds" as const, label: "Rounds", count: rounds.length },
                    { id: "judges" as const, label: "Judges", count: jurors.length },
                  ] as const
                ).map((tabItem) => {
                  const active = model.tab === tabItem.id;

                  return h.button
                    .key(tabItem.id)
                    .attr("type", "button")
                    .attr("role", "tab")
                    .attr("aria-selected", active ? "true" : "false")
                    .class(
                      `inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        active ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                      }`,
                    )
                    .on("click", JudgingPageMessage.SetTab({ tab: tabItem.id }))
                    .children(
                      tabItem.label,
                      h.span
                        .class("font-mono text-[11px] text-muted-foreground tabular-nums")
                        .children(String(tabItem.count)),
                    );
                }),
              ),
            model.tab === "rounds" && canWrite && rounds.length > 0
              ? h.div.class("flex flex-wrap items-center gap-2").children(
                  missingTopics.length > 0
                    ? UiButton(h, {
                        variant: "ghost",
                        class: "h-8 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground",
                        pending: busyBatch,
                        onClick: JudgingPageMessage.CreateTopicRoundsBatch(),
                        children: [
                          IconSparkles(h, { size: 14 }),
                          `Add ${plural(missingTopics.length, "remaining topic round")}`,
                        ],
                      })
                    : null,
                  UiButton(h, {
                    variant: "outline",
                    class: "h-8 gap-1.5 px-3 text-xs",
                    onClick: JudgingPageMessage.OpenRoundDialog({
                      mode: { kind: "create", defaultVoters: "participants" },
                    }),
                    children: [IconUsers(h, { size: 14 }), "Start participant vote"],
                  }),
                )
              : null,
          ),
          model.tab === "rounds"
            ? rounds.length === 0
              ? h.div.class("grid grid-cols-1 gap-4 md:grid-cols-3").children(
                  h.div
                    .class("flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5")
                    .children(
                      h.div
                        .class("flex flex-col gap-1.5")
                        .children(
                          h.span
                            .class("inline-flex size-9 items-center justify-center rounded-xl bg-muted text-foreground")
                            .children(IconPhoto(h, { size: 18 })),
                          h.h2.class("mt-2 text-base font-semibold tracking-tight").children("Jury rounds"),
                          h.p
                            .class("text-sm text-muted-foreground")
                            .children(
                              "Judge one topic, one class series, or all photos with one or more independent judges.",
                            ),
                        ),
                      canWrite
                        ? h.div.class("flex flex-col gap-2").children(
                            topics.length > 0
                              ? UiButton(h, {
                                  variant: "solid",
                                  class: "w-full gap-1.5",
                                  pending: busyBatch,
                                  onClick: JudgingPageMessage.CreateTopicRoundsBatch(),
                                  children: [
                                    IconSparkles(h, { size: 15 }),
                                    `Create 1 round per topic (${topics.length})`,
                                  ],
                                })
                              : null,
                            UiButton(h, {
                              variant: topics.length > 0 ? "outline" : "solid",
                              class: "w-full gap-1.5",
                              onClick: JudgingPageMessage.OpenRoundDialog({
                                mode: { kind: "create", defaultVoters: "jury" },
                              }),
                              children: [IconPlus(h, { size: 15 }), "New jury round"],
                            }),
                          )
                        : null,
                    ),
                  h.div
                    .class("flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5")
                    .children(
                      h.div
                        .class("flex flex-col gap-1.5")
                        .children(
                          h.span
                            .class("inline-flex size-9 items-center justify-center rounded-xl bg-muted text-foreground")
                            .children(IconUsers(h, { size: 18 })),
                          h.h2.class("mt-2 text-base font-semibold tracking-tight").children("Participant voting"),
                          h.p
                            .class("text-sm text-muted-foreground")
                            .children(
                              "Start a live round so every participant votes on all photos from their phone. Run tiebreakers anytime.",
                            ),
                        ),
                      canWrite
                        ? UiButton(h, {
                            variant: "outline",
                            class: "w-full gap-1.5",
                            onClick: JudgingPageMessage.OpenRoundDialog({
                              mode: { kind: "create", defaultVoters: "participants" },
                            }),
                            children: [IconPlayerPlay(h, { size: 15 }), "Start participant vote"],
                          })
                        : null,
                    ),
                  h.div
                    .class("flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5")
                    .children(
                      h.div
                        .class("flex flex-col gap-1.5")
                        .children(
                          h.span
                            .class("inline-flex size-9 items-center justify-center rounded-xl bg-muted text-foreground")
                            .children(IconUserPlus(h, { size: 18 })),
                          h.h2.class("mt-2 text-base font-semibold tracking-tight").children("Invite judges first"),
                          h.p
                            .class("text-sm text-muted-foreground")
                            .children(
                              "Add your jury members now and get their private links. You can create and assign rounds right inside the invite.",
                            ),
                        ),
                      canWrite
                        ? UiButton(h, {
                            variant: "outline",
                            class: "w-full gap-1.5",
                            onClick: JudgingPageMessage.OpenJurorDialog({ mode: { kind: "invite" } }),
                            children: [IconUserPlus(h, { size: 15 }), "Invite judge"],
                          })
                        : null,
                    ),
                )
              : h.div
                  .class(
                    "flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card",
                  )
                  .children(
                    ...rounds.map((round) => {
                      const state = roundState(round, now);

                      const href = AppRoute.EventJudgingRound.href({
                        params: {
                          organizationId: h.props.organizationId,
                          competitionId: h.props.competitionId,
                          roundId: round.id,
                        },
                      });

                      const unitLabel = round.target === "series" ? "series" : "photo";

                      const meta = [
                        scopeSummary(round, scopeNames),
                        plural(round.entries, unitLabel),
                        describeShortlist(round),
                        round.closes_at && state === "Open"
                          ? `Closes ${formatIn(round.closes_at, competition.time_zone)}`
                          : null,
                      ]
                        .filter((part): part is string => part !== null)
                        .join(" · ");

                      const menuItems: Array<ActionMenuItem> = [
                        { value: "edit", label: "Edit round" },
                        ...(state === "Draft" ? [{ value: "open", label: "Open round" }] : []),
                        ...(state === "Open" ? [{ value: "close", label: "Close round" }] : []),
                        ...(state === "Closed" ? [{ value: "reopen", label: "Reopen round" }] : []),
                        { value: "delete", label: "Delete round", destructive: true },
                      ];

                      return h.div
                        .key(round.id)
                        .class(
                          "flex flex-col gap-3 p-4 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between",
                        )
                        .children(
                          h.div.class("flex min-w-0 flex-1 flex-col gap-1.5").children(
                            h.div
                              .class("flex flex-wrap items-center gap-2")
                              .children(
                                h.a
                                  .attr("href", href)
                                  .class(
                                    "truncate text-[15px] font-semibold tracking-tight text-foreground no-underline hover:underline",
                                  )
                                  .children(round.name),
                                RoundStateBadge(h, round, h.reads.now),
                                h.span
                                  .class(
                                    "rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground",
                                  )
                                  .children(round.voters === "jury" ? "Jury" : "Participants"),
                              ),
                            h.p.class("text-xs text-muted-foreground").children(meta),
                            round.voters === "jury"
                              ? h.div.class("mt-0.5 flex flex-wrap items-center gap-1.5").children(
                                  round.jurors.length > 0
                                    ? round.jurors.map((juror) =>
                                        h.span
                                          .key(juror.juror_id)
                                          .class(
                                            `inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                              juror.submitted_at
                                                ? "bg-leaf/15 text-foreground"
                                                : "bg-muted text-muted-foreground"
                                            }`,
                                          )
                                          .children(
                                            juror.submitted_at ? IconCheck(h, { size: 11, class: "text-leaf" }) : null,
                                            juror.name,
                                            !juror.submitted_at && juror.votes > 0
                                              ? ` (${juror.votes}/${round.shortlist_size})`
                                              : null,
                                          ),
                                      )
                                    : h.span
                                        .class("text-xs text-muted-foreground/80")
                                        .children("No judges assigned yet"),
                                )
                              : h.div
                                  .class("mt-1 flex items-center gap-3")
                                  .children(
                                    SegmentedProgress(h, round.voted, round.eligible_voters),
                                    h.span
                                      .class("font-mono text-xs text-muted-foreground tabular-nums")
                                      .children(`${round.voted}/${round.eligible_voters} voted`),
                                  ),
                          ),
                          h.div.class("flex shrink-0 items-center gap-2").children(
                            canWrite && state === "Draft"
                              ? UiButton(h, {
                                  variant: "raised",
                                  class: "h-8 px-3 text-xs",
                                  disabled: round.entries === 0,
                                  title: round.entries === 0 ? "No submissions in this round yet" : undefined,
                                  onClick: JudgingPageMessage.QuickOpenRound({ round }),
                                  children: "Open",
                                })
                              : null,
                            canWrite && state === "Open"
                              ? UiButton(h, {
                                  variant: "outline",
                                  class: "h-8 px-3 text-xs",
                                  onClick: JudgingPageMessage.QuickCloseRound({ round }),
                                  children: "Close",
                                })
                              : null,
                            UiLinkButton(h, {
                              href,
                              variant: state === "Closed" ? "raised" : "ghost",
                              class: "h-8 gap-1 px-3 text-xs no-underline",
                              children: [state === "Closed" ? "Results" : "View", IconChevronRight(h, { size: 14 })],
                            }),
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
                  )
            : jurors.length === 0
              ? h.div
                  .class(
                    "flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-6 py-12 text-center",
                  )
                  .children(
                    h.span
                      .class("inline-flex size-10 items-center justify-center rounded-xl bg-muted text-foreground")
                      .children(IconUserPlus(h, { size: 20 })),
                    h.h2.class("text-base font-semibold").children("No judges yet"),
                    h.p
                      .class("max-w-sm text-sm text-muted-foreground")
                      .children("Invite judges to give each person one private link for all their assigned rounds."),
                    canWrite
                      ? UiButton(h, {
                          variant: "solid",
                          class: "mt-1 gap-1.5",
                          onClick: JudgingPageMessage.OpenJurorDialog({ mode: { kind: "invite" } }),
                          children: [IconUserPlus(h, { size: 15 }), "Invite judge"],
                        })
                      : null,
                  )
              : h.div
                  .class(
                    "flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card",
                  )
                  .children(
                    ...jurors.map((juror) => {
                      const doneCount = juror.rounds.filter((r) => r.submitted_at !== null).length;

                      const jurorHref = AppRoute.EventJudgingJuror.href({
                        params: {
                          organizationId: h.props.organizationId,
                          competitionId: h.props.competitionId,
                          jurorId: juror.id,
                        },
                      });

                      return h.div
                        .key(juror.id)
                        .class("flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between")
                        .children(
                          h.div.class("flex min-w-0 flex-1 flex-col gap-1.5").children(
                            h.div
                              .class("flex flex-wrap items-center gap-2")
                              .children(
                                h.a
                                  .attr("href", jurorHref)
                                  .class(
                                    "truncate text-[15px] font-semibold tracking-tight text-foreground no-underline hover:underline",
                                  )
                                  .children(juror.name),
                                h.span.class("text-xs text-muted-foreground").children(juror.email ?? "Link only"),
                                h.span
                                  .class("text-xs text-muted-foreground/80")
                                  .children(
                                    juror.last_seen_at
                                      ? `· Active ${formatRelative(juror.last_seen_at, now)}`
                                      : "· Not opened yet",
                                  ),
                              ),
                            h.div.class("flex flex-wrap items-center gap-1.5").children(
                              juror.rounds.length > 0
                                ? juror.rounds.map((r) =>
                                    h.a
                                      .key(r.round_id)
                                      .attr(
                                        "href",
                                        AppRoute.EventJudgingRound.href({
                                          params: {
                                            organizationId: h.props.organizationId,
                                            competitionId: h.props.competitionId,
                                            roundId: r.round_id,
                                          },
                                        }),
                                      )
                                      .class(
                                        `inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium no-underline transition-colors ${
                                          r.submitted_at
                                            ? "bg-leaf/15 text-foreground hover:bg-leaf/25"
                                            : "bg-muted text-foreground hover:bg-muted/80"
                                        }`,
                                      )
                                      .children(
                                        r.submitted_at ? IconCheck(h, { size: 12, class: "text-leaf" }) : null,
                                        r.round_name,
                                      ),
                                  )
                                : h.span
                                    .class("text-xs text-muted-foreground/80")
                                    .children("Not assigned to any rounds yet"),
                              canWrite
                                ? h.button
                                    .attr("type", "button")
                                    .class(
                                      "inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                                    )
                                    .on("click", JudgingPageMessage.OpenJurorDialog({ mode: { kind: "edit", juror } }))
                                    .children(IconPlus(h, { size: 11 }), "Assign")
                                : null,
                            ),
                          ),
                          h.div.class("flex shrink-0 items-center gap-2").children(
                            juror.rounds.length > 0
                              ? h.span
                                  .class("font-mono text-xs text-muted-foreground tabular-nums")
                                  .children(`${doneCount}/${juror.rounds.length} done`)
                              : null,
                            canWrite
                              ? UiButton(h, {
                                  variant: "outline",
                                  class: "h-8 gap-1.5 px-2.5 text-xs",
                                  title: "Generate and copy a fresh private link for this judge",
                                  onClick: JudgingPageMessage.RenewLink({ juror }),
                                  children: [IconCopy(h, { size: 13 }), "New link"],
                                })
                              : null,
                            UiLinkButton(h, {
                              href: jurorHref,
                              variant: "ghost",
                              class: "h-8 gap-1 px-2.5 text-xs no-underline",
                              children: ["Picks", IconChevronRight(h, { size: 14 })],
                            }),
                            canWrite
                              ? ActionsMenuView(h, {
                                  key: `juror-menu-${juror.id}`,
                                  open: model.openMenuId === `juror:${juror.id}`,
                                  label: `Actions for ${juror.name}`,
                                  items: [
                                    { value: "edit", label: "Edit & assign rounds" },
                                    { value: "renew", label: "Generate new link" },
                                    { value: "revoke", label: "Remove judge", destructive: true },
                                  ],
                                  onOpenChange: (open) =>
                                    JudgingPageMessage.SetOpenMenu({ id: open ? `juror:${juror.id}` : null }),
                                  onPick: (action) => JudgingPageMessage.PickJurorMenu({ juror, action }),
                                })
                              : null,
                          ),
                        );
                    }),
                  ),
          RoundFormDialog(h, {
            key: "judging-round-form",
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
              Saved: () => JudgingPageMessage.RoundSaved(),
            },
          }),
          InviteJurorDialog(h, {
            key: "judging-invite-juror",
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
            title: confirmCopy.title,
            description: confirmCopy.description,
            action: confirmCopy.action,
            pending: confirmPending,
            error: model.confirmError,
            onOpenChange: (open) => JudgingPageMessage.SetConfirmOpen({ open }),
            onConfirm: JudgingPageMessage.RunConfirm(),
          }),
        );
      },
    });
  },
});
