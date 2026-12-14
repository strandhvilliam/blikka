import type * as Html from "effect/ui/html/Html";
import { IconLink } from "@/components/icons.ts";
import { UiInput } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { slugOf } from "@/lib/slug.ts";
import { SetupFrame, type SetupFrameOptions } from "./SetupFrame.ts";

export type EventNameStepOptions<M> = Pick<
  SetupFrameOptions<M>,
  | "key"
  | "labelId"
  | "progress"
  | "exit"
  | "direction"
  | "back"
  | "skip"
  | "action"
  | "submitting"
  | "error"
  | "onSubmit"
> & {
  readonly value: string;
  readonly onChange: (name: string) => M;
  readonly question?: string | undefined;
  readonly hint?: UiChild<M> | undefined;
  readonly placeholder?: string | undefined;
};

export const EventNameStep = <M>(h: Html.H<M>, opts: EventNameStepOptions<M>) => {
  const trimmed = opts.value.trim();

  return SetupFrame(h, {
    key: opts.key,
    labelId: opts.labelId,
    progress: opts.progress,
    exit: opts.exit,
    direction: opts.direction,
    back: opts.back,
    skip: opts.skip,
    action: opts.action,
    submitting: opts.submitting,
    error: opts.error,
    onSubmit: opts.onSubmit,
    question: opts.question ?? "What's the event called?",
    hint: opts.hint ?? "Participants see it, and the event's link is made from it.",
    complete: Boolean(trimmed),
    children: h.div.class("flex flex-col gap-2").children(
      UiInput(h, {
        "aria-labelledby": opts.labelId,
        autofocus: true,
        autocomplete: "off",
        placeholder: opts.placeholder ?? "Summer Photo Walk",
        required: true,
        maxLength: 100,
        "data-event-name-input": true,
        class: "py-3 text-lg",
        value: opts.value,
        onInput: opts.onChange,
      }),
      h.p
        .class("flex min-h-5 min-w-0 items-center gap-1.5 text-sm text-muted-foreground")
        .children(
          trimmed
            ? [
                IconLink(h, { "aria-hidden": true, class: "size-4 shrink-0" }),
                h.span.class("sr-only").children("Link:"),
                h.span.class("truncate font-mono text-xs").children(`/e/${slugOf(opts.value)}`),
              ]
            : null,
        ),
    ),
  });
};
