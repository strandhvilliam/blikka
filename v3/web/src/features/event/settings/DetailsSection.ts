import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { type Competition, UpdateCompetition } from "@/api/competitions.ts";
import { SettingsForm } from "@/components/Section.ts";
import { TimeZoneCombobox } from "@/components/TimeZoneCombobox.ts";
import { UiField, UiInput, UiTextarea } from "@/components/ui/kit.ts";
import { syncField } from "./syncField.ts";

const DetailsMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  UpdatedName: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  UpdatedTimeZone: { value: Schema.String },
  Submitted: {},
  Succeeded: {},
  Failed: { message: Schema.String },
});

export const DetailsSection = Html.component({
  name: "DetailsSection",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    syncedName: Schema.String,
    syncedDescription: Schema.String,
    syncedTimeZone: Schema.String,
    name: Schema.String,
    description: Schema.String,
    timeZone: Schema.String,
    saved: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: DetailsMessage,
}).make({
  init: ($) => ({
    syncedName: $.props.competition.name,
    syncedDescription: $.props.competition.description,
    syncedTimeZone: $.props.competition.time_zone,
    name: $.props.competition.name,
    description: $.props.competition.description,
    timeZone: $.props.competition.time_zone,
    saved: false,
    error: null,
  }),
  onPropsChange: (props, previous) => {
    if (
      props.competition.name !== previous.competition.name ||
      props.competition.description !== previous.competition.description ||
      props.competition.time_zone !== previous.competition.time_zone
    ) {
      return DetailsMessage.SyncedServer();
    }

    return undefined;
  },
  update: {
    SyncedServer: ($) => {
      const [name, syncedName] = syncField($.model.name, $.model.syncedName, $.props.competition.name);

      const [description, syncedDescription] = syncField(
        $.model.description,
        $.model.syncedDescription,
        $.props.competition.description,
      );

      const [timeZone, syncedTimeZone] = syncField(
        $.model.timeZone,
        $.model.syncedTimeZone,
        $.props.competition.time_zone,
      );

      return $.evolve({ name, syncedName, description, syncedDescription, timeZone, syncedTimeZone });
    },
    UpdatedName: ($, { value }) => $.evolve({ name: value, error: null }),
    UpdatedDescription: ($, { value }) => $.evolve({ description: value, error: null }),
    UpdatedTimeZone: ($, { value }) => $.evolve({ timeZone: value, error: null }),
    Submitted: ($) => {
      const { competition } = $.props;
      const trimmedName = $.model.name.trim();
      const trimmedDesc = $.model.description.trim();

      if (!trimmedName) {
        return $.model;
      }

      return $.evolve({ saved: false, error: null }).run(
        UpdateCompetition.make({
          id: competition.id,
          body: { name: trimmedName, description: trimmedDesc, time_zone: $.model.timeZone },
        }).pipe(
          Command.match({
            onSuccess: () => DetailsMessage.Succeeded(),
            onFailure: (error) =>
              DetailsMessage.Failed({
                message: errorText(
                  error,
                  { CompetitionNameTaken: "That name is taken. Try another." },
                  "Couldn't save the details. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Succeeded: ($) => $.evolve({ saved: true, error: null }),
    Failed: ($, { message }) => $.evolve({ saved: false, error: message }),
  },
  view: (h, model) => {
    const { competition, canWrite } = h.props;
    const pending = h.isRunning(UpdateCompetition);

    const unchanged =
      model.name.trim() === competition.name &&
      model.description.trim() === competition.description &&
      model.timeZone === competition.time_zone;

    return SettingsForm(h, {
      title: "Details",
      description: "What participants see on the event page, and the time zone its times are in.",
      canWrite,
      saved: model.saved && unchanged,
      error: model.error,
      disabled: pending || unchanged || !model.name.trim(),
      pending,
      onSubmit: DetailsMessage.Submitted(),
      children: [
        UiField(h, {
          id: h.id("name"),
          label: "Name",
          children: UiInput(h, {
            id: h.id("name"),
            required: true,
            maxLength: 100,
            disabled: !canWrite,
            value: model.name,
            onInput: (value) => DetailsMessage.UpdatedName({ value }),
          }),
        }),
        UiField(h, {
          id: h.id("description"),
          label: "Description",
          children: UiTextarea(h, {
            id: h.id("description"),
            maxLength: 2000,
            disabled: !canWrite,
            value: model.description,
            onInput: (value) => DetailsMessage.UpdatedDescription({ value }),
          }),
        }),
        TimeZoneCombobox(h, {
          id: h.id("time-zone"),
          value: model.timeZone,
          disabled: !canWrite,
          onChange: (value) => DetailsMessage.UpdatedTimeZone({ value }),
        }),
      ],
    });
  },
});
