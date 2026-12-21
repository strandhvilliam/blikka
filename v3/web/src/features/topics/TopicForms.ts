import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Select } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Sponsor } from "@/api/sponsors.ts";
import { CreateTopic, type Topic, UpdateTopic } from "@/api/topics.ts";
import { FormError } from "@/components/FormError.ts";
import { IconPhoto, IconTrash } from "@/components/icons.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { toastSuccess } from "@/components/ui/toast.ts";
import { WallClockInput } from "@/components/WallClockInput.ts";
import { instantOf, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import type { topicWindow } from "@/lib/topicWindow.ts";
import { windowChange } from "@/lib/window.ts";

const nowLabels = { "not-open": "Open now", open: "Close now", closed: "Reopen" } as const;

const NONE_SPONSOR = "__none__";

const NewTopicFormMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  Submitted: {},
  Created: {},
  Failed: {},
});

const NewTopicFormEvents = UiSchema.TaggedEnum({
  Done: {},
});

export const NewTopicForm = Html.component({
  name: "NewTopicForm",
  props: Schema.Struct({
    competitionId: Schema.String,
  }),
  model: Schema.Struct({
    name: Schema.String,
    failed: Schema.Boolean,
  }),
  message: NewTopicFormMessage,
  events: NewTopicFormEvents,
}).make({
  init: () => ({ name: "", failed: false }),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name, failed: false }),
    Submitted: ($) => {
      const trimmed = $.model.name.trim();

      if (!trimmed) {
        return $.model;
      }

      return $.evolve({ failed: false }).run(
        CreateTopic.make({ competitionId: $.props.competitionId, name: trimmed }).pipe(
          Command.match({
            onSuccess: () => NewTopicFormMessage.Created(),
            onFailure: () => NewTopicFormMessage.Failed(),
          }),
        ),
      );
    },
    Created: ($) => $.evolve({ name: "", failed: false }).emit(NewTopicFormEvents.Done()),
    Failed: ($) => $.evolve({ failed: true }),
  },
  view: (h, model) => {
    const pending = h.isRunning(CreateTopic);

    return h.form
      .class("flex flex-col gap-6")
      .on("submit", NewTopicFormMessage.Submitted())
      .children(
        UiField(h, {
          label: "Name",
          error: model.failed ? "Couldn't add the topic. Try again." : null,
          children: UiInput(h, {
            autofocus: true,
            autocomplete: "off",
            placeholder: "Something red",
            required: true,
            maxLength: 100,
            invalid: model.failed,
            value: model.name,
            onInput: (name) => NewTopicFormMessage.UpdatedName({ name }),
          }),
        }),
        UiButton(h, {
          type: "submit",
          variant: "solid",
          class: "self-end",
          disabled: pending || !model.name.trim(),
          pending,
          children: "Add topic",
        }),
      );
  },
});

const TopicEditorMessage = UiSchema.TaggedEnum({
  SyncedFromServer: {
    name: Schema.String,
    opens: Schema.String,
    closes: Schema.String,
    sponsorId: Schema.NullOr(Schema.String),
  },
  UpdatedName: { name: Schema.String },
  UpdatedOpens: { opens: Schema.String },
  UpdatedCloses: { closes: Schema.String },
  UpdatedSponsor: { sponsorId: Schema.NullOr(Schema.String) },
  SetSponsorOpen: { open: Schema.Boolean },
  Reset: {},
  Submitted: {},
  Saved: {},
  FailedSave: { message: Schema.String },
  ClickedWindowChange: {},
  UpdatedTimes: {},
  FailedTimes: {},
  ClickedDelete: {},
});

const TopicEditorEvents = UiSchema.TaggedEnum({
  Delete: {},
});

const serverFields = (topic: Topic, zone: string) => ({
  name: topic.name,
  opens: wallClockOf(topic.opens_at, zone),
  closes: wallClockOf(topic.closes_at, zone),
  sponsorId: topic.sponsor_id,
});

