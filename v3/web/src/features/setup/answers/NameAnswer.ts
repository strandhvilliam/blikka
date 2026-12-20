import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiError, errorText } from "@/api/client.ts";
import { UpdateCompetition } from "@/api/competitions.ts";
import { EventNameStep } from "../EventNameStep.ts";
import { StepEvents, StepPropsSchema, framePropsFor } from "./stepProps.ts";

const NameMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  SavedName: { eventSlug: Schema.String },
  FailedSave: { error: ApiError },
});

export const NameAnswer = Html.component({
  name: "NameAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    name: Schema.String,
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: NameMessage,
  events: StepEvents,
}).make({
  init: ($) => ({
    name: $.props.competition.name,
    submitting: false,
    error: null,
  }),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name }),
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      const trimmed = $.model.name.trim();

      if (!trimmed) {
        return $.model;
      }

      if (trimmed === $.props.competition.name) {
        return $.emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ submitting: true, error: null }).run(
        UpdateCompetition.make({ id: $.props.competition.id, body: { name: trimmed } }).pipe(
          Command.match({
            onSuccess: (updated) => NameMessage.SavedName({ eventSlug: updated.slug }),
            onFailure: (error) => NameMessage.FailedSave({ error }),
          }),
        ),
      );
    },
    SavedName: ($, { eventSlug }) =>
      $.evolve({ submitting: false }).emit(StepEvents.Completed({ answers: null, eventSlug })),
    FailedSave: ($, { error }) =>
      $.evolve({
        submitting: false,
        error: errorText(
          error,
          { CompetitionNameTaken: "That name is taken. Try another." },
          "Couldn't save the name. Try again.",
        ),
      }),
  },
  view: (h, model) =>
    EventNameStep(h, {
      ...framePropsFor(h.props.frame, {
        back: NameMessage.ClickedBack(),
        skip: NameMessage.ClickedSkip(),
      }),
      labelId: h.id("heading"),
      value: model.name,
      submitting: model.submitting,
      error: model.error,
      onChange: (name) => NameMessage.UpdatedName({ name }),
      onSubmit: NameMessage.Submitted(),
    }),
});
