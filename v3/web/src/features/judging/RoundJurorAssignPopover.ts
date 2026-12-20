import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Popover } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { InviteJuror, type Juror, jurorLink } from "@/api/jurors.ts";
import { type Round, SetRoundJurors } from "@/api/rounds.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconPlus, IconUserPlus, IconUsers } from "@/components/icons.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import { copyWithToast, toastError } from "@/components/ui/toast.ts";
import { jurorInitials } from "./judging.logic.ts";

const AssignPopoverModel = Schema.Struct({
  open: Schema.Boolean,
  inviting: Schema.Boolean,
  name: Schema.String,
  email: Schema.String,
  error: Schema.NullOr(Schema.String),
});

const AssignPopoverMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  ToggleJuror: { jurorId: Schema.String },
  ToggleSucceeded: {},
  ToggleFailed: { message: Schema.String },
  StartInvite: {},
  CancelInvite: {},
  SetName: { value: Schema.String },
  SetEmail: { value: Schema.String },
  SubmitInvite: {},
  InviteSucceeded: { name: Schema.String, token: Schema.String },
  InviteFailed: { message: Schema.String },
});

const jurorInviteErrors = {
  JurorAlreadyInvited: "A judge with this email is already invited.",
};

export const RoundJurorAssignPopover = Html.component({
  name: "RoundJurorAssignPopover",
  props: Schema.Struct({
    competitionId: Schema.String,
    round: trustedJson<Round>(),
    jurors: trustedJson<ReadonlyArray<Juror>>(),
    canWrite: Schema.Boolean,
  }),
  model: AssignPopoverModel,
  message: AssignPopoverMessage,
}).make({
  init: () => ({
    open: false,
    inviting: false,
    name: "",
    email: "",
    error: null,
  }),
  update: {
    SetOpen: ($, { open }) =>
      open
        ? $.evolve({ open: true, error: null })
        : $.evolve({ open: false, inviting: false, name: "", email: "", error: null }),
    ToggleJuror: ($, { jurorId }) => {
      const currentIds = $.props.round.jurors.map((item) => item.juror_id);
      const exists = currentIds.includes(jurorId);
      const nextIds = exists ? currentIds.filter((id) => id !== jurorId) : [...currentIds, jurorId];

      return $.evolve({ error: null }).run(
        SetRoundJurors.make({
          competitionId: $.props.competitionId,
          roundId: $.props.round.id,
          jurorIds: nextIds,
        }).pipe(
          Command.match({
            onSuccess: () => AssignPopoverMessage.ToggleSucceeded(),
            onFailure: (cause) =>
              AssignPopoverMessage.ToggleFailed({
                message: errorText(cause, {}, "Could not update judges."),
              }),
          }),
        ),
      );
    },
    ToggleSucceeded: ($) => $.model,
    ToggleFailed: ($, { message }) => $.evolve({ error: message }).run(toastError(message)),
    StartInvite: ($) => $.evolve({ inviting: true, error: null }),
    CancelInvite: ($) => $.evolve({ inviting: false, name: "", email: "", error: null }),
    SetName: ($, { value }) => $.evolve({ name: value, error: null }),
    SetEmail: ($, { value }) => $.evolve({ email: value, error: null }),
    SubmitInvite: ($) => {
      const name = $.model.name.trim();

      if (!name) {
        return $.evolve({ error: "Enter a name for the judge." });
      }

      const email = $.model.email.trim();

      return $.evolve({ error: null }).run(
        InviteJuror.make({
          competitionId: $.props.competitionId,
          body: {
            name,
            email: email.length > 0 ? email : null,
            round_ids: [$.props.round.id],
          },
        }).pipe(
          Command.match({
            onSuccess: ({ juror, token }) => AssignPopoverMessage.InviteSucceeded({ name: juror.name, token }),
            onFailure: (cause) =>
              AssignPopoverMessage.InviteFailed({
                message: errorText(cause, jurorInviteErrors, "Could not invite judge."),
              }),
          }),
        ),
      );
    },
    InviteSucceeded: ($, { name, token }) =>
      $.evolve({ inviting: false, name: "", email: "", error: null }).run(
        copyWithToast(jurorLink(token), `Invited ${name} · link copied`, `Invited ${name}`),
      ),
    InviteFailed: ($, { message }) => $.evolve({ error: message }),
  },
  view: (h, model) => {
    const { round, jurors, canWrite } = h.props;

    if (round.voters === "participants") {
      return h.span
        .class(
          "inline-flex items-center gap-1.5 rounded-full bg-blue-hour/10 px-2.5 py-0.5 text-xs font-medium text-blue-hour-ink",
        )
        .children(IconUsers(h, { size: 13 }), "All participants");
    }

    const assigned = round.jurors;
    const assignedIds = new Set(assigned.map((item) => item.juror_id));

    const summaryContent =
      assigned.length === 0
        ? [IconPlus(h, { size: 12 }), h.span.children("Assign")]
        : [
            h.span
              .class("inline-flex items-center -space-x-1.5")
              .children(
                ...assigned
                  .slice(0, 3)
                  .map((item) =>
                    h.span
                      .key(item.juror_id)
                      .class(
                        "inline-flex size-5.5 items-center justify-center rounded-full border border-card bg-muted text-[10px] font-semibold text-foreground",
                      )
                      .children(jurorInitials(item.name)),
                  ),
              ),
            h.span
              .class("truncate")
              .children(
                assigned.length === 1
                  ? (assigned[0]!.name.split(" ")[0] ?? assigned[0]!.name)
                  : `${assigned.length} judges`,
              ),
          ];

    if (!canWrite) {
      if (assigned.length === 0) {
        return h.span.class("text-xs text-muted-foreground").children("Unassigned");
      }

      return h.span
        .class("inline-flex items-center gap-1.5 text-xs font-medium text-foreground")
        .children(...summaryContent);
    }

    const saving = h.isRunning(SetRoundJurors) || h.isRunning(InviteJuror);

    return Popover(h, {
      key: `assign-jurors-${round.id}`,
      props: {
        open: model.open,
        align: "start",
        sideOffset: 6,
      },
      onEmit: {
        RequestedOpen: () => AssignPopoverMessage.SetOpen({ open: true }),
        RequestedClose: () => AssignPopoverMessage.SetOpen({ open: false }),
        Settled: () => undefined,
      },
      view: (popover) => {
        const triggerClass =
          assigned.length === 0
            ? "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border bg-transparent px-2.5 text-xs font-medium text-muted-foreground hover:border-foreground/40 hover:bg-muted/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border)"
            : "inline-flex h-7 max-w-44 cursor-pointer items-center gap-1.5 rounded-full border border-transparent bg-transparent pl-1 pr-2.5 text-xs font-medium text-foreground hover:border-border hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border)";

        const trigger = h.button
          .attr("type", "button")
          .attr("data-slot", "popover-trigger")
          .attr("aria-label", `Assign judges to ${round.name}`)
          .class(triggerClass);

        return h.div.style({ display: "contents" }).children(
          popover.trigger({ element: trigger }).children(...summaryContent),
          popover.portal(h.div)?.children(
            popover.positioner(h.div.attr("data-slot", "popover-positioner")).children(
              popover
                .popup(h.div.attr("data-slot", "popover-content").attr("data-layout", "menu").class("w-64"))
                .children(
                  h.div
                    .attr("data-slot", "popover-header")
                    .children(
                      h.span.class("truncate").children(`Judges · ${round.name}`),
                      assigned.length > 0
                        ? h.span
                            .class("shrink-0 font-mono text-[11px] tabular-nums")
                            .children(`${assigned.length}/${jurors.length}`)
                        : null,
                    ),
                  jurors.length > 0
                    ? h.div
                        .attr("data-slot", "popover-list")
                        .class("max-h-56")
                        .children(
                          ...jurors.map((juror) => {
                            const checked = assignedIds.has(juror.id);

                            return h.button
                              .key(juror.id)
                              .attr("type", "button")
                              .attr("data-slot", "popover-item")
                              .attr("data-selected", checked ? "" : undefined)
                              .disabled(saving)
                              .on("click", AssignPopoverMessage.ToggleJuror({ jurorId: juror.id }))
                              .children(
                                h.span
                                  .class("flex min-w-0 items-center gap-2")
                                  .children(
                                    h.span
                                      .class(
                                        "inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground",
                                      )
                                      .children(jurorInitials(juror.name)),
                                    h.span.class("truncate").children(juror.name),
                                  ),
                                h.span
                                  .class(
                                    `inline-flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                                      checked
                                        ? "border-foreground bg-foreground text-background"
                                        : "border-foreground/25 bg-card"
                                    }`,
                                  )
                                  .children(checked ? IconCheck(h, { size: 11 }) : null),
                              );
                          }),
                        )
                    : h.p.attr("data-slot", "popover-empty").children("No judges invited yet."),
                  h.div.attr("data-slot", "popover-footer").children(
                    model.inviting
                      ? h.form
                          .class("flex flex-col gap-2 p-2")
                          .on("submit", () => AssignPopoverMessage.SubmitInvite(), { preventDefault: true })
                          .children(
                            UiInput(h, {
                              placeholder: "Judge name",
                              value: model.name,
                              onInput: (value) => AssignPopoverMessage.SetName({ value }),
                            }),
                            UiInput(h, {
                              type: "email",
                              placeholder: "Email (optional)",
                              value: model.email,
                              onInput: (value) => AssignPopoverMessage.SetEmail({ value }),
                            }),
                            FormError(h, model.error),
                            h.div.class("flex items-center justify-end gap-1.5 pt-0.5").children(
                              UiButton(h, {
                                variant: "ghost",
                                class: "h-7 px-2.5 text-xs",
                                onClick: AssignPopoverMessage.CancelInvite(),
                                children: "Cancel",
                              }),
                              UiButton(h, {
                                type: "submit",
                                variant: "solid",
                                pending: h.isRunning(InviteJuror),
                                disabled: !model.name.trim(),
                                class: "h-7 px-2.5 text-xs",
                                children: "Invite & assign",
                              }),
                            ),
                          )
                      : h.button
                          .attr("type", "button")
                          .attr("data-slot", "popover-item")
                          .class("justify-start text-muted-foreground hover:text-foreground")
                          .on("click", AssignPopoverMessage.StartInvite())
                          .children(IconUserPlus(h, { size: 14 }), "Invite new judge…"),
                  ),
                ),
            ),
          ),
        );
      },
    });
  },
});
