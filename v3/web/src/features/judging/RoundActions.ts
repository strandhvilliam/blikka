import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { DeleteRound, OpenRound, type Round, UpdateRound } from "@/api/rounds.ts";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { NowShared } from "@/lib/now.ts";
import { roundState } from "@/lib/rounds.ts";
import { windowChange } from "@/lib/window.ts";
import { AppNavigation } from "@/routes/routes.ts";

const ConfirmTargetSchema = Schema.Literals(["open", "delete"]);

const RoundActionsProps = Schema.Struct({
  round: trustedJson<Round>(),
  competition: trustedJson<Competition>(),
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
    PickedMenuAction: ($, { value }) =>
      value === "delete"
        ? $.evolve({ menuOpen: false, confirming: "delete", confirmError: null })
        : $.evolve({ menuOpen: false }),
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
    SucceededUpdate: ($) => $.evolve({ updateError: false }),
    FailedUpdate: ($) => $.evolve({ updateError: true }),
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
    const { round, competition } = h.props;
    const now = new Date(h.reads.now);
    const state = roundState(round, now);
    const submitting = competitionStatus(competition, now) !== "Ended";
    const noun = round.target === "series" ? "series" : "photos";
    const updating = h.isRunning(UpdateRound);
    const openingPending = h.isRunning(OpenRound);
    const deletingPending = h.isRunning(DeleteRound);

    const opening = round.source_round_id
      ? "Voting starts now. The round can't go back to a draft."
      : submitting
        ? `Submissions are still open. ${round.target === "series" ? "Participants who submit" : "Photos submitted"} after this won't be in the round, and it can't go back to a draft.`
        : `The round takes the ${noun} submitted so far. It can't go back to a draft.`;

    return h.div.style({ display: "contents" }).children(
      FormError(h, model.updateError && "Couldn't save. Try again."),
      state === "Draft"
        ? UiButton(h, {
            variant: "solid",
            onClick: RoundActionsMessage.SetConfirming({ target: "open" }),
            children: "Open round",
          })
        : null,
      state === "Open"
        ? UiButton(h, {
            disabled: updating,
            pending: updating,
            onClick: RoundActionsMessage.ClickedToggleWindow(),
            children: "Close now",
          })
        : null,
      state === "Closed"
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
        label: `Actions for ${round.name}`,
        items: [{ value: "delete", label: "Delete round", destructive: true }],
        onOpenChange: (open) => RoundActionsMessage.SetMenuOpen({ open }),
        onPick: (value) => RoundActionsMessage.PickedMenuAction({ value }),
      }),
      ConfirmDialogView(h, {
        key: "confirm-open-round",
        open: model.confirming === "open",
        variant: "solid",
        title: `Open ${round.name}?`,
        description: opening,
        action: "Yes, open round",
        pending: openingPending,
        error: model.confirming === "open" ? model.confirmError : null,
        onOpenChange: (next) => RoundActionsMessage.SetConfirming({ target: next ? "open" : null }),
        onConfirm: RoundActionsMessage.ConfirmedOpen(),
      }),
      ConfirmDialogView(h, {
        key: "confirm-delete-round",
        open: model.confirming === "delete",
        title: `Delete ${round.name}?`,
        description: "Its voters lose access, and its votes and results are gone from Blikka.",
        action: "Delete forever",
        pending: deletingPending,
        error: model.confirming === "delete" ? model.confirmError : null,
        onOpenChange: (next) => RoundActionsMessage.SetConfirming({ target: next ? "delete" : null }),
        onConfirm: RoundActionsMessage.ConfirmedDelete(),
      }),
    );
  },
});
