import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import { type Competition, PublishCompetition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { Topic } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { FormError } from "@/components/FormError.ts";
import { draftOf, SetupPreview } from "@/components/SetupPreview.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import { toChildren, type UiChild } from "@/components/ui/types.ts";
import { formatReference, referenceModes } from "@/lib/reference.ts";
import type { SetupQuestion } from "@/lib/setupQuestions.ts";
import { stamp, zoneName } from "@/lib/timeZone.ts";
import { AppRoute } from "@/routes/routes.ts";

const orderWords = {
  all: "all at once",
  sequence: "one after another",
  separately: "on a schedule",
} as const;

const DraftMessage = UiSchema.TaggedEnum({
  ClickedPublish: {},
  Published: {},
  FailedPublish: { message: Schema.String },
});

const Answer = <M>(
  h: Html.H<M>,
  opts: {
    readonly label: string;
    readonly edit: UiChild<M>;
    readonly children: UiChild<M>;
  },
) =>
  h.div
    .class(
      "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 px-5 py-4 sm:grid-cols-[8rem_minmax(0,1fr)_auto]",
    )
    .children(
      h.dt.class("text-sm text-muted-foreground").children(opts.label),
      h.dd
        .class("col-start-1 flex min-w-0 flex-col gap-1 sm:col-start-2 sm:row-start-1")
        .children(...toChildren(opts.children)),
      h.div.class("col-start-2 row-span-2 row-start-1 -my-1 sm:col-start-3 sm:row-span-1").children(opts.edit),
    );

export const DraftOverview = Html.component({
  name: "DraftOverview",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    classes: trustedJson<ReadonlyArray<Class>>(),
    divisions: trustedJson<ReadonlyArray<Division>>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    publishError: Schema.NullOr(Schema.String),
  }),
  message: DraftMessage,
}).make({
  init: () => ({ publishError: null }),
  update: {
    ClickedPublish: ($) =>
      $.evolve({ publishError: null }).run(
        PublishCompetition.make({ id: $.props.competition.id }).pipe(
          Command.match({
            onSuccess: () => DraftMessage.Published(),
            onFailure: (error) =>
              DraftMessage.FailedPublish({
                message: errorText(
                  error,
                  { CompetitionHasNoTopics: "Add a topic before publishing." },
                  "Couldn't publish the event. Try again.",
                ),
              }),
          }),
        ),
      ),
    Published: ($) => $.evolve({ publishError: null }),
    FailedPublish: ($, { message }) => $.evolve({ publishError: message }),
  },
  view: (h, model) => {
    const { competition, topics, classes, divisions, canWrite } = h.props;
    const saved = draftOf(competition, topics, { classes, divisions });
    const draft = { ...saved, window: { ...saved.window, byHand: !saved.window.opens } };
    const scheduled = draft.topics.filter((topic) => topic.opens).length;
    const { opens, closes } = draft.window;
    const publishing = h.isRunning(PublishCompetition);

    const edit = (step: SetupQuestion, label: string) =>
      canWrite
        ? UiLinkButton(h, {
            variant: "ghost",
            "aria-label": label,
            class: "no-underline hover:bg-foreground/5",
            href: AppRoute.EventSetup.href({
              params: { organizationId: competition.organization_id, competitionId: competition.id, step },
              search: { from: "overview" },
            }),
            children: "Edit",
          })
        : null;

    return h.div.style({ display: "contents" }).children(
      Card(h, {
        class: "flex flex-wrap items-center gap-x-3 gap-y-2 py-3 ps-5 pe-3",
        children: [
          h.span.attr("aria-hidden", "true").class("size-2 shrink-0 rounded-full border border-muted-foreground"),
          h.span.class("font-medium").children("Draft"),
          h.span
            .class("text-sm text-muted-foreground")
            .children(`Only your organization can see it.${topics.length === 0 ? " Add a topic to publish it." : ""}`),
          canWrite
            ? UiButton(h, {
                variant: "solid",
                class: "ms-auto",
                disabled: publishing || topics.length === 0,
                onClick: DraftMessage.ClickedPublish(),
                children: "Publish",
              })
            : null,
        ],
      }),
      FormError(h, model.publishError),
      h.div.class("grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]").children(
        Card(h, {
          class: "overflow-hidden",
          children: [
            h.div
              .class("flex h-12 items-center border-b border-border px-5")
              .children(h.h2.class("font-semibold").children("Your event")),
            h.dl.class("divide-y divide-border").children(
              Answer(h, {
                label: "Name",
                edit: edit("name", "Edit the name"),
                children: [
                  h.p.class("wrap-anywhere").children(competition.name),
                  h.p.class("font-mono text-xs text-muted-foreground wrap-anywhere").children(`/e/${competition.slug}`),
                ],
              }),
              Answer(h, {
                label: "Topics",
                edit: edit("topics", "Edit the topics"),
                children:
                  topics.length === 0
                    ? h.p
                        .class("flex items-center gap-2")
                        .children(
                          h.span.attr("aria-hidden", "true").class("size-2 shrink-0 rounded-full bg-golden-hour"),
                          "No topics yet",
                        )
                    : [
                        h.p(topics.length === 1 ? "1 topic" : `${topics.length} topics, ${orderWords[draft.order]}`),
                        draft.order === "sequence"
                          ? h.p
                              .class("font-mono text-xs text-muted-foreground")
                              .children(draft.minutes ? `${draft.minutes} MIN EACH` : "NO TIME LIMIT")
                          : null,
                        draft.order === "separately"
                          ? h.p
                              .class("font-mono text-xs text-muted-foreground")
                              .children(`${scheduled}/${topics.length} WITH TIMES`)
                          : null,
                      ],
              }),
              topics.length > 1
                ? Answer(h, {
                    label: "Classes",
                    edit: edit("classes", "Edit the classes"),
                    children: h.p
                      .class("wrap-anywhere")
                      .children(classes.length === 0 ? "None" : classes.map((entry) => entry.name).join(", ")),
                  })
                : null,
              Answer(h, {
                label: "Divisions",
                edit: edit("divisions", "Edit the divisions"),
                children: h.p
                  .class("wrap-anywhere")
                  .children(divisions.length === 0 ? "None" : divisions.map((entry) => entry.name).join(", ")),
              }),
              Answer(h, {
                label: "Numbers",
                edit: edit("numbers", "Edit how participants get their number"),
                children: [
                  h.p(referenceModes.find((mode) => mode.value === competition.reference_mode)?.label ?? ""),
                  h.p
                    .class("font-mono text-xs text-muted-foreground")
                    .children(`LIKE ${formatReference(competition, competition.reference_digits ? 42 : 142)}`),
                ],
              }),
              Answer(h, {
                label: "Submissions",
                edit: edit("window", "Edit when photos can be submitted"),
                children: opens
                  ? [
                      h.p
                        .class("font-mono text-xs")
                        .children(`${stamp(opens)}${closes ? ` – ${stamp(closes)}` : " · NO DEADLINE"}`),
                      h.p
                        .class("font-mono text-xs text-muted-foreground uppercase")
                        .children(zoneName(competition.time_zone)),
                    ]
                  : [
                      h.p("By hand"),
                      h.p
                        .class("text-sm text-muted-foreground")
                        .children("Once it's published, open them from Configuration."),
                    ],
              }),
            ),
          ],
        }),
        SetupPreview(h, draft),
      ),
    );
  },
});
