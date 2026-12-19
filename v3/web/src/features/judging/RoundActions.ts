import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import { DeleteRound, OpenRound, type Round, UpdateRound } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { NowShared } from "@/lib/now.ts";
import { roundLabel, roundState } from "@/lib/rounds.ts";
import { windowChange } from "@/lib/window.ts";
import { AppNavigation } from "@/routes/routes.ts";
import { EditRoundDialog } from "./EditRoundDialog.ts";

const ConfirmTargetSchema = Schema.Literals(["open", "close", "delete"]);

const RoundActionsProps = Schema.Struct({
  round: trustedJson<Round>(),
  rounds: Schema.optionalKey(trustedJson<ReadonlyArray<Round>>()),
  competition: trustedJson<Competition>(),
  topics: trustedJson<ReadonlyArray<Topic>>(),
  classes: trustedJson<ReadonlyArray<Class>>(),
  divisions: trustedJson<ReadonlyArray<Division>>(),
  compact: Schema.optionalKey(Schema.Boolean),
});

const RoundActionsModel = Schema.Struct({
  menuOpen: Schema.Boolean,
  confirming: Schema.NullOr(ConfirmTargetSchema),
  updateError: Schema.Boolean,
  confirmError: Schema.NullOr(Schema.String),
});

const RoundActionsMessage = UiSchema.TaggedEnum({
  SetMenuOpen: { open: Schema.Boolean },
  PickedMenuAction: { value: Schema.String },
  SetConfirming: { target: Schema.NullOr(ConfirmTargetSchema) },
  ClickedToggleWindow: {},
  SucceededUpdate: {},
  FailedUpdate: {},
  ConfirmedOpen: {},
  SucceededOpen: {},
  FailedOpen: { error: ApiError },
  ConfirmedDelete: {},
  SucceededDelete: {},
  FailedDelete: {},
});

