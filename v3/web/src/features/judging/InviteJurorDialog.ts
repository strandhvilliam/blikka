import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import { InviteJuror, type Juror, jurorLink, UpdateJuror } from "@/api/jurors.ts";
import { CreateRound, type Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconCopy, IconPlus } from "@/components/icons.ts";
import { UiButton, UiCheckbox, UiInput } from "@/components/ui/kit.ts";
import { copyWithToast, toastSuccess } from "@/components/ui/toast.ts";
import { uncoveredClasses, uncoveredTopics } from "./judging.logic.ts";

export type JurorDialogMode =
  | { readonly kind: "closed" }
  | { readonly kind: "invite"; readonly preselectRoundId?: string | undefined }
  | { readonly kind: "edit"; readonly juror: Juror };

const InviteJurorModel = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  roundIds: Schema.Array(Schema.String),
  error: Schema.NullOr(Schema.String),
  createdLink: Schema.NullOr(Schema.Struct({ name: Schema.String, url: Schema.String })),
});

const InviteJurorMessage = UiSchema.TaggedEnum({
  SetName: { value: Schema.String },
  SetEmail: { value: Schema.String },
  ToggleRound: { roundId: Schema.String },
  QuickCreateTopicRound: { topic: trustedJson<Topic>() },
  QuickCreateClassRound: { entryClass: trustedJson<Class>() },
  QuickRoundSucceeded: { round: trustedJson<Round>() },
  QuickRoundFailed: { message: Schema.String },
  Submit: {},
  InviteSucceeded: { juror: trustedJson<Juror>(), token: Schema.String },
  UpdateSucceeded: { juror: trustedJson<Juror>() },
  SaveFailed: { message: Schema.String },
  CopyCreatedLink: {},
  ResetFromProps: {},
  OpenChanged: { open: Schema.Boolean },
  RequestClose: {},
});

const InviteJurorEvents = UiSchema.TaggedEnum({
  Closed: {},
  Saved: {},
});

const initialModel = (mode: JurorDialogMode): typeof InviteJurorModel.Type => {
  if (mode.kind === "edit") {
    return {
      name: mode.juror.name,
      email: mode.juror.email ?? "",
      roundIds: mode.juror.rounds.map((r) => r.round_id),
      error: null,
      createdLink: null,
    };
  }

  return {
    name: "",
    email: "",
    roundIds: mode.kind === "invite" && mode.preselectRoundId ? [mode.preselectRoundId] : [],
    error: null,
    createdLink: null,
  };
};

const jurorErrorMessages = {
  JurorAlreadyInvited: "A judge with this email is already invited to the event.",
};

