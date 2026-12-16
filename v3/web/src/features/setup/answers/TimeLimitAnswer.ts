import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { UpdateCompetition } from "@/api/competitions.ts";
import { MinutesInput } from "@/components/TopicOrder.ts";
import { UiSegmentedControl } from "@/components/ui/kit.ts";
import { duration } from "@/lib/format.ts";
import { SetupFrame } from "../SetupFrame.ts";
import { StepEvents, StepPropsSchema, framePropsFor } from "./stepProps.ts";

const presets = [15, 30, 60, 90] as const;

const TimeLimitMessage = UiSchema.TaggedEnum({
  SelectedChoice: { choice: Schema.String },
  UpdatedMinutes: { minutes: Schema.NullOr(Schema.Number) },
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  Saved: {},
  FailedSave: {},
});

export const TimeLimitAnswer = Html.component({
  name: "TimeLimitAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    minutes: Schema.NullOr(Schema.Number),
    custom: Schema.Boolean,
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: TimeLimitMessage,
  events: StepEvents,
}).make({
  init: ($) => {
    const minutes = $.props.competition.minutes_per_topic;

    return {
      minutes,
      custom: minutes !== null && !presets.some((preset) => preset === minutes),
      submitting: false,
      error: null,
    };
  },
  update: {
    SelectedChoice: ($, { choice }) => {
      if (choice === "custom") {
        return $.evolve({ custom: true });
      }

      if (choice === "none") {
        return $.evolve({ custom: false, minutes: null });
      }

      return $.evolve({ custom: false, minutes: Number(choice) });
    },
    UpdatedMinutes: ($, { minutes }) => $.evolve({ minutes }),
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      if ($.model.custom && $.model.minutes === null) {
        return $.model;
      }

      if ($.model.minutes === $.props.competition.minutes_per_topic) {
        return $.emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ submitting: true, error: null }).run(
        UpdateCompetition.make({
          id: $.props.competition.id,
          body: { minutes_per_topic: $.model.minutes },
        }).pipe(
          Command.match({
            onSuccess: () => TimeLimitMessage.Saved(),
            onFailure: () => TimeLimitMessage.FailedSave(),
          }),
        ),
      );
    },
    Saved: ($) => $.evolve({ submitting: false }).emit(StepEvents.Completed({ answers: null })),
    FailedSave: ($) => $.evolve({ submitting: false, error: "Couldn't save the time limit. Try again." }),
  },
  view: (h, model) => {
    const labelId = h.id("heading");
    const choice = model.custom ? "custom" : model.minutes === null ? "none" : String(model.minutes);
    const count = h.props.draft.topics.length;

    return SetupFrame(h, {
      ...framePropsFor(h.props.frame, {
        back: TimeLimitMessage.ClickedBack(),
        skip: TimeLimitMessage.ClickedSkip(),
      }),
      labelId,
      question: "How long does each topic get?",
      hint: "Counted from when a topic unlocks. When time runs out, the next one opens.",
      complete: !model.custom || model.minutes !== null,
      submitting: model.submitting,
      error: model.error,
      onSubmit: TimeLimitMessage.Submitted(),
      children: h.div.class("flex flex-col gap-4").children(
        UiSegmentedControl(h, {
          "aria-labelledby": labelId,
          value: choice,
          class: "grid w-full grid-cols-3 @md:flex",
          itemClass: "font-mono text-xs uppercase",
          options: [
            ...presets.map((preset) => ({ value: String(preset), label: `${preset} min` })),
            { value: "custom", label: "Other" },
            { value: "none", label: "No limit" },
          ],
          onChange: (nextChoice) => TimeLimitMessage.SelectedChoice({ choice: nextChoice }),
        }),
        model.custom
          ? h.div
              .attr("data-slot", "setup-reveal")
              .class("flex items-center gap-3")
              .children(
                MinutesInput(h, {
                  labelledBy: labelId,
                  value: model.minutes,
                  placeholder: "",
                  autoFocus: true,
                  onChange: (minutes) => TimeLimitMessage.UpdatedMinutes({ minutes }),
                }),
                h.span.class("text-sm text-muted-foreground").children("minutes"),
              )
          : null,
        h.p
          .class("text-sm text-muted-foreground")
          .children(
            model.minutes
              ? `With ${count} ${count === 1 ? "topic" : "topics"}, a participant is done within ${duration(model.minutes * count)} of starting.`
              : model.custom
                ? "Enter how many minutes each topic gets."
                : "Without a limit, a topic stays open until it's done or submissions close.",
          ),
      ),
    });
  },
});
