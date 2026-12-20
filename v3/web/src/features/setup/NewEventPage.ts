import * as Cause from "effect/Cause";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiError, errorText } from "@/api/client.ts";
import { CreateCompetition, UpdateCompetition } from "@/api/competitions.ts";
import { SetupApiLayers } from "@/api/layers.ts";
import { OrganizationBySlugQuery } from "@/api/organizations.ts";
import { CreateTopic } from "@/api/topics.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { IconLink } from "@/components/icons.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiField, UiInput, UiSwitch } from "@/components/ui/kit.ts";
import { type SetupTemplate, setupQuestions } from "@/lib/setupQuestions.ts";
import { slugOf } from "@/lib/slug.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { EventNameStep } from "./EventNameStep.ts";
import { SetupFrame } from "./SetupFrame.ts";

const TemplateChoiceSchema = Schema.Literals(["marathon", "by-camera", "custom"]);

const marathonArt = <M>(h: Html.H<M>) =>
  h.svg
    .attrs({ viewBox: "0 0 104 48", fill: "currentColor" })
    .class("h-12 w-26")
    .children(
      ...[0, 1].flatMap((row) =>
        [0, 1, 2, 3].map((col) => {
          let rect = h.rect.key(`${row}-${col}`).attrs({
            x: String(col * 27),
            y: String(row * 25),
            width: "23",
            height: "20",
            rx: "2",
          });

          if (row === 0 && col === 0) {
            rect = rect.attr("data-accent", "");
          }

          return rect;
        }),
      ),
    );

const byCameraArt = <M>(h: Html.H<M>) =>
  h.svg
    .attrs({ viewBox: "0 0 104 48", fill: "currentColor" })
    .class("h-12 w-26")
    .children(
      h.rect.attrs({ x: "22", y: "4", width: "60", height: "40", rx: "3" }).attr("data-accent", ""),
      h.path.attrs({
        d: "M12 12V4h8M92 12V4h-8M12 36v8h8M92 36v8h-8",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-opacity": "0.45",
        "stroke-linecap": "round",
      }),
    );

const customArt = <M>(h: Html.H<M>) =>
  h.svg
    .attrs({ viewBox: "0 0 104 48", fill: "currentColor" })
    .class("h-12 w-26")
    .children(
      h.rect.attrs({ x: "0", y: "8", width: "104", height: "4", rx: "2", "fill-opacity": "0.35" }),
      h.circle.attrs({ cx: "30", cy: "10", r: "5" }).attr("data-accent", ""),
      h.rect.attrs({ x: "0", y: "22", width: "104", height: "4", rx: "2", "fill-opacity": "0.35" }),
      h.circle.attrs({ cx: "72", cy: "24", r: "5" }),
      h.rect.attrs({ x: "0", y: "36", width: "104", height: "4", rx: "2", "fill-opacity": "0.35" }),
      h.circle.attrs({ cx: "48", cy: "38", r: "5" }),
    );

const templateOptions = <M>(h: Html.H<M>) =>
  [
    {
      value: "marathon" as const,
      label: "Photo marathon",
      description:
        "Multiple topics open together, classes set how many each participant shoots, and participants enter their own number.",
      art: marathonArt(h),
    },
    {
      value: "by-camera" as const,
      label: "By-camera",
      description:
        "One theme where everyone gets an automatic number, uploads a photo, and votes on each other's work.",
      art: byCameraArt(h),
    },
    {
      value: "custom" as const,
      label: "Start from scratch",
      description: "Walk through every setting yourself, including sequential or scheduled topics.",
      art: customArt(h),
    },
  ] as const;

const NewEventMessage = UiSchema.TaggedEnum({
  SelectedChoice: { choice: TemplateChoiceSchema },
  SubmittedTemplate: {},
  ClickedBackToTemplate: {},
  UpdatedName: { name: Schema.String },
  ToggledSeparateTopic: { checked: Schema.Boolean },
  UpdatedTopicName: { topicName: Schema.String },
  SubmittedCreate: {},
  CreatedCompetition: { competitionId: Schema.String, eventSlug: Schema.String },
  FinishedFollowUp: { eventSlug: Schema.String },
  FailedCreate: { error: ApiError },
});

const navigateToSetup = (orgSlug: string, eventSlug: string, step: string, template?: SetupTemplate) =>
  AppNavigation.EventSetup.push({
    params: { orgSlug, eventSlug, step },
    search: template !== undefined ? { template } : {},
  }).pipe(Command.asNoop);