export const InviteJurorDialog = Html.component({
  name: "InviteJurorDialog",
  props: Schema.Struct({
    competitionId: Schema.String,
    mode: trustedJson<JurorDialogMode>(),
    rounds: trustedJson<ReadonlyArray<Round>>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    classes: trustedJson<ReadonlyArray<Class>>(),
  }),
  model: InviteJurorModel,
  message: InviteJurorMessage,
  events: InviteJurorEvents,
}).make({
  init: ({ props }) => initialModel(props.mode),
  onPropsChange: (props, previous) => (props.mode !== previous.mode ? InviteJurorMessage.ResetFromProps() : undefined),
  update: {
    ResetFromProps: ($) => initialModel($.props.mode),
    OpenChanged: ($, { open }) => (open ? $.model : $.emit(InviteJurorEvents.Closed())),
    SetName: ($, { value }) => $.evolve({ name: value, error: null }),
    SetEmail: ($, { value }) => $.evolve({ email: value, error: null }),
    ToggleRound: ($, { roundId }) => {
      const exists = $.model.roundIds.includes(roundId);
      const next = exists ? $.model.roundIds.filter((id) => id !== roundId) : [...$.model.roundIds, roundId];

      return $.evolve({ roundIds: next });
    },
    QuickCreateTopicRound: ($, { topic }) =>
      $.evolve({ error: null }).run(
        CreateRound.make({
          competitionId: $.props.competitionId,
          body: {
            name: `${topic.position}. ${topic.name}`,
            voters: "jury",
            scope: "topic",
            topic_id: topic.id,
            shortlist_size: 3,
            ranking: "ranked",
          },
        }).pipe(
          Command.match({
            onSuccess: (round) => InviteJurorMessage.QuickRoundSucceeded({ round }),
            onFailure: (cause) =>
              InviteJurorMessage.QuickRoundFailed({
                message: errorText(cause, {}, "Could not create round."),
              }),
          }),
        ),
      ),
    QuickCreateClassRound: ($, { entryClass }) =>
      $.evolve({ error: null }).run(
        CreateRound.make({
          competitionId: $.props.competitionId,
          body: {
            name: `${entryClass.name} series`,
            voters: "jury",
            scope: "class",
            class_id: entryClass.id,
            shortlist_size: 3,
            ranking: "ranked",
          },
        }).pipe(
          Command.match({
            onSuccess: (round) => InviteJurorMessage.QuickRoundSucceeded({ round }),
            onFailure: (cause) =>
              InviteJurorMessage.QuickRoundFailed({
                message: errorText(cause, {}, "Could not create round."),
              }),
          }),
        ),
      ),
    QuickRoundSucceeded: ($, { round }) => {
      const nextIds = $.model.roundIds.includes(round.id) ? $.model.roundIds : [...$.model.roundIds, round.id];

      return $.evolve({ roundIds: nextIds }).run(toastSuccess(`Created round "${round.name}"`));
    },
    QuickRoundFailed: ($, { message }) => $.evolve({ error: message }),
    Submit: ($) => {
      const name = $.model.name.trim();

      if (!name) {
        return $.model;
      }

      const email = $.model.email.trim() || null;

      if ($.props.mode.kind === "edit") {
        return $.evolve({ error: null }).run(
          UpdateJuror.make({
            competitionId: $.props.competitionId,
            jurorId: $.props.mode.juror.id,
            body: {
              name,
              email,
              round_ids: [...$.model.roundIds],
            },
          }).pipe(
            Command.match({
              onSuccess: (juror) => InviteJurorMessage.UpdateSucceeded({ juror }),
              onFailure: (cause) =>
                InviteJurorMessage.SaveFailed({
                  message: errorText(cause, jurorErrorMessages, "Could not save judge."),
                }),
            }),
          ),
        );
      }

      return $.evolve({ error: null }).run(
        InviteJuror.make({
          competitionId: $.props.competitionId,
          body: {
            name,
            email,
            round_ids: [...$.model.roundIds],
          },
        }).pipe(
          Command.match({
            onSuccess: ({ juror, token }) => InviteJurorMessage.InviteSucceeded({ juror, token }),
            onFailure: (cause) =>
              InviteJurorMessage.SaveFailed({
                message: errorText(cause, jurorErrorMessages, "Could not invite judge."),
              }),
          }),
        ),
      );
    },
    InviteSucceeded: ($, { juror, token }) => {
      const url = jurorLink(token);

      const message = juror.email
        ? `Invited ${juror.name} — email sent & link copied`
        : `Invited ${juror.name} — judging link copied`;

      return $.evolve({ createdLink: { name: juror.name, url }, error: null })
        .emit(InviteJurorEvents.Saved())
        .run(copyWithToast(url, message));
    },
    UpdateSucceeded: ($, { juror }) =>
      $.evolve({ error: null })
        .emit(InviteJurorEvents.Saved())
        .emit(InviteJurorEvents.Closed())
        .run(toastSuccess(`Updated ${juror.name}`)),
    SaveFailed: ($, { message }) => $.evolve({ error: message }),
    CopyCreatedLink: ($) =>
      $.model.createdLink ? $.run(copyWithToast($.model.createdLink.url, "Judging link copied")) : $.model,
    RequestClose: ($) => $.emit(InviteJurorEvents.Closed()),
  },
  view: (h, model) => {
    const { mode, rounds, topics, classes } = h.props;
    const open = mode.kind !== "closed";
    const isEdit = mode.kind === "edit";
    const juryRounds = rounds.filter((round) => round.voters === "jury");
    const missingTopics = uncoveredTopics(topics, juryRounds);
    const missingClasses = uncoveredClasses(classes, juryRounds);
    const saving = h.isRunning(InviteJuror) || h.isRunning(UpdateJuror);
    const creatingRound = h.isRunning(CreateRound);

    return FormDialogView(h, {
      key: "invite-juror-dialog",
      open,
      title: model.createdLink ? `${model.createdLink.name} is ready` : isEdit ? "Edit judge" : "Invite judge",
      description: model.createdLink
        ? "Share this private link with the judge. Every round you assign them appears on this same link."
        : isEdit
          ? "Update judge details or change which rounds they judge."
          : "Judges get one private link for all rounds assigned to them.",
      class: "max-w-lg",
      onOpenChange: (nextOpen) => InviteJurorMessage.OpenChanged({ open: nextOpen }),
      children: model.createdLink
        ? h.div.class("flex flex-col gap-4").children(
            h.div.class("flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-2.5").children(
              h.code.class("min-w-0 flex-1 truncate font-mono text-xs text-foreground").children(model.createdLink.url),
              UiButton(h, {
                variant: "raised",
                class: "h-8 shrink-0 gap-1.5 px-3 text-xs",
                onClick: InviteJurorMessage.CopyCreatedLink(),
                children: [IconCopy(h, { size: 14 }), "Copy link"],
              }),
            ),
            h.div.class("flex justify-end").children(
              UiButton(h, {
                variant: "solid",
                onClick: InviteJurorMessage.RequestClose(),
                children: [IconCheck(h, { size: 15 }), "Done"],
              }),
            ),
          )
        : h.form
            .class("flex flex-col gap-5")
            .on("submit", () => InviteJurorMessage.Submit(), { preventDefault: true })
            .children(
              h.div.class("grid grid-cols-1 gap-3 sm:grid-cols-2").children(
                h.div.class("flex flex-col gap-1.5").children(
                  h.label.attr("for", "juror-name").class("text-sm font-medium").children("Name"),
                  UiInput(h, {
                    id: "juror-name",
                    required: true,
                    placeholder: "e.g. Adam Lind",
                    value: model.name,
                    onInput: (value) => InviteJurorMessage.SetName({ value }),
                  }),
                ),
                h.div.class("flex flex-col gap-1.5").children(
                  h.label.attr("for", "juror-email").class("text-sm font-medium").children("Email (optional)"),
                  UiInput(h, {
                    id: "juror-email",
                    type: "email",
                    placeholder: "Leave blank for link only",
                    value: model.email,
                    onInput: (value) => InviteJurorMessage.SetEmail({ value }),
                  }),
                ),
              ),
              h.div.class("flex flex-col gap-2").children(
                h.span.class("text-sm font-medium").children("Assign to rounds"),
                juryRounds.length > 0
                  ? h.div.class("flex flex-col gap-1 rounded-lg border border-border p-2.5").children(
                      ...juryRounds.map((round) => {
                        const checked = model.roundIds.includes(round.id);

                        return h.label
                          .key(round.id)
                          .class(
                            "flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50",
                          )
                          .children(
                            h.span.class("flex min-w-0 items-center gap-2.5 text-sm").children(
                              UiCheckbox(h, {
                                key: `juror-round-${round.id}`,
                                checked,
                                onToggle: InviteJurorMessage.ToggleRound({ roundId: round.id }),
                              }),
                              h.span.class("truncate font-medium").children(round.name),
                            ),
                            h.span.class("shrink-0 text-xs text-muted-foreground capitalize").children(round.status),
                          );
                      }),
                    )
                  : h.p
                      .class("text-xs text-muted-foreground")
                      .children("No jury rounds exist yet. Create one quickly below or assign later."),
                missingTopics.length > 0 || missingClasses.length > 0
                  ? h.div.class("flex flex-col gap-1.5 pt-1").children(
                      h.span
                        .class("text-xs font-medium text-muted-foreground")
                        .children("Quick-create & assign a round"),
                      h.div.class("flex flex-wrap gap-1.5").children(
                        ...missingTopics.map((topic) =>
                          h.button
                            .key(`quick-topic-${topic.id}`)
                            .attr("type", "button")
                            .disabled(creatingRound)
                            .class(
                              "inline-flex items-center gap-1 rounded-full border border-dashed border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-snappy)] hover:border-foreground/40 hover:bg-muted/50 disabled:opacity-50 motion-safe:active:scale-[0.97]",
                            )
                            .on("click", InviteJurorMessage.QuickCreateTopicRound({ topic }))
                            .children(IconPlus(h, { size: 12 }), `${topic.position}. ${topic.name}`),
                        ),
                        ...missingClasses.map((entryClass) =>
                          h.button
                            .key(`quick-class-${entryClass.id}`)
                            .attr("type", "button")
                            .disabled(creatingRound)
                            .class(
                              "inline-flex items-center gap-1 rounded-full border border-dashed border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-snappy)] hover:border-foreground/40 hover:bg-muted/50 disabled:opacity-50 motion-safe:active:scale-[0.97]",
                            )
                            .on("click", InviteJurorMessage.QuickCreateClassRound({ entryClass }))
                            .children(IconPlus(h, { size: 12 }), `${entryClass.name} series`),
                        ),
                      ),
                    )
                  : null,
              ),
              FormError(h, model.error),
              h.div.class("flex justify-end gap-2 pt-1").children(
                UiButton(h, {
                  variant: "ghost",
                  disabled: saving,
                  onClick: InviteJurorMessage.RequestClose(),
                  children: "Cancel",
                }),
                UiButton(h, {
                  type: "submit",
                  variant: "solid",
                  pending: saving,
                  disabled: !model.name.trim(),
                  children: isEdit ? "Save changes" : "Invite & get link",
                }),
              ),
            ),
    });
  },
});
