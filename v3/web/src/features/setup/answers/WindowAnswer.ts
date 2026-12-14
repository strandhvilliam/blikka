import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { UpdateCompetition } from "@/api/competitions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { TimeZoneCombobox } from "@/components/TimeZoneCombobox.ts";
import { WallClockInput } from "@/components/WallClockInput.ts";
import { fromWallClock } from "@/lib/timeZone.ts";
import { SetupFrame } from "../SetupFrame.ts";
import { StepEvents, StepPropsSchema, framePropsFor } from "./stepProps.ts";

const ScheduleSchema = Schema.Literals(["dates", "by-hand"]);

const schedules = [
  {
    value: "dates" as const,
    label: "At set times",
    description: "Submissions open and close on their own at the times you pick.",
  },
  {
    value: "by-hand" as const,
    label: "By hand",
    description: "You open and close submissions from Configuration when you're ready.",
  },
] as const;

const WindowMessage = UiSchema.TaggedEnum({
  SelectedSchedule: { schedule: ScheduleSchema },
  UpdatedOpens: { opens: Schema.String },
  UpdatedCloses: { closes: Schema.String },
  UpdatedTimeZone: { timeZone: Schema.String },
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  Saved: {},
  FailedSave: {},
});

export const WindowAnswer = Html.component({
  name: "WindowAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    timeZone: Schema.String,
    schedule: Schema.NullOr(ScheduleSchema),
    opens: Schema.String,
    closes: Schema.String,
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: WindowMessage,
  events: StepEvents,
}).make({
  init: ($) => ({
    timeZone: $.props.competition.time_zone,
    schedule: $.props.competition.opens_at ? "dates" : $.props.template === "by-camera" ? "by-hand" : null,
    opens: $.props.draft.window.opens,
    closes: $.props.draft.window.closes,
    submitting: false,
    error: null,
  }),
  update: {
    SelectedSchedule: ($, { schedule }) => $.evolve({ schedule }),
    UpdatedOpens: ($, { opens }) => $.evolve({ opens }),
    UpdatedCloses: ($, { closes }) => $.evolve({ closes }),
    UpdatedTimeZone: ($, { timeZone }) => $.evolve({ timeZone }),
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      const opensAt =
        $.model.schedule === "dates" && $.model.opens ? fromWallClock($.model.opens, $.model.timeZone) : null;

      const closesAt =
        $.model.schedule === "dates" && $.model.closes ? fromWallClock($.model.closes, $.model.timeZone) : null;

      if ($.model.schedule !== "by-hand" && opensAt === null) {
        return $.model;
      }

      if (opensAt && closesAt && closesAt <= opensAt) {
        return $.evolve({ error: "Submissions have to close after they open." });
      }

      return $.evolve({ submitting: true, error: null }).run(
        UpdateCompetition.make({
          id: $.props.competition.id,
          body: {
            time_zone: $.model.timeZone,
            opens_at: opensAt?.toISOString() ?? null,
            closes_at: closesAt?.toISOString() ?? null,
          },
        }).pipe(
          Command.match({
            onSuccess: () => WindowMessage.Saved(),
            onFailure: () => WindowMessage.FailedSave(),
          }),
        ),
      );
    },
    Saved: ($) => $.evolve({ submitting: false }).emit(StepEvents.Completed({ answers: null })),
    FailedSave: ($) => $.evolve({ submitting: false, error: "Couldn't save the times. Try again." }),
  },
  view: (h, model) => {
    const labelId = h.id("heading");
    const opensAt = model.schedule === "dates" && model.opens ? fromWallClock(model.opens, model.timeZone) : null;

    return SetupFrame(h, {
      ...framePropsFor(h.props.frame, {
        back: WindowMessage.ClickedBack(),
        skip: WindowMessage.ClickedSkip(),
      }),
      labelId,
      question: "When can photos be submitted?",
      hint: "You can change it later in Configuration.",
      complete: model.schedule === "by-hand" || opensAt !== null,
      submitting: model.submitting,
      error: model.error,
      onSubmit: WindowMessage.Submitted(),
      children: h.div.class("flex flex-col gap-6").children(
        ChoiceCards(h, {
          idPrefix: h.id("schedule"),
          labelledBy: labelId,
          value: model.schedule,
          options: schedules,
          onChange: (schedule) => WindowMessage.SelectedSchedule({ schedule }),
        }),
        model.schedule === "dates"
          ? h.div
              .attr("data-slot", "setup-reveal")
              .class("flex flex-col gap-4")
              .children(
                h.div.class("grid gap-4 @lg:grid-cols-2").children(
                  WallClockInput(h, {
                    label: "Opens",
                    value: model.opens,
                    onChange: (opens) => WindowMessage.UpdatedOpens({ opens }),
                  }),
                  WallClockInput(h, {
                    label: "Closes",
                    value: model.closes,
                    onChange: (closes) => WindowMessage.UpdatedCloses({ closes }),
                  }),
                ),
                h.p.class("text-sm text-muted-foreground").children("Leave closing empty for no deadline."),
                TimeZoneCombobox(h, {
                  id: h.id("time-zone"),
                  value: model.timeZone,
                  onChange: (timeZone) => WindowMessage.UpdatedTimeZone({ timeZone }),
                }),
              )
          : null,
      ),
    });
  },
});
