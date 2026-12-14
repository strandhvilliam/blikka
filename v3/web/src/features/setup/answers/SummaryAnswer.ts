import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { Card } from "@/components/Card.ts";
import type { SetupDraft } from "@/components/SetupPreview.ts";
import { toChildren, type UiChild } from "@/components/ui/types.ts";
import { position } from "@/lib/format.ts";
import { formatReference } from "@/lib/reference.ts";
import { slugOf } from "@/lib/slug.ts";
import { stamp, zoneName } from "@/lib/timeZone.ts";
import { SetupFrame } from "../SetupFrame.ts";
import { StepEvents, StepPropsSchema, framePropsFor } from "./stepProps.ts";

const SummaryMessage = UiSchema.TaggedEnum({
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  FinishedCurtain: {},
});

const Row = <M>(h: Html.H<M>, label: string, children: UiChild<M>) =>
  h.div
    .class("grid gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[7.5rem_minmax(0,1fr)]")
    .children(
      h.dt.class("text-sm text-muted-foreground").children(label),
      h.dd.class("flex min-w-0 flex-col gap-0.5 text-sm").children(...toChildren(children)),
    );

const EventSummaryCard = <M>(h: Html.H<M>, draft: SetupDraft) => {
  const name = draft.name.trim();
  const slug = name ? slugOf(name) : "";
  const topics = draft.topics.filter((topic) => topic.name.trim());
  const { opens, closes } = draft.window;

  return Card(h, {
    children: h.dl.class("divide-y divide-border").children(
      Row(h, "Event", [
        h.span.class("font-medium wrap-anywhere").children(name || "Your event"),
        slug ? h.span.class("font-mono text-xs text-muted-foreground wrap-anywhere").children(`/e/${slug}`) : null,
      ]),
      Row(
        h,
        "Topics",
        topics.length === 0
          ? h.span.class("text-muted-foreground").children("None")
          : topics.length === 1 && topics[0]
            ? h.span.class("font-medium wrap-anywhere").children(topics[0].name)
            : h.ol.class("flex flex-col gap-1").children(
                ...topics.map((topic, index) =>
                  h.li
                    .key(topic.key)
                    .class("grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-2")
                    .children(
                      h.span
                        .class("font-mono text-xs text-muted-foreground tabular-nums")
                        .children(position(index + 1)),
                      h.span.class("truncate font-medium").children(topic.name),
                      draft.order === "sequence" && draft.minutes
                        ? h.span.class("font-mono text-xs text-muted-foreground").children(`${draft.minutes} min`)
                        : null,
                      draft.order === "separately" && topic.opens
                        ? h.span.class("font-mono text-xs text-muted-foreground").children(stamp(topic.opens))
                        : null,
                    ),
                ),
              ),
      ),
      draft.classes.length > 0
        ? Row(h, "Classes", h.span.class("wrap-anywhere").children(draft.classes.join(", ")))
        : null,
      draft.divisions.length > 0
        ? Row(h, "Divisions", h.span.class("wrap-anywhere").children(draft.divisions.join(", ")))
        : null,
      Row(
        h,
        "Numbers",
        draft.numbers.mode === "assigned"
          ? [
              h.span("Assigned automatically"),
              h.span
                .class("font-mono text-xs text-muted-foreground")
                .children(`${[1, 2, 3].map((n) => formatReference(draft.numbers, n)).join(", ")} …`),
            ]
          : h.span(
              "Participants enter their own",
              draft.numbers.reference_prefix
                ? h.span
                    .class("font-mono text-xs text-muted-foreground")
                    .children(` · ${draft.numbers.reference_prefix}-…`)
                : null,
            ),
      ),
      Row(
        h,
        "Submissions",
        opens
          ? [
              h.span
                .class("font-mono text-xs")
                .children(
                  `${stamp(opens)}${
                    closes
                      ? ` – ${closes.slice(0, 10) === opens.slice(0, 10) ? closes.slice(11, 16) : stamp(closes)}`
                      : " · No deadline"
                  }`,
                ),
              h.span.class("font-mono text-xs text-muted-foreground").children(zoneName(draft.timeZone)),
            ]
          : h.span("Opened and closed by hand"),
      ),
    ),
  });
};

export const SummaryAnswer = Html.component({
  name: "SummaryAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    completing: Schema.Boolean,
  }),
  message: SummaryMessage,
  events: StepEvents,
}).make({
  init: () => ({ completing: false }),
  update: {
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => ($.model.completing ? $.model : $.evolve({ completing: true })),
    FinishedCurtain: ($) => $.emit(StepEvents.Completed({ answers: null })),
  },
  view: (h, model) => {
    const name = h.props.draft.name.trim();
    const slug = name ? slugOf(name) : "";

    return SetupFrame(h, {
      ...framePropsFor(h.props.frame, {
        back: SummaryMessage.ClickedBack(),
        skip: SummaryMessage.ClickedSkip(),
      }),
      labelId: h.id("heading"),
      question: "Review your event",
      hint: "Check the details to make sure everything looks right. You can still change anything later in Configuration.",
      completion: slug ? { title: "Event created", subtitle: `/e/${slug}` } : { title: "Event created" },
      completing: model.completing,
      complete: true,
      onSubmit: SummaryMessage.Submitted(),
      onCurtainDone: SummaryMessage.FinishedCurtain(),
      children: EventSummaryCard(h, h.props.draft),
    });
  },
});