export const RoundActions = Html.component({
  name: "RoundActions",
  props: RoundActionsProps,
  model: RoundActionsModel,
  message: RoundActionsMessage,
  reads: { now: NowShared },
}).make({
  init: () => ({
    menuOpen: false,
    confirming: null,
    updateError: false,
    confirmError: null,
  }),
  update: {
    SetMenuOpen: ($, { open }) => $.evolve({ menuOpen: open }),
    PickedMenuAction: ($, { value }) => {
      if (value === "delete") {
        return $.evolve({ menuOpen: false, confirming: "delete", confirmError: null });
      }

      if (value === "close") {
        return $.evolve({ menuOpen: false, confirming: "close", confirmError: null });
      }

      if (value === "reopen") {
        return $.evolve({ menuOpen: false, updateError: false }).run(
          UpdateRound.make({
            competitionId: $.props.round.competition_id,
            roundId: $.props.round.id,
            body: windowChange.closed(),
          }).pipe(
            Command.match({
              onSuccess: () => RoundActionsMessage.SucceededUpdate(),
              onFailure: () => RoundActionsMessage.FailedUpdate(),
            }),
          ),
        );
      }

      return $.evolve({ menuOpen: false });
    },
    SetConfirming: ($, { target }) => $.evolve({ confirming: target, confirmError: null, menuOpen: false }),
    ClickedToggleWindow: ($) => {
      const state = roundState($.props.round, new Date($.reads.now));

      if (state !== "Open" && state !== "Closed") {
        return $.model;
      }

      const body = state === "Open" ? windowChange.open() : windowChange.closed();

      return $.evolve({ updateError: false }).run(
        UpdateRound.make({
          competitionId: $.props.round.competition_id,
          roundId: $.props.round.id,
          body,
        }).pipe(
          Command.match({
            onSuccess: () => RoundActionsMessage.SucceededUpdate(),
            onFailure: () => RoundActionsMessage.FailedUpdate(),
          }),
        ),
      );
    },
    SucceededUpdate: ($) => $.evolve({ updateError: false, confirming: null, confirmError: null }),
    FailedUpdate: ($) =>
      $.evolve({
        updateError: $.model.confirming !== "close",
        confirmError: $.model.confirming === "close" ? "Couldn't close the round. Try again." : $.model.confirmError,
      }),
    ConfirmedOpen: ($) =>
      $.evolve({ confirmError: null }).run(
        OpenRound.make({
          competitionId: $.props.round.competition_id,
          roundId: $.props.round.id,
          closesAt: null,
        }).pipe(
          Command.match({
            onSuccess: () => RoundActionsMessage.SucceededOpen(),
            onFailure: (error) => RoundActionsMessage.FailedOpen({ error }),
          }),
        ),
      ),
    SucceededOpen: ($) => $.evolve({ confirming: null, confirmError: null }),
    FailedOpen: ($, { error }) => {
      const noun = $.props.round.target === "series" ? "series" : "photos";

      const message = errorText(
        error,
        { RoundHasNoEntries: `There are no ${noun} to vote on yet.` },
        "Couldn't open the round. Try again.",
      );

      return $.evolve({ confirmError: message });
    },
    ConfirmedDelete: ($) =>
      $.evolve({ confirmError: null }).run(
        DeleteRound.make({
          competitionId: $.props.round.competition_id,
          roundId: $.props.round.id,
        }).pipe(
          Command.match({
            onSuccess: () => RoundActionsMessage.SucceededDelete(),
            onFailure: () => RoundActionsMessage.FailedDelete(),
          }),
        ),
      ),
    SucceededDelete: ($) =>
      $.evolve({ confirming: null, confirmError: null }).run(
        AppNavigation.EventJudging.push({
          params: {
            organizationId: $.props.competition.organization_id,
            competitionId: $.props.competition.id,
          },
        }).pipe(Command.asNoop),
      ),
    FailedDelete: ($) => $.evolve({ confirmError: "Couldn't delete the round. Try again." }),
  },
  view: (h, model) => {
    const { round, rounds, competition, topics, classes, divisions, compact } = h.props;
    const now = new Date(h.reads.now);
    const state = roundState(round, now);
    const submitting = competitionStatus(competition, now) !== "Ended";
    const updating = h.isRunning(UpdateRound);
    const openingPending = h.isRunning(OpenRound);
    const deletingPending = h.isRunning(DeleteRound);
    const label = roundLabel(round, { topics, classes, divisions, rounds });

    const opening = submitting
      ? "Submissions are still open. Voting starts immediately for submitted entries."
      : "Voting starts immediately. You can close or reopen the round anytime.";

    const menuItems = [
      ...(compact && state === "Open" ? [{ value: "close", label: "Close round", disabled: updating }] : []),
      ...(compact && state === "Closed" ? [{ value: "reopen", label: "Reopen round", disabled: updating }] : []),
      { value: "delete", label: "Delete round", destructive: true },
    ];

    return h.div.style({ display: "contents" }).children(
      FormError(h, model.updateError && "Couldn't save. Try again."),
      state === "Draft"
        ? EditRoundDialog(h, {
            key: `edit-round-${round.id}`,
            props: {
              round,
              title: label,
              buttonLabel: "Edit",
            },
          })
        : null,
      state === "Draft"
        ? UiButton(h, {
            variant: "solid",
            onClick: RoundActionsMessage.SetConfirming({ target: "open" }),
            children: "Open round",
          })
        : null,
      !compact && state === "Open"
        ? UiButton(h, {
            disabled: updating,
            pending: updating,
            onClick: RoundActionsMessage.ClickedToggleWindow(),
            children: "Close now",
          })
        : null,
      !compact && state === "Closed"
        ? UiButton(h, {
            disabled: updating,
            pending: updating,
            onClick: RoundActionsMessage.ClickedToggleWindow(),
            children: "Reopen",
          })
        : null,
      ActionsMenuView(h, {
        key: "round-actions-menu",
        open: model.menuOpen,
        label: `Actions for ${label}`,
        items: menuItems,
        onOpenChange: (open) => RoundActionsMessage.SetMenuOpen({ open }),
        onPick: (value) => RoundActionsMessage.PickedMenuAction({ value }),
      }),
      ConfirmDialogView(h, {
        key: "confirm-open-round",
        open: model.confirming === "open",
        variant: "solid",
        title: `Open ${label}?`,
        description: opening,
        action: "Yes, open round",
        pending: openingPending,
        error: model.confirming === "open" ? model.confirmError : null,
        onOpenChange: (next) => RoundActionsMessage.SetConfirming({ target: next ? "open" : null }),
        onConfirm: RoundActionsMessage.ConfirmedOpen(),
      }),
      ConfirmDialogView(h, {
        key: "confirm-close-round",
        open: model.confirming === "close",
        title: `Close ${label}?`,
        description: "Voters won't be able to submit more votes until you reopen the round.",
        action: "Close round",
        pending: updating,
        error: model.confirming === "close" ? model.confirmError : null,
        onOpenChange: (next) => RoundActionsMessage.SetConfirming({ target: next ? "close" : null }),
        onConfirm: RoundActionsMessage.ClickedToggleWindow(),
      }),
      ConfirmDialogView(h, {
        key: "confirm-delete-round",
        open: model.confirming === "delete",
        title: `Delete ${label}?`,
        description: "Its ballots lose access, and its votes and results are gone from Blikka.",
        action: "Delete forever",
        pending: deletingPending,
        error: model.confirming === "delete" ? model.confirmError : null,
        onOpenChange: (next) => RoundActionsMessage.SetConfirming({ target: next ? "delete" : null }),
        onConfirm: RoundActionsMessage.ConfirmedDelete(),
      }),
    );
  },
});
