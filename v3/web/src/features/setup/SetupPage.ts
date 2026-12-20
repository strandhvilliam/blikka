import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { CompetitionBySlugQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { SetupApiLayers } from "@/api/layers.ts";
import { OrganizationBySlugQuery } from "@/api/organizations.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { draftOf } from "@/components/SetupPreview.ts";
import { topicOrder } from "@/components/TopicOrder.ts";
import { type SetupQuestion, type SetupTemplate, isSetupQuestion } from "@/lib/setupQuestions.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { ClassesAnswer } from "./answers/ClassesAnswer.ts";
import { DivisionsAnswer } from "./answers/DivisionsAnswer.ts";
import { NameAnswer } from "./answers/NameAnswer.ts";
import { NumbersAnswer } from "./answers/NumbersAnswer.ts";
import { OrderAnswer } from "./answers/OrderAnswer.ts";
import { AnswersSchema, type StepProps } from "./answers/stepProps.ts";
import { SummaryAnswer } from "./answers/SummaryAnswer.ts";
import { TimeLimitAnswer } from "./answers/TimeLimitAnswer.ts";
import { TopicsAnswer } from "./answers/TopicsAnswer.ts";
import { TopicTimesAnswer } from "./answers/TopicTimesAnswer.ts";
import { WindowAnswer } from "./answers/WindowAnswer.ts";
import { type Answers, setupDirection, setupProgress, stepAfter } from "./setup.logic.ts";

const SetupPageMessage = UiSchema.TaggedEnum({
  ChangedStep: { fromStep: Schema.String, toStep: Schema.String },
  ClickedBack: {},
  ClickedSkip: {},
  CompletedStep: { answers: Schema.NullOr(AnswersSchema), eventSlug: Schema.optional(Schema.String) },
});

const searchFor = (from: "overview" | undefined, template: SetupTemplate | undefined) => {
  if (from !== undefined && template !== undefined) {
    return { from, template };
  }

  if (from !== undefined) {
    return { from };
  }

  if (template !== undefined) {
    return { template };
  }

  return {};
};

const navigateTo = (
  orgSlug: string,
  eventSlug: string,
  to: SetupQuestion | undefined,
  from: "overview" | undefined,
  template: SetupTemplate | undefined,
) =>
  to
    ? AppNavigation.EventSetup.push({
        params: { orgSlug, eventSlug, step: to },
        search: searchFor(from, template),
      }).pipe(Command.asNoop)
    : AppNavigation.EventOverview.push({
        params: { orgSlug, eventSlug },
      }).pipe(Command.asNoop);

const renderAnswer = <M>(
  h: Html.H<M>,
  step: SetupQuestion,
  stepProps: StepProps,
  onEmit: {
    readonly RequestedBack: () => M;
    readonly RequestedSkip: () => M;
    readonly Completed: (event: { readonly answers: Answers | null; readonly eventSlug?: string | undefined }) => M;
  },
) => {
  switch (step) {
    case "name":
      return NameAnswer(h, { key: step, props: stepProps, onEmit });
    case "topics":
      return TopicsAnswer(h, { key: step, props: stepProps, onEmit });
    case "order":
      return OrderAnswer(h, { key: step, props: stepProps, onEmit });
    case "time-limit":
      return TimeLimitAnswer(h, { key: step, props: stepProps, onEmit });
    case "topic-times":
      return TopicTimesAnswer(h, { key: step, props: stepProps, onEmit });
    case "classes":
      return ClassesAnswer(h, { key: step, props: stepProps, onEmit });
    case "divisions":
      return DivisionsAnswer(h, { key: step, props: stepProps, onEmit });
    case "numbers":
      return NumbersAnswer(h, { key: step, props: stepProps, onEmit });
    case "window":
      return WindowAnswer(h, { key: step, props: stepProps, onEmit });
    case "summary":
      return SummaryAnswer(h, { key: step, props: stepProps, onEmit });
  }
};

const SetupPageInner = Html.component({
  name: "SetupPage",
  props: Schema.Struct({
    orgSlug: Schema.String,
    eventSlug: Schema.String,
    step: Schema.String,
    from: Schema.optional(Schema.Literals(["overview"])),
    template: Schema.optional(Schema.Literals(["marathon", "by-camera"])),
  }),
  model: Schema.Struct({
    seenStep: Schema.String,
    direction: Schema.Literals(["forward", "back"]),
  }),
  message: SetupPageMessage,
  queries: {
    organization: {
      query: OrganizationBySlugQuery,
      args: ({ props }) => ({ slug: props.orgSlug }),
    },
    competition: {
      query: CompetitionBySlugQuery,
      args: ({ props }) => ({ slug: props.eventSlug }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ queries }) =>
        AsyncResult.isSuccess(queries.competition) ? { competitionId: queries.competition.value.id } : undefined,
    },
    classes: {
      query: ClassesQuery,
      args: ({ queries }) =>
        AsyncResult.isSuccess(queries.competition) ? { competitionId: queries.competition.value.id } : undefined,
    },
    divisions: {
      query: DivisionsQuery,
      args: ({ queries }) =>
        AsyncResult.isSuccess(queries.competition) ? { competitionId: queries.competition.value.id } : undefined,
    },
  },
}).make({
  init: ($) => ({
    seenStep: $.props.step,
    direction: "forward",
  }),
  onPropsChange: (props, previous) =>
    props.step !== previous.step
      ? SetupPageMessage.ChangedStep({ fromStep: previous.step, toStep: props.step })
      : undefined,
  update: {
    ChangedStep: ($, { fromStep, toStep }) => {
      if (!isSetupQuestion(toStep)) {
        return $.evolve({ seenStep: toStep });
      }

      const loaded = AsyncResult.all({
        competition: $.queries.competition,
        topics: $.queries.topics,
      });

      if (!AsyncResult.isSuccess(loaded)) {
        return $.evolve({ seenStep: toStep, direction: "forward" });
      }

      const { competition, topics } = loaded.value;

      const saved: Answers = {
        topics: topics.length,
        order: toStep === "topic-times" ? "separately" : topicOrder(competition, topics),
      };

      return $.evolve({
        seenStep: toStep,
        direction: setupDirection(fromStep, toStep, saved, $.props.template),
      });
    },
    ClickedBack: ($) => {
      if (!isSetupQuestion($.props.step)) {
        return $.model;
      }

      const loaded = AsyncResult.all({
        competition: $.queries.competition,
        topics: $.queries.topics,
      });

      if (!AsyncResult.isSuccess(loaded)) {
        return $.model;
      }

      const { competition, topics } = loaded.value;

      const saved: Answers = {
        topics: topics.length,
        order: $.props.step === "topic-times" ? "separately" : topicOrder(competition, topics),
      };

      const { previous } = setupProgress($.props.step, saved, $.props.template);

      if (!previous) {
        return $.model;
      }

      return $.run(navigateTo($.props.orgSlug, $.props.eventSlug, previous, $.props.from, $.props.template));
    },
    ClickedSkip: ($) => {
      if (!isSetupQuestion($.props.step)) {
        return $.model;
      }

      const loaded = AsyncResult.all({
        competition: $.queries.competition,
        topics: $.queries.topics,
      });

      if (!AsyncResult.isSuccess(loaded)) {
        return $.model;
      }

      const { competition, topics } = loaded.value;

      const saved: Answers = {
        topics: topics.length,
        order: $.props.step === "topic-times" ? "separately" : topicOrder(competition, topics),
      };

      const target = stepAfter($.props.step, saved, $.props.from, $.props.template);

      return $.run(navigateTo($.props.orgSlug, $.props.eventSlug, target, $.props.from, $.props.template));
    },
    CompletedStep: ($, { answers, eventSlug }) => {
      if (!isSetupQuestion($.props.step)) {
        return $.model;
      }

      const loaded = AsyncResult.all({
        competition: $.queries.competition,
        topics: $.queries.topics,
      });

      if (!AsyncResult.isSuccess(loaded)) {
        return $.model;
      }

      const { competition, topics } = loaded.value;

      const saved: Answers = {
        topics: topics.length,
        order: $.props.step === "topic-times" ? "separately" : topicOrder(competition, topics),
      };

      const target = stepAfter($.props.step, answers ?? saved, $.props.from, $.props.template);

      return $.run(navigateTo($.props.orgSlug, eventSlug ?? $.props.eventSlug, target, $.props.from, $.props.template));
    },
  },
  view: (h, model) => {
    const combined = AsyncResult.all({
      organization: h.queries.organization,
      competition: h.queries.competition,
      topics: h.queries.topics,
      classes: h.queries.classes,
      divisions: h.queries.divisions,
    });

    return AsyncResult.match(combined, {
      onInitial: () => RoutePending(h),
      onFailure: ({ cause }) => {
        const failure = Option.getOrUndefined(Cause.findErrorOption(cause));

        return failure && failure.status === 404 ? RouteNotFound(h) : RouteError(h);
      },
      onSuccess: ({ value: { organization, competition, topics, classes, divisions } }) => {
        if (competition.organization_id !== organization.id) {
          return RouteNotFound(h);
        }

        const { orgSlug, eventSlug, step, template } = h.props;

        if (!isSetupQuestion(step)) {
          return h.main();
        }

        // The times step is on the path while it's being answered, also before any topic has a time.
        const saved: Answers = {
          topics: topics.length,
          order: step === "topic-times" ? "separately" : topicOrder(competition, topics),
        };

        const { index, total, previous, last } = setupProgress(step, saved, template);

        const baseProps = {
          competition,
          topics,
          classes,
          divisions,
          saved,
          draft: draftOf(competition, topics, { classes, divisions }, saved.order),
          frame: {
            step: index + 1,
            total,
            direction: model.direction,
            exitLabel: "Close setup",
            exitHref: AppRoute.EventOverview.href({ params: { orgSlug, eventSlug } }),
            hasBack: Boolean(previous),
            hasSkip: step !== "name" && step !== "summary",
            action: last ? "Confirm" : "Continue",
          },
        };

        const stepProps: StepProps = template !== undefined ? { ...baseProps, template } : baseProps;

        return h.main().children(
          renderAnswer(h, step, stepProps, {
            RequestedBack: () => SetupPageMessage.ClickedBack(),
            RequestedSkip: () => SetupPageMessage.ClickedSkip(),
            Completed: ({ answers, eventSlug: nextEventSlug }) =>
              nextEventSlug !== undefined
                ? SetupPageMessage.CompletedStep({ answers, eventSlug: nextEventSlug })
                : SetupPageMessage.CompletedStep({ answers }),
          }),
        );
      },
    });
  },
});

export const SetupPage = SetupPageInner.pipe(Component.provide(SetupApiLayers));