const NewEventPageInner = Html.component({
  name: "NewEventPage",
  props: Schema.Struct({
    orgSlug: Schema.String,
  }),
  model: Schema.Struct({
    stage: Schema.Literals(["template", "name"]),
    direction: Schema.Literals(["forward", "back"]),
    choice: Schema.NullOr(TemplateChoiceSchema),
    name: Schema.String,
    separateTopic: Schema.Boolean,
    topicName: Schema.String,
    timeZone: Schema.String,
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: NewEventMessage,
  queries: {
    organization: {
      query: OrganizationBySlugQuery,
      args: ({ props }) => ({ slug: props.orgSlug }),
    },
  },
}).make({
  init: () => ({
    stage: "template",
    direction: "forward",
    choice: "marathon",
    name: "",
    separateTopic: false,
    topicName: "",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    submitting: false,
    error: null,
  }),
  update: {
    SelectedChoice: ($, { choice }) => $.evolve({ choice }),
    SubmittedTemplate: ($) =>
      $.model.choice !== null ? $.evolve({ direction: "forward", stage: "name", error: null }) : $.model,
    ClickedBackToTemplate: ($) => $.evolve({ direction: "back", stage: "template", error: null }),
    UpdatedName: ($, { name }) => $.evolve({ name }),
    ToggledSeparateTopic: ($, { checked }) =>
      $.evolve({
        separateTopic: checked,
        topicName: checked && !$.model.topicName.trim() ? $.model.name : $.model.topicName,
      }),
    UpdatedTopicName: ($, { topicName }) => $.evolve({ topicName }),
    SubmittedCreate: ($) => {
      if ($.model.submitting || !AsyncResult.isSuccess($.queries.organization)) {
        return $.model;
      }

      const organizationId = $.queries.organization.value.id;
      const trimmedName = $.model.name.trim();

      if (!trimmedName) {
        return $.model;
      }

      if ($.model.choice === "by-camera") {
        const effectiveTopic = $.model.separateTopic ? $.model.topicName.trim() : trimmedName;

        if (!effectiveTopic) {
          return $.model;
        }
      }

      return $.evolve({ submitting: true, error: null }).run(
        CreateCompetition.make({
          organizationId,
          body: { name: trimmedName, time_zone: $.model.timeZone },
        }).pipe(
          Command.match({
            onSuccess: (competition) =>
              NewEventMessage.CreatedCompetition({ competitionId: competition.id, eventSlug: competition.slug }),
            onFailure: (error) => NewEventMessage.FailedCreate({ error }),
          }),
        ),
      );
    },
    CreatedCompetition: ($, { competitionId, eventSlug }) => {
      if ($.model.choice === "by-camera") {
        const trimmedName = $.model.name.trim();
        const effectiveTopic = $.model.separateTopic ? $.model.topicName.trim() : trimmedName;

        return $.run(
          CreateTopic.make({ competitionId, name: effectiveTopic }).pipe(
            Command.match({
              onSuccess: () => NewEventMessage.FinishedFollowUp({ eventSlug }),
              onFailure: (error) => NewEventMessage.FailedCreate({ error }),
            }),
          ),
        );
      }

      if ($.model.choice === "marathon") {
        return $.run(
          UpdateCompetition.make({
            id: competitionId,
            body: { reference_mode: "typed" },
          }).pipe(
            Command.match({
              onSuccess: () => NewEventMessage.FinishedFollowUp({ eventSlug }),
              onFailure: (error) => NewEventMessage.FailedCreate({ error }),
            }),
          ),
        );
      }

      return $.evolve({ submitting: false }).run(navigateToSetup($.props.orgSlug, eventSlug, "topics"));
    },
    FinishedFollowUp: ($, { eventSlug }) => {
      if ($.model.choice === "by-camera") {
        return $.evolve({ submitting: false }).run(navigateToSetup($.props.orgSlug, eventSlug, "window", "by-camera"));
      }

      return $.evolve({ submitting: false }).run(navigateToSetup($.props.orgSlug, eventSlug, "topics", "marathon"));
    },
    FailedCreate: ($, { error }) =>
      $.evolve({
        submitting: false,
        error: errorText(
          error,
          { CompetitionNameTaken: "That name is taken. Try another." },
          "Couldn't create the event. Try again.",
        ),
      }),
  },
  view: (h, model) =>
    AsyncResult.match(h.queries.organization, {
      onInitial: () => RoutePending(h),
      onFailure: ({ cause }) => {
        const failure = Option.getOrUndefined(Cause.findErrorOption(cause));

        return failure && failure.status === 404 ? RouteNotFound(h) : RouteError(h);
      },
      onSuccess: ({ value: organization }) => {
        const questions = Match.value(model.choice).pipe(
          Match.when("by-camera", () => setupQuestions({ topics: 1, order: "all" }, "by-camera")),
          Match.when("marathon", () => setupQuestions({ topics: 8, order: "all" }, "marathon")),
          Match.orElse(() => setupQuestions({ topics: 2, order: "sequence" })),
        );

        const exit = {
          label: "Cancel",
          href: AppRoute.OrgEvents.href({ params: { orgSlug: organization.slug } }),
        };

        if (model.stage === "template") {
          const labelId = h.id("template-heading");

          return SetupFrame(h, {
            key: "template",
            labelId,
            question: "What kind of event is this?",
            hint: "Pick a starting point. Every setting can be changed later.",
            progress: [1, questions.length],
            direction: model.direction,
            exit,
            complete: model.choice !== null,
            submitting: model.submitting,
            error: model.error,
            onSubmit: NewEventMessage.SubmittedTemplate(),
            children: ChoiceCards(h, {
              idPrefix: h.id("template-choice"),
              labelledBy: labelId,
              value: model.choice,
              options: templateOptions(h),
              onChange: (choice) => NewEventMessage.SelectedChoice({ choice }),
            }),
          });
        }

        if (model.choice === "by-camera") {
          const labelId = h.id("by-camera-heading");
          const topicInputId = h.id("by-camera-topic");
          const trimmedName = model.name.trim();
          const effectiveTopic = model.separateTopic ? model.topicName.trim() : trimmedName;

          return SetupFrame(h, {
            key: "by-camera-name",
            labelId,
            question: "What's the theme?",
            hint: "Used as both the event name and its topic. You can rename either or add more topics later.",
            progress: [1, questions.length],
            direction: model.direction,
            exit,
            back: NewEventMessage.ClickedBackToTemplate(),
            complete: Boolean(trimmedName) && Boolean(effectiveTopic),
            submitting: model.submitting,
            error: model.error,
            onSubmit: NewEventMessage.SubmittedCreate(),
            children: h.div.class("flex flex-col gap-5").children(
              h.div.class("flex flex-col gap-2").children(
                UiInput(h, {
                  "aria-labelledby": labelId,
                  autofocus: true,
                  autocomplete: "off",
                  placeholder: "Golden Hour",
                  required: true,
                  maxLength: 100,
                  "data-event-name-input": true,
                  class: "py-3 text-lg",
                  value: model.name,
                  onInput: (name) => NewEventMessage.UpdatedName({ name }),
                }),
                h.p
                  .class("flex min-h-5 min-w-0 items-center gap-1.5 text-sm text-muted-foreground")
                  .children(
                    trimmedName
                      ? [
                          IconLink(h, { "aria-hidden": true, class: "size-4 shrink-0" }),
                          h.span.class("sr-only").children("Link:"),
                          h.span.class("truncate font-mono text-xs").children(`/e/${slugOf(trimmedName)}`),
                        ]
                      : null,
                  ),
              ),
              h.label
                .attr("data-slot", "label")
                .class("flex items-center gap-3 text-sm")
                .children(
                  UiSwitch(h, {
                    checked: model.separateTopic,
                    onToggle: (checked) => NewEventMessage.ToggledSeparateTopic({ checked }),
                  }),
                  "Use a different topic name",
                ),
              model.separateTopic
                ? h.div.attr("data-slot", "setup-reveal").children(
                    UiField(h, {
                      id: topicInputId,
                      label: "Topic name",
                      children: UiInput(h, {
                        id: topicInputId,
                        autocomplete: "off",
                        placeholder: "Reflections",
                        required: true,
                        maxLength: 100,
                        value: model.topicName,
                        onInput: (topicName) => NewEventMessage.UpdatedTopicName({ topicName }),
                      }),
                    }),
                  )
                : null,
            ),
          });
        }

        return EventNameStep(h, {
          key: "event-name",
          labelId: h.id("event-name-heading"),
          value: model.name,
          onChange: (name) => NewEventMessage.UpdatedName({ name }),
          placeholder: model.choice === "marathon" ? "Stockholm Photo Marathon" : "Summer Photo Walk",
          progress: [1, questions.length],
          direction: model.direction,
          back: NewEventMessage.ClickedBackToTemplate(),
          exit,
          submitting: model.submitting,
          error: model.error,
          onSubmit: NewEventMessage.SubmittedCreate(),
        });
      },
    }),
});

export const NewEventPage = NewEventPageInner.pipe(Component.provide(SetupApiLayers));
