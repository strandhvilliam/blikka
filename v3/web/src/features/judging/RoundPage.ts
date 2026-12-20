import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { InviteJuror, type Juror, jurorLink, JurorsQuery } from "@/api/jurors.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import {
  CloseRound,
  DeleteRound,
  OpenRound,
  RemoveRoundEntry,
  ReopenRound,
  type Result,
  ResultsQuery,
  type Round,
  RoundsQuery,
  SetRoundJurors,
  SyncRoundEntries,
  UnlockJurorBallot,
} from "@/api/rounds.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { ActionsMenuView, type ActionMenuItem } from "@/components/ActionsMenu.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import {
  IconArrowLeft,
  IconCheck,
  IconClock,
  IconCrownFilled,
  IconLockOpen,
  IconMessage,
  IconPhoto,
  IconPlus,
  IconSparkles,
  IconTrash,
  IconUserPlus,
} from "@/components/icons.ts";
import { RoundStateBadge } from "@/components/RoundStateBadge.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiButton, UiCheckbox, UiInput } from "@/components/ui/kit.ts";
import { copyWithToast, toastError, toastSuccess } from "@/components/ui/toast.ts";
import { plural } from "@/lib/format.ts";
import { fullName } from "@/lib/names.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState, tiedForTop } from "@/lib/rounds.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { filterResultsByJuror, resultRanks, roundSummaryText, toggleResultSelection } from "./judging.logic.ts";
import { PeerTurnoutTrigger, PeerVotersSheet } from "./PeerVotersSheet.ts";
import { type CustomSeedEntry, type RoundDialogMode, RoundFormDialog } from "./RoundFormDialog.ts";

type RoundConfirm =
  | { readonly kind: "delete-round" }
  | { readonly kind: "remove-entry"; readonly entryId: string; readonly label: string };

const RoundPageModel = Schema.Struct({
  selectedEntryIds: Schema.Array(Schema.String),
  lastSelectedEntryId: Schema.NullOr(Schema.String),
  jurorFilterId: Schema.NullOr(Schema.String),
  headerMenuOpen: Schema.Boolean,
  votersSheetOpen: Schema.Boolean,
  roundDialog: trustedJson<RoundDialogMode>(),
  jurorsDialogOpen: Schema.Boolean,
  draftJurorIds: Schema.Array(Schema.String),
  inlineJudgeOpen: Schema.Boolean,
  inlineJudgeName: Schema.String,
  inlineJudgeEmail: Schema.String,
  inlineJudgeError: Schema.NullOr(Schema.String),
  confirm: Schema.NullOr(trustedJson<RoundConfirm>()),
  confirmError: Schema.NullOr(Schema.String),
});

const RoundPageMessage = UiSchema.TaggedEnum({
  ToggleEntry: { entryId: Schema.String, shift: Schema.Boolean },
  ClearSelection: {},
  SetJurorFilter: { jurorId: Schema.NullOr(Schema.String) },
  SetHeaderMenu: { open: Schema.Boolean },
  SetVotersSheetOpen: { open: Schema.Boolean },
  PickHeaderMenu: { action: Schema.String },
  OpenRoundNow: {},
  CloseRoundNow: {},
  ReopenRoundNow: {},
  UnlockBallot: { jurorId: Schema.String, jurorName: Schema.String },
  ToastSuccess: { message: Schema.String },
  ToastError: { message: Schema.String },
  OpenRoundDialog: { mode: trustedJson<RoundDialogMode>() },
  CloseRoundDialog: {},
  RoundSaved: { round: trustedJson<Round>() },
  OpenJurorsDialog: { currentIds: Schema.Array(Schema.String) },
  SetJurorsDialogOpen: { open: Schema.Boolean },
  ToggleDraftJuror: { jurorId: Schema.String },
  ToggleInlineJudge: { open: Schema.Boolean },
  SetInlineJudgeName: { value: Schema.String },
  SetInlineJudgeEmail: { value: Schema.String },
  SubmitInlineJudge: {},
  InlineJudgeSucceeded: { juror: trustedJson<Juror>(), token: Schema.String },
  InlineJudgeFailed: { message: Schema.String },
  SaveJurors: {},
  SaveJurorsSucceeded: {},
  AskConfirm: { target: trustedJson<RoundConfirm>() },
  SetConfirmOpen: { open: Schema.Boolean },
  RunConfirm: {},
  DeletedRound: {},
  RemovedEntry: { entryId: Schema.String },
  ConfirmFailed: { message: Schema.String },
});

const RoundWorkspaceEvents = UiSchema.TaggedEnum({
  FollowupCreated: { roundId: Schema.String },
  Deleted: {},
});

