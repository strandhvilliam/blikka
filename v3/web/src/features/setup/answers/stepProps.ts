import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { Topic } from "@/api/topics.ts";
import type { SetupDraft } from "@/components/SetupPreview.ts";

export const TopicOrderSchema = Schema.Literals(["all", "sequence", "separately"]);

export const SetupTemplateSchema = Schema.Literals(["marathon", "by-camera"]);

export const AnswersSchema = Schema.Struct({
  topics: Schema.Number,
  order: TopicOrderSchema,
});

export const StepFrameSchema = Schema.Struct({
  step: Schema.Number,
  total: Schema.Number,
  exitLabel: Schema.String,
  exitHref: Schema.String,
  direction: Schema.Literals(["forward", "back"]),
  hasBack: Schema.Boolean,
  hasSkip: Schema.Boolean,
  action: Schema.String,
});

export const StepPropsSchema = Schema.Struct({
  competition: trustedJson<Competition>(),
  topics: trustedJson<ReadonlyArray<Topic>>(),
  classes: trustedJson<ReadonlyArray<Class>>(),
  divisions: trustedJson<ReadonlyArray<Division>>(),
  saved: AnswersSchema,
  template: Schema.optional(SetupTemplateSchema),
  draft: trustedJson<SetupDraft>(),
  frame: StepFrameSchema,
});

export type StepProps = typeof StepPropsSchema.Type;

export const StepEvents = UiSchema.TaggedEnum({
  RequestedBack: {},
  RequestedSkip: {},
  Completed: {
    answers: Schema.NullOr(AnswersSchema),
    eventSlug: Schema.optional(Schema.String),
  },
});

export const framePropsFor = <Back, Skip>(
  frame: StepProps["frame"],
  messages: { readonly back: Back; readonly skip: Skip },
) => ({
  progress: [frame.step, frame.total] as const,
  exit: { label: frame.exitLabel, href: frame.exitHref },
  direction: frame.direction,
  back: frame.hasBack ? messages.back : undefined,
  skip: frame.hasSkip ? messages.skip : undefined,
  action: frame.action,
});