export const TopicEditor = Html.component({
  name: "TopicEditor",
  props: Schema.Struct({
    topic: trustedJson<Topic>(),
    competition: trustedJson<Competition>(),
    sponsors: trustedJson<ReadonlyArray<Sponsor>>(),
    opened: Schema.Boolean,
    timing: trustedJson<ReturnType<typeof topicWindow>>(),
    byHand: Schema.Boolean,
    coveringClasses: trustedJson<ReadonlyArray<Class>>(),
    deleteBlocked: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    name: Schema.String,
    opens: Schema.String,
    closes: Schema.String,
    sponsorId: Schema.NullOr(Schema.String),
    sponsorOpen: Schema.Boolean,
    saving: Schema.Boolean,
    updatingTimes: Schema.Boolean,
    updateError: Schema.NullOr(Schema.String),
    timesError: Schema.Boolean,
  }),
  message: TopicEditorMessage,
  events: TopicEditorEvents,
}).make({
  init: ($) => {
    const initial = serverFields($.props.topic, $.props.competition.time_zone);

    return {
      name: initial.name,
      opens: initial.opens,
      closes: initial.closes,
      sponsorId: initial.sponsorId,
      sponsorOpen: false,
      saving: false,
      updatingTimes: false,
      updateError: null,
      timesError: false,
    };
  },
  onPropsChange: (props, previous) => {
    const next = serverFields(props.topic, props.competition.time_zone);
    const prev = serverFields(previous.topic, previous.competition.time_zone);

    if (
      next.name !== prev.name ||
      next.opens !== prev.opens ||
      next.closes !== prev.closes ||
      next.sponsorId !== prev.sponsorId
    ) {
      return TopicEditorMessage.SyncedFromServer(next);
    }

    return undefined;
  },
  update: {
    SyncedFromServer: ($, { name, opens, closes, sponsorId }) => $.evolve({ name, opens, closes, sponsorId }),
    UpdatedName: ($, { name }) => $.evolve({ name, updateError: null }),
    UpdatedOpens: ($, { opens }) => $.evolve({ opens, updateError: null }),
    UpdatedCloses: ($, { closes }) => $.evolve({ closes, updateError: null }),
    UpdatedSponsor: ($, { sponsorId }) => $.evolve({ sponsorId, sponsorOpen: false, updateError: null }),
    SetSponsorOpen: ($, { open }) => $.evolve({ sponsorOpen: open }),
    Reset: ($) => {
      const server = serverFields($.props.topic, $.props.competition.time_zone);

      return $.evolve({
        name: server.name,
        opens: server.opens,
        closes: server.closes,
        sponsorId: server.sponsorId,
        sponsorOpen: false,
        updateError: null,
      });
    },
    Submitted: ($) => {
      const trimmed = $.model.name.trim();

      if (!trimmed) {
        return $.model;
      }

      const zone = $.props.competition.time_zone;

      return $.evolve({ saving: true, updateError: null }).run(
        UpdateTopic.make({
          competitionId: $.props.competition.id,
          id: $.props.topic.id,
          body: {
            name: trimmed,
            sponsor_id: $.model.sponsorId,
            opens_at: instantOf($.model.opens, zone),
            closes_at: instantOf($.model.closes, zone),
          },
        }).pipe(
          Command.match({
            onSuccess: () => TopicEditorMessage.Saved(),
            onFailure: (cause) =>
              TopicEditorMessage.FailedSave({
                message: errorText(
                  cause,
                  { TopicWindowInvalid: "The topic has to close after it opens." },
                  "Couldn't save the topic. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Saved: ($) => $.evolve({ saving: false, updateError: null }).run(toastSuccess("Topic saved")),
    FailedSave: ($, { message }) => $.evolve({ saving: false, updateError: message }),
    ClickedWindowChange: ($) =>
      $.evolve({ updatingTimes: true, timesError: false }).run(
        UpdateTopic.make({
          competitionId: $.props.competition.id,
          id: $.props.topic.id,
          body: windowChange[$.props.timing.state](),
        }).pipe(
          Command.match({
            onSuccess: () => TopicEditorMessage.UpdatedTimes(),
            onFailure: () => TopicEditorMessage.FailedTimes(),
          }),
        ),
      ),
    UpdatedTimes: ($) => $.evolve({ updatingTimes: false, timesError: false }),
    FailedTimes: ($) => $.evolve({ updatingTimes: false, timesError: true }),
    ClickedDelete: ($) => $.emit(TopicEditorEvents.Delete()),
  },
  view: (h, model) => {
    const { topic, competition, sponsors, opened, timing, byHand, coveringClasses, deleteBlocked } = h.props;
    const zone = competition.time_zone;
    const server = serverFields(topic, zone);

    const unchanged =
      model.name.trim() === topic.name &&
      model.opens === server.opens &&
      model.closes === server.closes &&
      model.sponsorId === server.sponsorId;

    const nameFieldRoot =
      model.updateError !== null
        ? h.div.attr("data-slot", "field").attr("data-invalid", "")
        : h.div.attr("data-slot", "field");

    return h.form
      .class("flex flex-col gap-5")
      .on("submit", TopicEditorMessage.Submitted())
      .children(
        h.div.class("grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-6").children(
          h.div.class("flex flex-col gap-3").children(
            nameFieldRoot.children(
              h.label.attr("data-slot", "field-label").children("Name"),
              UiInput(h, {
                autocomplete: "off",
                required: true,
                maxLength: 100,
                value: model.name,
                disabled: opened,
                invalid: model.updateError !== null,
                onInput: (name) => TopicEditorMessage.UpdatedName({ name }),
              }),
            ),
            opened
              ? h.p.class("text-xs text-muted-foreground").children("Name is locked once submissions open.")
              : null,
            sponsors.length > 0
              ? (() => {
                  const sponsorOptions = [
                    { value: NONE_SPONSOR, label: "No topic sponsor" },
                    ...sponsors.map((sponsor) => ({ value: sponsor.id, label: sponsor.name })),
                  ];

                  const selectedValue =
                    model.sponsorId && sponsors.some((sponsor) => sponsor.id === model.sponsorId)
                      ? model.sponsorId
                      : NONE_SPONSOR;

                  return UiField(h, {
                    label: "Sponsor (optional)",
                    children: Select(h, {
                      key: `topic-sponsor-${topic.id}`,
                      props: {
                        open: model.sponsorOpen,
                        sideOffset: 6,
                        items: sponsorOptions,
                        value: selectedValue,
                      },
                      onEmit: {
                        RequestedOpen: () => TopicEditorMessage.SetSponsorOpen({ open: true }),
                        RequestedClose: () => TopicEditorMessage.SetSponsorOpen({ open: false }),
                        Picked: ({ value }) => {
                          const picked = Array.isArray(value) ? value[0] : value;

                          return TopicEditorMessage.UpdatedSponsor({
                            sponsorId: picked && picked !== NONE_SPONSOR ? picked : null,
                          });
                        },
                        Settled: () => undefined,
                      },
                      view: (select) =>
                        h.div.style({ display: "contents" }).children(
                          select
                            .trigger(h.button.attr("data-slot", "select-trigger"))
                            .children(select.value(h.span.attr("data-slot", "select-value"))),
                          select.mounted
                            ? select
                                .positioner(
                                  h.div.style({
                                    margin: "0",
                                    border: "0",
                                    padding: "0",
                                    background: "transparent",
                                    overflow: "visible",
                                  }),
                                )
                                .children(
                                  select.popup(h.div.attr("data-slot", "select-content")).children(
                                    ...sponsorOptions.map((option) =>
                                      select
                                        .item({ element: h.div.attr("data-slot", "select-item"), value: option.value })
                                        .children(
                                          select.itemText(h.div).children(option.label),
                                          select.itemIndicator({
                                            element: h.span.attr("data-slot", "select-item-indicator"),
                                            value: option.value,
                                          }),
                                        ),
                                    ),
                                  ),
                                )
                            : null,
                        ),
                    }),
                  });
                })()
              : null,
            coveringClasses.length > 0 || opened || topic.submissions > 0
              ? h.div
                  .class("flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-muted-foreground")
                  .children(
                    opened || topic.submissions > 0
                      ? h.span
                          .class("inline-flex items-center gap-1.5 font-mono tabular-nums")
                          .children(
                            IconPhoto(h, { size: 14 }),
                            `${topic.submissions} ${topic.submissions === 1 ? "submission" : "submissions"}`,
                          )
                      : null,
                    coveringClasses.length > 0
                      ? h.span.children(`Classes: ${coveringClasses.map((entry) => entry.name).join(", ")}`)
                      : null,
                  )
              : null,
          ),
          h.div.class("flex flex-col gap-2.5").children(
            h.div.class("grid gap-4 sm:grid-cols-2").children(
              WallClockInput(h, {
                label: "Opens",
                of: topic.name,
                value: model.opens,
                onChange: (opens) => TopicEditorMessage.UpdatedOpens({ opens }),
              }),
              WallClockInput(h, {
                label: "Closes",
                of: topic.name,
                value: model.closes,
                onChange: (closes) => TopicEditorMessage.UpdatedCloses({ closes }),
              }),
            ),
            h.p
              .class("text-xs text-muted-foreground")
              .children(
                model.updateError !== null
                  ? h.span.attr("role", "alert").class("text-destructive").children(model.updateError)
                  : `Times in ${zoneName(zone)}. Leave empty to follow the event's, and the event's closing ends every topic.`,
              ),
          ),
        ),
        h.div.class("flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4").children(
          h.div.class("flex flex-wrap items-center gap-2").children(
            byHand
              ? UiButton(h, {
                  type: "button",
                  variant: "outline",
                  disabled: model.updatingTimes,
                  pending: model.updatingTimes,
                  onClick: TopicEditorMessage.ClickedWindowChange(),
                  children: nowLabels[timing.state],
                })
              : null,
            !opened
              ? deleteBlocked
                ? h.span.class("flex flex-wrap items-center gap-2").children(
                    UiButton(h, {
                      type: "button",
                      variant: "destructive",
                      disabled: true,
                      children: [IconTrash(h, { size: 15 }), "Delete"],
                    }),
                    h.span.class("text-xs text-muted-foreground").children(deleteBlocked),
                  )
                : UiButton(h, {
                    type: "button",
                    variant: "destructive",
                    onClick: TopicEditorMessage.ClickedDelete(),
                    children: [IconTrash(h, { size: 15 }), "Delete"],
                  })
              : null,
            FormError(h, model.timesError ? "Couldn't update the schedule. Try again." : null),
          ),
          h.div.class("flex items-center gap-2").children(
            !unchanged
              ? UiButton(h, {
                  type: "button",
                  variant: "ghost",
                  onClick: TopicEditorMessage.Reset(),
                  children: "Reset",
                })
              : null,
            UiButton(h, {
              type: "submit",
              variant: "solid",
              disabled: model.saving || !model.name.trim() || unchanged,
              pending: model.saving,
              children: "Save changes",
            }),
          ),
        ),
      );
  },
});