export const RoundWorkspace = Html.component({
  name: "RoundWorkspace",
  props: Schema.Struct({
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.String,
    eventSlug: Schema.String,
    roundId: Schema.String,
    layout: Schema.Literals(["standalone", "inline"]),
  }),
  model: RoundPageModel,
  message: RoundPageMessage,
  events: RoundWorkspaceEvents,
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
    results: {
      query: ResultsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId, roundId: props.roundId }),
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
  init: () => ({
    selectedEntryIds: [],
    lastSelectedEntryId: null,
    jurorFilterId: null,
    headerMenuOpen: false,
    votersSheetOpen: false,
    roundDialog: { kind: "closed" },
    jurorsDialogOpen: false,
    draftJurorIds: [],
    inlineJudgeOpen: false,
    inlineJudgeName: "",
    inlineJudgeEmail: "",
    inlineJudgeError: null,
    confirm: null,
    confirmError: null,
  }),
  subscriptions: ({ model }) => {
    const hasOverlay =
      model.headerMenuOpen ||
      model.votersSheetOpen ||
      model.roundDialog.kind !== "closed" ||
      model.jurorsDialogOpen ||
      model.confirm !== null;

    return [
      model.selectedEntryIds.length > 0 && !hasOverlay
        ? HtmlSubscription.keySequences([{ key: "Escape", message: RoundPageMessage.ClearSelection() }])
        : false,
    ];
  },
  update: {
    ToggleEntry: ($, { entryId, shift }) => {
      const rawResults = AsyncResult.isSuccess($.queries.results) ? $.queries.results.value : [];
      const orderedIds = filterResultsByJuror(rawResults, $.model.jurorFilterId).map((item) => item.entry_id);

      const next = toggleResultSelection({
        orderedIds,
        selectedIds: $.model.selectedEntryIds,
        lastSelectedId: $.model.lastSelectedEntryId,
        targetId: entryId,
        shift,
      });

      return $.evolve({
        selectedEntryIds: next.selectedIds,
        lastSelectedEntryId: next.lastSelectedId,
      });
    },
    ClearSelection: ($) => $.evolve({ selectedEntryIds: [], lastSelectedEntryId: null }),
    SetJurorFilter: ($, { jurorId }) => $.evolve({ jurorFilterId: jurorId }),
    SetHeaderMenu: ($, { open }) => $.evolve({ headerMenuOpen: open }),
    SetVotersSheetOpen: ($, { open }) => $.evolve({ votersSheetOpen: open }),
    PickHeaderMenu: ($, { action }) => {
      const round = AsyncResult.isSuccess($.queries.rounds)
        ? $.queries.rounds.value.find((item) => item.id === $.props.roundId)
        : undefined;

      if (!round) {
        return $.evolve({ headerMenuOpen: false });
      }

      if (action === "edit") {
        return $.evolve({ headerMenuOpen: false, roundDialog: { kind: "edit", round } });
      }

      if (action === "new-peer") {
        return $.evolve({ headerMenuOpen: false, roundDialog: { kind: "create", defaultVoters: "participants" } });
      }

      if (action === "new-jury") {
        return $.evolve({ headerMenuOpen: false, roundDialog: { kind: "create", defaultVoters: "jury" } });
      }

      if (action === "sync") {
        return $.evolve({ headerMenuOpen: false }).run(
          SyncRoundEntries.make({ competitionId: $.props.competitionId, roundId: round.id }).pipe(
            Command.match({
              onSuccess: () => RoundPageMessage.ToastSuccess({ message: "Synced new submissions" }),
              onFailure: (cause) =>
                RoundPageMessage.ToastError({ message: errorText(cause, {}, "Could not sync submissions.") }),
            }),
          ),
        );
      }

      if (action === "delete") {
        return $.evolve({ headerMenuOpen: false, confirm: { kind: "delete-round" }, confirmError: null });
      }

      return $.evolve({ headerMenuOpen: false });
    },
    OpenRoundNow: ($) => {
      const round = AsyncResult.isSuccess($.queries.rounds)
        ? $.queries.rounds.value.find((item) => item.id === $.props.roundId)
        : undefined;

      return $.run(
        OpenRound.make({
          competitionId: $.props.competitionId,
          roundId: $.props.roundId,
          closesAt: round?.closes_at ?? null,
        }).pipe(
          Command.match({
            onSuccess: () => RoundPageMessage.ToastSuccess({ message: "Round opened" }),
            onFailure: (cause) =>
              RoundPageMessage.ToastError({
                message: errorText(
                  cause,
                  { RoundHasNoEntries: "There are no submissions in this round yet." },
                  "Could not open round.",
                ),
              }),
          }),
        ),
      );
    },
    CloseRoundNow: ($) =>
      $.run(
        CloseRound.make({ competitionId: $.props.competitionId, roundId: $.props.roundId }).pipe(
          Command.match({
            onSuccess: () => RoundPageMessage.ToastSuccess({ message: "Round closed" }),
            onFailure: (cause) =>
              RoundPageMessage.ToastError({ message: errorText(cause, {}, "Could not close round.") }),
          }),
        ),
      ),
    ReopenRoundNow: ($) =>
      $.run(
        ReopenRound.make({ competitionId: $.props.competitionId, roundId: $.props.roundId, closesAt: undefined }).pipe(
          Command.match({
            onSuccess: () => RoundPageMessage.ToastSuccess({ message: "Round reopened" }),
            onFailure: (cause) =>
              RoundPageMessage.ToastError({ message: errorText(cause, {}, "Could not reopen round.") }),
          }),
        ),
      ),
    UnlockBallot: ($, { jurorId, jurorName }) =>
      $.run(
        UnlockJurorBallot.make({
          competitionId: $.props.competitionId,
          roundId: $.props.roundId,
          jurorId,
        }).pipe(
          Command.match({
            onSuccess: () => RoundPageMessage.ToastSuccess({ message: `Unlocked ${jurorName}'s ballot` }),
            onFailure: (cause) =>
              RoundPageMessage.ToastError({ message: errorText(cause, {}, "Could not unlock ballot.") }),
          }),
        ),
      ),
    ToastSuccess: ($, { message }) => $.run(toastSuccess(message)),
    ToastError: ($, { message }) => $.run(toastError(message)),
    OpenRoundDialog: ($, { mode }) => $.evolve({ roundDialog: mode }),
    CloseRoundDialog: ($) => $.evolve({ roundDialog: { kind: "closed" } }),
    RoundSaved: ($, { round }) => {
      const createdRound = $.model.roundDialog.kind === "followup" || $.model.roundDialog.kind === "create";
      const next = $.evolve({ roundDialog: { kind: "closed" }, selectedEntryIds: [], lastSelectedEntryId: null });

      if (createdRound) {
        return next.emit(RoundWorkspaceEvents.FollowupCreated({ roundId: round.id }));
      }

      return next;
    },
    OpenJurorsDialog: ($, { currentIds }) =>
      $.evolve({
        jurorsDialogOpen: true,
        draftJurorIds: [...currentIds],
        inlineJudgeOpen: false,
        inlineJudgeName: "",
        inlineJudgeEmail: "",
        inlineJudgeError: null,
      }),
    SetJurorsDialogOpen: ($, { open }) => (open ? $.model : $.evolve({ jurorsDialogOpen: false })),
    ToggleDraftJuror: ($, { jurorId }) => {
      const exists = $.model.draftJurorIds.includes(jurorId);

      const next = exists ? $.model.draftJurorIds.filter((id) => id !== jurorId) : [...$.model.draftJurorIds, jurorId];

      return $.evolve({ draftJurorIds: next });
    },
    ToggleInlineJudge: ($, { open }) =>
      $.evolve({
        inlineJudgeOpen: open,
        inlineJudgeName: open ? $.model.inlineJudgeName : "",
        inlineJudgeEmail: open ? $.model.inlineJudgeEmail : "",
        inlineJudgeError: null,
      }),
    SetInlineJudgeName: ($, { value }) => $.evolve({ inlineJudgeName: value, inlineJudgeError: null }),
    SetInlineJudgeEmail: ($, { value }) => $.evolve({ inlineJudgeEmail: value, inlineJudgeError: null }),
    SubmitInlineJudge: ($) => {
      const name = $.model.inlineJudgeName.trim();

      if (!name) {
        return $.model;
      }

      const email = $.model.inlineJudgeEmail.trim() || null;

      return $.evolve({ inlineJudgeError: null }).run(
        InviteJuror.make({
          competitionId: $.props.competitionId,
          body: { name, email },
        }).pipe(
          Command.match({
            onSuccess: ({ juror, token }) => RoundPageMessage.InlineJudgeSucceeded({ juror, token }),
            onFailure: (cause) =>
              RoundPageMessage.InlineJudgeFailed({
                message: errorText(
                  cause,
                  { JurorAlreadyInvited: "A judge with that email is already invited." },
                  "Could not invite judge.",
                ),
              }),
          }),
        ),
      );
    },
    InlineJudgeSucceeded: ($, { juror, token }) => {
      const nextIds = $.model.draftJurorIds.includes(juror.id)
        ? $.model.draftJurorIds
        : [...$.model.draftJurorIds, juror.id];

      return $.evolve({
        draftJurorIds: nextIds,
        inlineJudgeOpen: false,
        inlineJudgeName: "",
        inlineJudgeEmail: "",
        inlineJudgeError: null,
      }).run(copyWithToast(jurorLink(token), `Added ${juror.name} — judging link copied`));
    },
    InlineJudgeFailed: ($, { message }) => $.evolve({ inlineJudgeError: message }),
    SaveJurors: ($) =>
      $.run(
        SetRoundJurors.make({
          competitionId: $.props.competitionId,
          roundId: $.props.roundId,
          jurorIds: [...$.model.draftJurorIds],
        }).pipe(
          Command.match({
            onSuccess: () => RoundPageMessage.SaveJurorsSucceeded(),
            onFailure: (cause) =>
              RoundPageMessage.ToastError({ message: errorText(cause, {}, "Could not update judges.") }),
          }),
        ),
      ),
    SaveJurorsSucceeded: ($) =>
      $.evolve({ jurorsDialogOpen: false }).run(toastSuccess("Updated judges for this round")),
    AskConfirm: ($, { target }) => $.evolve({ confirm: target, confirmError: null }),
    SetConfirmOpen: ($, { open }) => (open ? $.model : $.evolve({ confirm: null, confirmError: null })),
    RunConfirm: ($) => {
      const target = $.model.confirm;

      if (!target) {
        return $.model;
      }

      if (target.kind === "delete-round") {
        return $.evolve({ confirmError: null }).run(
          DeleteRound.make({ competitionId: $.props.competitionId, roundId: $.props.roundId }).pipe(
            Command.match({
              onSuccess: () => RoundPageMessage.DeletedRound(),
              onFailure: (cause) =>
                RoundPageMessage.ConfirmFailed({ message: errorText(cause, {}, "Could not delete round.") }),
            }),
          ),
        );
      }

      return $.evolve({ confirmError: null }).run(
        RemoveRoundEntry.make({
          competitionId: $.props.competitionId,
          roundId: $.props.roundId,
          entryId: target.entryId,
        }).pipe(
          Command.match({
            onSuccess: () => RoundPageMessage.RemovedEntry({ entryId: target.entryId }),
            onFailure: (cause) =>
              RoundPageMessage.ConfirmFailed({ message: errorText(cause, {}, "Could not remove entry.") }),
          }),
        ),
      );
    },
    DeletedRound: ($) => $.evolve({ confirm: null, confirmError: null }).emit(RoundWorkspaceEvents.Deleted()),
    RemovedEntry: ($, { entryId }) =>
      $.evolve({
        confirm: null,
        confirmError: null,
        selectedEntryIds: $.model.selectedEntryIds.filter((id) => id !== entryId),
        lastSelectedEntryId: $.model.lastSelectedEntryId === entryId ? null : $.model.lastSelectedEntryId,
      }).run(toastSuccess("Removed entry from round")),
    ConfirmFailed: ($, { message }) => $.evolve({ confirmError: message }),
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
        const round = rounds.find((item) => item.id === h.props.roundId);

        if (!round) {
          return RouteNotFound(h);
        }

        const topics = AsyncResult.isSuccess(h.queries.topics) ? h.queries.topics.value : [];
        const classes = AsyncResult.isSuccess(h.queries.classes) ? h.queries.classes.value : [];
        const divisions = AsyncResult.isSuccess(h.queries.divisions) ? h.queries.divisions.value : [];
        const rawResults = AsyncResult.isSuccess(h.queries.results) ? h.queries.results.value : [];
        const resultsLoaded = AsyncResult.isSuccess(h.queries.results);
        const canWrite = organization.permissions.includes("judging:write");
        const now = new Date(h.reads.now);
        const state = roundState(round, now);
        const unitLabel = round.target === "series" ? "series" : "photo";

        const busyAction =
          h.isRunning(OpenRound) ||
          h.isRunning(CloseRound) ||
          h.isRunning(ReopenRound) ||
          h.isRunning(SyncRoundEntries);

        const displayedResults = filterResultsByJuror(rawResults, model.jurorFilterId);
        const ranks = resultRanks(displayedResults, round.ranking !== "none");
        const topTied = model.jurorFilterId === null ? tiedForTop(rawResults) : [];
        const tiedIds = new Set(topTied.map((item) => item.entry_id));
        const selectedSet = new Set(model.selectedEntryIds);
        const selectedCount = model.selectedEntryIds.length;
        const selectionActive = selectedCount > 0;
        const maxPicks = displayedResults.reduce((max, item) => Math.max(max, item.picks), 0);
        const showTopicPill = topics.length > 1 && round.scope !== "topic";

        const minRefCols =
          (competition.reference_prefix ? competition.reference_prefix.length + 1 : 0) +
          (competition.reference_digits ?? 0) +
          1;

        const refCols = displayedResults.reduce(
          (max, item) => Math.max(max, formatReference(competition, item.participant_reference).length + 1),
          Math.max(4, minRefCols),
        );

        const toSeedEntries = (items: ReadonlyArray<Result>): Array<CustomSeedEntry> =>
          items.map((item) => ({
            id: item.entry_id,
            submissionId: item.submission_id,
            participantId: item.participant_id,
            label: `${fullName({ first_name: item.participant_first_name, last_name: item.participant_last_name })} (#${formatReference(competition, item.participant_reference)})`,
          }));

        const standalone = h.props.layout === "standalone";

        const headerMenuItems: Array<ActionMenuItem> = [
          { value: "edit", label: "Edit round" },
          ...(state === "Open" && round.scope !== "custom" ? [{ value: "sync", label: "Sync new submissions" }] : []),
          ...(!standalone
            ? [
                { value: "new-peer", label: "New participant vote" },
                { value: "new-jury", label: "New jury round" },
              ]
            : []),
          { value: "delete", label: "Delete round", destructive: true },
        ];

        const backHref = AppRoute.EventJudging.href({
          params: { orgSlug: h.props.orgSlug, eventSlug: h.props.eventSlug },
          search: {},
        });

        const summaryText = roundSummaryText(round, { topics, classes, divisions });

        const closesLabel =
          round.closes_at && state === "Open" ? formatIn(round.closes_at, competition.time_zone) : null;

        const primaryLifecycleButton = Match.value(state).pipe(
          Match.when("Draft", () =>
            UiButton(h, {
              variant: "solid",
              pending: busyAction,
              disabled: round.entries === 0,
              title: round.entries === 0 ? "No submissions in this round yet" : undefined,
              onClick: RoundPageMessage.OpenRoundNow(),
              children: round.voters === "participants" ? "Start voting" : "Open round",
            }),
          ),
          Match.when("Open", () =>
            UiButton(h, {
              variant: "outline",
              pending: busyAction,
              onClick: RoundPageMessage.CloseRoundNow(),
              children: round.voters === "participants" ? "Close voting" : "Close round",
            }),
          ),
          Match.when("Closed", () =>
            UiButton(h, {
              variant: "outline",
              pending: busyAction,
              onClick: RoundPageMessage.ReopenRoundNow(),
              children: "Reopen",
            }),
          ),
          Match.exhaustive,
        );

        const confirmCopy = model.confirm
          ? Match.value(model.confirm).pipe(
              Match.when({ kind: "delete-round" }, () => ({
                title: `Delete "${round.name}"?`,
                description:
                  "This removes the round and hides its ballots from voters. Submitted photos are untouched.",
                action: "Delete round",
              })),
              Match.when({ kind: "remove-entry" }, ({ label }) => ({
                title: `Remove ${label}?`,
                description:
                  "This removes the entry from this round and clears any votes cast for it. The original submission stays intact.",
                action: "Remove from round",
              })),
              Match.exhaustive,
            )
          : { title: "", description: "", action: "Confirm" };

        return h.div
          .class(standalone ? "mx-auto flex w-full max-w-5xl flex-col gap-6 pb-16" : "flex flex-col gap-6 pb-16")
          .children(
            h.div.class("flex flex-col gap-3").children(
              standalone
                ? h.a
                    .attr("href", backHref)
                    .class(
                      "inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground no-underline hover:text-foreground",
                    )
                    .children(IconArrowLeft(h, { size: 14 }), "All rounds")
                : null,
              h.header.class("flex flex-wrap items-start justify-between gap-x-6 gap-y-4").children(
                h.div
                  .class("flex min-w-0 flex-1 flex-col gap-1")
                  .children(
                    h.div
                      .class("flex flex-wrap items-center gap-2.5")
                      .children(
                        h.h1
                          .class("text-[1.375rem] leading-7 font-semibold tracking-[-0.02em] wrap-anywhere")
                          .children(round.name),
                        RoundStateBadge(h, round, h.reads.now),
                        standalone
                          ? h.span
                              .class("rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground")
                              .children(round.voters === "jury" ? "Jury" : "Participants")
                          : null,
                      ),
                    h.div
                      .class("flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground")
                      .children(
                        h.p.children(summaryText),
                        closesLabel
                          ? h.span
                              .class("inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums")
                              .children(IconClock(h, { size: 13 }), `Closes ${closesLabel}`)
                          : null,
                      ),
                  ),
                round.voters === "participants" || canWrite
                  ? h.div.class("flex shrink-0 flex-wrap items-center gap-2").children(
                      round.voters === "participants"
                        ? PeerTurnoutTrigger(h, {
                            voted: round.voted,
                            eligibleVoters: round.eligible_voters,
                            onClick: RoundPageMessage.SetVotersSheetOpen({ open: true }),
                          })
                        : null,
                      canWrite ? primaryLifecycleButton : null,
                      canWrite
                        ? ActionsMenuView(h, {
                            key: "round-header-menu",
                            open: model.headerMenuOpen,
                            label: "Round actions",
                            items: headerMenuItems,
                            onOpenChange: (open) => RoundPageMessage.SetHeaderMenu({ open }),
                            onPick: (action) => RoundPageMessage.PickHeaderMenu({ action }),
                          })
                        : null,
                    )
                  : null,
              ),
            ),
            round.voters === "jury"
              ? h.section.class("flex flex-col gap-3 rounded-2xl border border-border bg-card p-5").children(
                  h.div.class("flex items-center justify-between gap-3").children(
                    h.div
                      .class("flex flex-col gap-0.5")
                      .children(
                        h.h2.class("text-sm font-semibold").children("Judges"),
                        h.p
                          .class("text-xs text-muted-foreground")
                          .children(`${round.voted} of ${round.eligible_voters} submitted`),
                      ),
                    canWrite
                      ? UiButton(h, {
                          variant: "outline",
                          class: "h-8 gap-1.5 px-3 text-xs",
                          onClick: RoundPageMessage.OpenJurorsDialog({
                            currentIds: round.jurors.map((item) => item.juror_id),
                          }),
                          children: [IconUserPlus(h, { size: 14 }), "Manage judges"],
                        })
                      : null,
                  ),
                  round.jurors.length === 0
                    ? h.p
                        .class("text-xs text-muted-foreground")
                        .children(
                          "No judges assigned to this round yet. Click Manage judges to pick or invite someone.",
                        )
                    : h.div.class("grid grid-cols-1 gap-2 sm:grid-cols-2").children(
                        ...round.jurors.map((juror) => {
                          const jurorHref = AppRoute.EventJudgingJuror.href({
                            params: {
                              orgSlug: h.props.orgSlug,
                              eventSlug: h.props.eventSlug,
                              jurorId: juror.juror_id,
                            },
                          });

                          return h.div
                            .key(juror.juror_id)
                            .class(
                              "flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/25 px-3.5 py-2.5",
                            )
                            .children(
                              h.div
                                .class("flex min-w-0 flex-col")
                                .children(
                                  h.a
                                    .attr("href", jurorHref)
                                    .class("truncate text-sm font-medium text-foreground no-underline hover:underline")
                                    .children(juror.name),
                                  h.span
                                    .class("text-xs text-muted-foreground")
                                    .children(
                                      juror.submitted_at
                                        ? "Submitted"
                                        : juror.votes > 0
                                          ? `${juror.votes} of ${round.shortlist_size} picked`
                                          : juror.last_seen_at
                                            ? "Opened link, 0 picked"
                                            : "Not opened yet",
                                    ),
                                ),
                              h.div.class("flex shrink-0 items-center gap-1.5").children(
                                juror.submitted_at
                                  ? h.span
                                      .class(
                                        "inline-flex items-center gap-1 rounded-full bg-leaf/15 px-2 py-0.5 text-[11px] font-medium text-foreground",
                                      )
                                      .children(IconCheck(h, { size: 11, class: "text-leaf" }), "Done")
                                  : null,
                                canWrite && state === "Open" && juror.submitted_at
                                  ? UiButton(h, {
                                      variant: "ghost",
                                      class: "h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground",
                                      title: "Unlock this judge's ballot so they can adjust their picks",
                                      onClick: RoundPageMessage.UnlockBallot({
                                        jurorId: juror.juror_id,
                                        jurorName: juror.name,
                                      }),
                                      children: [IconLockOpen(h, { size: 13 }), "Unlock"],
                                    })
                                  : null,
                              ),
                            );
                        }),
                      ),
                )
              : null,
            h.section.class("flex flex-col gap-4").children(
              h.div.class("flex flex-wrap items-center justify-between gap-3").children(
                h.div
                  .class("flex items-center gap-2")
                  .children(
                    h.h2.class("text-base font-semibold tracking-tight").children("Results"),
                    resultsLoaded
                      ? h.span
                          .class("font-mono text-xs text-muted-foreground tabular-nums")
                          .children(plural(rawResults.length, "entry"))
                      : null,
                  ),
                round.voters === "jury" && round.jurors.length > 1
                  ? h.div.class("inline-flex flex-wrap items-center gap-1 rounded-full bg-muted/70 p-1").children(
                      h.button
                        .key("filter-all")
                        .attr("type", "button")
                        .class(
                          `rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                            model.jurorFilterId === null
                              ? "bg-card text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          }`,
                        )
                        .on("click", RoundPageMessage.SetJurorFilter({ jurorId: null }))
                        .children("All judges"),
                      ...round.jurors.map((juror) =>
                        h.button
                          .key(`filter-${juror.juror_id}`)
                          .attr("type", "button")
                          .class(
                            `rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                              model.jurorFilterId === juror.juror_id
                                ? "bg-card text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`,
                          )
                          .on("click", RoundPageMessage.SetJurorFilter({ jurorId: juror.juror_id }))
                          .children(juror.name),
                      ),
                    )
                  : null,
              ),
              topTied.length > 1 && canWrite
                ? h.div
                    .class(
                      "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/50 px-4 py-3",
                    )
                    .children(
                      h.div
                        .class("flex items-center gap-2.5 text-sm")
                        .children(
                          IconSparkles(h, { size: 16, class: "shrink-0 text-foreground" }),
                          h.span
                            .class("font-medium")
                            .children(
                              `${topTied.length} ${round.target === "series" ? "series" : "photos"} are tied at the top.`,
                            ),
                        ),
                      UiButton(h, {
                        variant: "solid",
                        class: "h-8 gap-1.5 px-3 text-xs",
                        onClick: RoundPageMessage.OpenRoundDialog({
                          mode: {
                            kind: "followup",
                            sourceRound: round,
                            entries: toSeedEntries(topTied),
                            isTiebreaker: true,
                          },
                        }),
                        children: "Start tiebreaker",
                      }),
                    )
                : null,
              state === "Draft" && round.scope !== "custom"
                ? h.div
                    .class(
                      "rounded-2xl border border-dashed border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground",
                    )
                    .children(
                      round.entries > 0
                        ? `${plural(round.entries, unitLabel)} ready. Open this round when you want voting to start.`
                        : "No submissions match this round yet. Entries will appear here once photos are submitted and the round opens.",
                    )
                : !resultsLoaded
                  ? RoutePending(h)
                  : displayedResults.length === 0
                    ? h.div
                        .class(
                          "rounded-2xl border border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground",
                        )
                        .children("No entries in this round.")
                    : h.div
                        .class(
                          "flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card",
                        )
                        .children(
                          ...displayedResults.map((entry, index) => {
                            const rank = ranks[index] ?? index + 1;
                            const checked = selectedSet.has(entry.entry_id);
                            const isTied = tiedIds.has(entry.entry_id);

                            const photographer = fullName({
                              first_name: entry.participant_first_name,
                              last_name: entry.participant_last_name,
                            });

                            const ref = formatReference(competition, entry.participant_reference);

                            const participantHref = AppRoute.EventParticipant.href({
                              params: {
                                orgSlug: h.props.orgSlug,
                                eventSlug: h.props.eventSlug,
                                participantId: entry.participant_id,
                              },
                            });

                            const voteUnit =
                              round.voters === "participants"
                                ? entry.picks === 1
                                  ? "vote"
                                  : "votes"
                                : entry.picks === 1
                                  ? "pick"
                                  : "picks";

                            let checkboxButton = h.button
                              .attr("type", "button")
                              .attr("role", "checkbox")
                              .attr("data-slot", "checkbox")
                              .attr("aria-checked", checked ? "true" : "false")
                              .attr("aria-label", `Select ${photographer}`)
                              .on("click", (ev) =>
                                RoundPageMessage.ToggleEntry({ entryId: entry.entry_id, shift: ev.shift }),
                              );

                            if (checked) {
                              checkboxButton = checkboxButton.attr("data-checked", "");
                            }

                            const checkboxSlot = h.div
                              .class("relative flex size-7 shrink-0 items-center justify-center")
                              .children(
                                h.span
                                  .attr("aria-hidden", canWrite ? "true" : undefined)
                                  .class(
                                    `font-mono text-xs tabular-nums ${
                                      rank === 1 && entry.picks > 0
                                        ? "font-semibold text-foreground"
                                        : "text-muted-foreground"
                                    } ${
                                      canWrite
                                        ? selectionActive
                                          ? "opacity-0"
                                          : "transition-opacity duration-100 group-focus-within:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-0 [@media(pointer:coarse)]:hidden"
                                        : ""
                                    }`,
                                  )
                                  .children(String(rank)),
                                canWrite
                                  ? h.span
                                      .class(
                                        `absolute inset-0 flex items-center justify-center transition-opacity duration-100 ${
                                          selectionActive || checked
                                            ? "opacity-100"
                                            : "opacity-0 group-focus-within:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100"
                                        }`,
                                      )
                                      .children(
                                        checkboxButton.children(
                                          checked
                                            ? h.span
                                                .attr("data-slot", "checkbox-indicator")
                                                .children(IconCheck(h, { size: 12, stroke: 3 }))
                                            : null,
                                        ),
                                      )
                                  : null,
                              );

                            let rowBody = h.div.class(
                              `flex min-w-0 flex-1 items-center justify-between gap-3 ${
                                selectionActive && canWrite ? "cursor-pointer" : ""
                              }`,
                            );

                            if (selectionActive && canWrite) {
                              rowBody = rowBody.on("click", (ev) =>
                                RoundPageMessage.ToggleEntry({ entryId: entry.entry_id, shift: ev.shift }),
                              );
                            }

                            let row = h.div
                              .key(entry.entry_id)
                              .class(
                                `group flex items-center gap-3 px-3.5 py-2.5 transition-colors duration-100 ${
                                  checked ? "bg-foreground/[0.045]" : "hover:bg-muted/35"
                                } ${selectionActive && canWrite ? "select-none" : ""}`,
                              );

                            if (checked) {
                              row = row.attr("data-selected", "");
                            }

                            return row.children(
                              checkboxSlot,
                              rowBody.children(
                                h.div.class("flex min-w-0 flex-1 items-center gap-3").children(
                                  entry.thumb_url
                                    ? h.img
                                        .attr("src", entry.thumb_url)
                                        .attr("alt", `${photographer} #${ref}`)
                                        .attr("loading", "lazy")
                                        .class(
                                          "h-10 w-[54px] shrink-0 rounded-md bg-muted object-cover ring-1 ring-foreground/10",
                                        )
                                    : h.div
                                        .class(
                                          "flex h-10 w-[54px] shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground/50 ring-1 ring-foreground/10",
                                        )
                                        .children(IconPhoto(h, { size: 15 })),
                                  h.div.class("flex min-w-0 flex-1 flex-col gap-1").children(
                                    h.div.class("flex min-w-0 items-center gap-2.5").children(
                                      h.span
                                        .attr("title", `Entry #${String(entry.number).padStart(2, "0")}`)
                                        .class(
                                          "shrink-0 font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums",
                                        )
                                        .style({ minWidth: `${refCols}ch` })
                                        .children(`#${ref}`),
                                      selectionActive
                                        ? h.span
                                            .class("truncate text-sm font-medium text-foreground")
                                            .children(photographer)
                                        : h.a
                                            .attr("href", participantHref)
                                            .class(
                                              "truncate text-sm font-medium text-foreground no-underline hover:underline",
                                            )
                                            .children(photographer),
                                    ),
                                    entry.juror_votes.length > 0
                                      ? h.div.class("flex flex-wrap items-center gap-1.5").children(
                                          ...entry.juror_votes.map((vote) =>
                                            h.span
                                              .key(`${entry.entry_id}-${vote.juror_id}`)
                                              .class(
                                                "inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground",
                                              )
                                              .children(
                                                vote.rank === 1
                                                  ? IconCrownFilled(h, { size: 11, class: "text-amber-500" })
                                                  : null,
                                                vote.rank !== null
                                                  ? `${vote.juror_name} #${vote.rank}`
                                                  : vote.juror_name,
                                                vote.note
                                                  ? h.span
                                                      .class("inline-flex items-center gap-0.5 text-muted-foreground")
                                                      .children(IconMessage(h, { size: 11 }), `“${vote.note}”`)
                                                  : null,
                                              ),
                                          ),
                                        )
                                      : null,
                                  ),
                                ),
                                h.div.class("flex shrink-0 items-center gap-2.5").children(
                                  showTopicPill && entry.topic_name
                                    ? h.span
                                        .class(
                                          "hidden rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[11px] text-muted-foreground md:inline-flex",
                                        )
                                        .children(
                                          entry.topic_position
                                            ? `${entry.topic_position}. ${entry.topic_name}`
                                            : entry.topic_name,
                                        )
                                    : null,
                                  isTied
                                    ? h.span
                                        .class(
                                          "inline-flex items-center rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300",
                                        )
                                        .children("Tied")
                                    : null,
                                  entry.top_picks > 0 && round.ranking !== "none"
                                    ? h.span
                                        .attr("title", `${entry.top_picks} #1 picks`)
                                        .class(
                                          "inline-flex items-center gap-1 font-mono text-xs text-muted-foreground tabular-nums",
                                        )
                                        .children(
                                          IconCrownFilled(h, { size: 11, class: "text-amber-500" }),
                                          String(entry.top_picks),
                                        )
                                    : null,
                                  maxPicks > 0
                                    ? h.span
                                        .attr("aria-hidden", "true")
                                        .class(
                                          "hidden h-1 w-14 shrink-0 overflow-hidden rounded-full bg-foreground/10 sm:block",
                                        )
                                        .children(
                                          entry.picks > 0
                                            ? h.span.class("block h-full rounded-full bg-foreground").style({
                                                width: `${Math.max(8, Math.round((entry.picks / maxPicks) * 100))}%`,
                                              })
                                            : null,
                                        )
                                    : null,
                                  h.span
                                    .class(
                                      `min-w-16 text-end text-xs tabular-nums ${
                                        entry.picks > 0 ? "text-muted-foreground" : "text-muted-foreground/50"
                                      }`,
                                    )
                                    .children(
                                      h.span
                                        .class(
                                          entry.picks > 0
                                            ? "font-mono text-[13px] font-semibold text-foreground"
                                            : "font-mono text-[13px]",
                                        )
                                        .children(String(entry.picks)),
                                      ` ${voteUnit}`,
                                    ),
                                ),
                              ),
                              canWrite && state !== "Closed"
                                ? h.button
                                    .attr("type", "button")
                                    .attr("aria-label", `Remove ${photographer} from round`)
                                    .attr("title", "Remove entry from this round")
                                    .class(
                                      "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground/70 opacity-0 transition-[opacity,background-color,color] duration-100 group-focus-within:opacity-100 hover:bg-destructive/10 hover:text-destructive [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100",
                                    )
                                    .on(
                                      "click",
                                      RoundPageMessage.AskConfirm({
                                        target: {
                                          kind: "remove-entry",
                                          entryId: entry.entry_id,
                                          label: `${photographer} (#${ref})`,
                                        },
                                      }),
                                    )
                                    .children(IconTrash(h, { size: 14 }))
                                : null,
                            );
                          }),
                        ),
            ),
            canWrite
              ? h.div
                  .attr("aria-live", "polite")
                  .attr("aria-atomic", "true")
                  .class("sr-only")
                  .children(selectionActive ? `${selectedCount} selected. Press Escape to clear.` : "")
              : null,
            canWrite && selectionActive
              ? h.div
                  .attr("role", "region")
                  .attr("aria-label", "Selected entries actions")
                  .class(
                    "sticky bottom-4 z-30 mx-auto flex w-fit max-w-full items-center gap-3 rounded-full border border-border bg-card px-4 py-2.5 shadow-lg transition-[opacity,transform] duration-160 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-2 motion-safe:starting:scale-[0.98] motion-reduce:transition-opacity",
                  )
                  .children(
                    h.span.class("text-xs font-medium tabular-nums").children(`${selectedCount} selected`),
                    UiButton(h, {
                      variant: "ghost",
                      class: "h-7 px-2.5 text-xs",
                      title: "Clear selection (Esc)",
                      onClick: RoundPageMessage.ClearSelection(),
                      children: "Clear",
                    }),
                    UiButton(h, {
                      variant: "solid",
                      class: "h-8 gap-1.5 px-3.5 text-xs",
                      onClick: RoundPageMessage.OpenRoundDialog({
                        mode: {
                          kind: "followup",
                          sourceRound: round,
                          entries: toSeedEntries(rawResults.filter((item) => selectedSet.has(item.entry_id))),
                          isTiebreaker: selectedCount <= 4,
                        },
                      }),
                      children: [IconPlus(h, { size: 14 }), "New round with selected"],
                    }),
                  )
              : null,
            FormDialogView(h, {
              key: "round-jurors-dialog",
              open: model.jurorsDialogOpen,
              title: `Judges for ${round.name}`,
              description: "Pick one or more judges, or invite a new judge right here.",
              onOpenChange: (open) => RoundPageMessage.SetJurorsDialogOpen({ open }),
              children: h.div.class("flex flex-col gap-4").children(
                jurors.length > 0
                  ? h.div.class("flex flex-col gap-1 rounded-lg border border-border p-2.5").children(
                      ...jurors.map((juror) => {
                        const checked = model.draftJurorIds.includes(juror.id);

                        return h.label
                          .key(juror.id)
                          .class(
                            "flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50",
                          )
                          .children(
                            h.span.class("flex items-center gap-2.5 text-sm").children(
                              UiCheckbox(h, {
                                key: `manage-juror-${juror.id}`,
                                checked,
                                onToggle: RoundPageMessage.ToggleDraftJuror({ jurorId: juror.id }),
                              }),
                              h.span.class("font-medium").children(juror.name),
                            ),
                            h.span.class("truncate text-xs text-muted-foreground").children(juror.email ?? "Link only"),
                          );
                      }),
                    )
                  : h.p.class("text-xs text-muted-foreground").children("No judges invited yet."),
                h.div.class("flex flex-col gap-2").children(
                  h.button
                    .attr("type", "button")
                    .class(
                      "inline-flex w-fit items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground",
                    )
                    .on("click", RoundPageMessage.ToggleInlineJudge({ open: !model.inlineJudgeOpen }))
                    .children(IconUserPlus(h, { size: 14 }), model.inlineJudgeOpen ? "Cancel" : "Invite new judge"),
                  model.inlineJudgeOpen
                    ? h.div
                        .class("flex flex-col gap-2 rounded-lg border border-dashed border-border bg-muted/40 p-3")
                        .children(
                          h.div.class("grid grid-cols-1 gap-2 sm:grid-cols-2").children(
                            UiInput(h, {
                              placeholder: "Judge name",
                              value: model.inlineJudgeName,
                              onInput: (value) => RoundPageMessage.SetInlineJudgeName({ value }),
                            }),
                            UiInput(h, {
                              type: "email",
                              placeholder: "Email (optional)",
                              value: model.inlineJudgeEmail,
                              onInput: (value) => RoundPageMessage.SetInlineJudgeEmail({ value }),
                            }),
                          ),
                          FormError(h, model.inlineJudgeError),
                          h.div.class("flex justify-end").children(
                            UiButton(h, {
                              variant: "raised",
                              class: "h-8 px-3 text-xs",
                              pending: h.isRunning(InviteJuror),
                              disabled: !model.inlineJudgeName.trim(),
                              onClick: RoundPageMessage.SubmitInlineJudge(),
                              children: [IconPlus(h, { size: 14 }), "Add & copy link"],
                            }),
                          ),
                        )
                    : null,
                ),
                h.div.class("flex justify-end gap-2 pt-1").children(
                  UiButton(h, {
                    variant: "ghost",
                    onClick: RoundPageMessage.SetJurorsDialogOpen({ open: false }),
                    children: "Cancel",
                  }),
                  UiButton(h, {
                    variant: "solid",
                    pending: h.isRunning(SetRoundJurors),
                    onClick: RoundPageMessage.SaveJurors(),
                    children: "Save judges",
                  }),
                ),
              ),
            }),
            RoundFormDialog(h, {
              key: "round-page-form-dialog",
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
                Closed: () => RoundPageMessage.CloseRoundDialog(),
                Saved: ({ round: saved }) => RoundPageMessage.RoundSaved({ round: saved }),
              },
            }),
            ConfirmDialogView(h, {
              key: "round-page-confirm",
              open: model.confirm !== null,
              title: confirmCopy.title,
              description: confirmCopy.description,
              action: confirmCopy.action,
              pending: h.isRunning(DeleteRound) || h.isRunning(RemoveRoundEntry),
              error: model.confirmError,
              onOpenChange: (open) => RoundPageMessage.SetConfirmOpen({ open }),
              onConfirm: RoundPageMessage.RunConfirm(),
            }),
            round.voters === "participants"
              ? PeerVotersSheet(h, {
                  key: `peer-voters-${round.id}`,
                  props: {
                    orgSlug: h.props.orgSlug,
                    competitionId: h.props.competitionId,
                    roundId: round.id,
                    competition,
                    voted: round.voted,
                    eligibleVoters: round.eligible_voters,
                    open: model.votersSheetOpen,
                  },
                  onEmit: {
                    Closed: () => RoundPageMessage.SetVotersSheetOpen({ open: false }),
                  },
                })
              : null,
          );
      },
    });
  },
});

const RoundRouteMessage = UiSchema.TaggedEnum({
  OpenFollowup: { roundId: Schema.String },
  ReturnToJudging: {},
});

export const RoundPage = Html.component({
  name: "RoundPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.String,
    eventSlug: Schema.String,
    roundId: Schema.String,
  }),
  model: Schema.Struct({}),
  message: RoundRouteMessage,
  queries: {
    rounds: {
      query: RoundsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: () => ({}),
  head: ({ queries, props }) => {
    const round = AsyncResult.isSuccess(queries.rounds)
      ? queries.rounds.value.find((item) => item.id === props.roundId)
      : undefined;

    return [Head.title(round ? `${round.name} · Judging · Blikka` : "Round · Judging · Blikka")];
  },
  update: {
    OpenFollowup: ($, { roundId }) =>
      $.run(
        AppNavigation.EventJudgingRound.push({
          params: {
            orgSlug: $.props.orgSlug,
            eventSlug: $.props.eventSlug,
            roundId,
          },
        }).pipe(Command.asNoop),
      ),
    ReturnToJudging: ($) =>
      $.run(
        AppNavigation.EventJudging.push({
          params: { orgSlug: $.props.orgSlug, eventSlug: $.props.eventSlug },
          search: {},
        }).pipe(Command.asNoop),
      ),
  },
  view: (h) =>
    RoundWorkspace(h, {
      key: h.props.roundId,
      props: {
        organizationId: h.props.organizationId,
        orgSlug: h.props.orgSlug,
        competitionId: h.props.competitionId,
        eventSlug: h.props.eventSlug,
        roundId: h.props.roundId,
        layout: "standalone",
      },
      onEmit: {
        FollowupCreated: ({ roundId }) => RoundRouteMessage.OpenFollowup({ roundId }),
        Deleted: () => RoundRouteMessage.ReturnToJudging(),
      },
    }),
});
