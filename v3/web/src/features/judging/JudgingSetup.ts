import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { NumberField } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import { CreateRound, CreateRoundsBatch } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { IconStar, IconUsers } from "@/components/icons.ts";
import { UiButton, UiCheckbox, UiSegmentedControl } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import {
  buildJuryRounds,
  buildPeerRound,
  defaultJudgingChoice,
  describeJuryShortlist,
  type JuryOrderChoice,
  totalSubmissions,
} from "./judgingSetup.logic.ts";

const ChoiceSchema = Schema.Literals(["peer", "jury"]);
const OrderChoiceSchema = Schema.Literals(["favorite", "ranked"]);
const PeerVotesSchema = Schema.Literals([1, 3]);

const JudgingSetupProps = Schema.Struct({
  competitionId: Schema.String,
  topics: trustedJson<ReadonlyArray<Topic>>(),
  classes: trustedJson<ReadonlyArray<Class>>(),
});

const JudgingSetupModel = Schema.Struct({
  choice: ChoiceSchema,
  switched: Schema.Boolean,
  peerPerTopic: Schema.Boolean,
  peerShortlistSize: PeerVotesSchema,
  includePhotos: Schema.Boolean,
  photoSize: Schema.Int,
  photoOrder: OrderChoiceSchema,
  includeSeries: Schema.Boolean,
  seriesSize: Schema.Int,
  seriesOrder: OrderChoiceSchema,
});

const JudgingSetupMessage = UiSchema.TaggedEnum({
  PickedChoice: { choice: ChoiceSchema },
  SetPeerPerTopic: { value: Schema.Boolean },
  SetPeerShortlistSize: { value: PeerVotesSchema },
  SetIncludePhotos: { value: Schema.Boolean },
  SetPhotoSize: { value: Schema.NullOr(Schema.Number) },
  SetPhotoOrder: { value: OrderChoiceSchema },
  SetIncludeSeries: { value: Schema.Boolean },
  SetSeriesSize: { value: Schema.NullOr(Schema.Number) },
  SetSeriesOrder: { value: OrderChoiceSchema },
  SubmittedPeer: { openNow: Schema.Boolean },
  SubmittedJury: {},
  SucceededSetup: { message: Schema.String },
  FailedSetup: { error: ApiError },
});

const ORDER_OPTIONS: ReadonlyArray<{ readonly value: JuryOrderChoice; readonly label: string }> = [
  { value: "favorite", label: "+ 1 favorite" },
  { value: "ranked", label: "Ranked 1–N" },
];

const clampSize = (value: number | null, fallback: number): number => {
  if (value === null || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(1, Math.min(50, Math.round(value)));
};

export const JudgingSetup = Html.component({
  name: "JudgingSetup",
  props: JudgingSetupProps,
  model: JudgingSetupModel,
  message: JudgingSetupMessage,
}).make({
  init: ($) => ({
    choice: defaultJudgingChoice($.props),
    switched: false,
    peerPerTopic: $.props.topics.length > 1,
    peerShortlistSize: 1,
    includePhotos: true,
    photoSize: 10,
    photoOrder: "favorite",
    includeSeries: $.props.topics.length > 1,
    seriesSize: 10,
    seriesOrder: "favorite",
  }),
  update: {
    PickedChoice: ($, { choice }) => (choice === $.model.choice ? $.model : $.evolve({ choice, switched: true })),
    SetPeerPerTopic: ($, { value }) => $.evolve({ peerPerTopic: value }),
    SetPeerShortlistSize: ($, { value }) => $.evolve({ peerShortlistSize: value }),
    SetIncludePhotos: ($, { value }) => $.evolve({ includePhotos: value }),
    SetPhotoSize: ($, { value }) => $.evolve({ photoSize: clampSize(value, $.model.photoSize) }),
    SetPhotoOrder: ($, { value }) => $.evolve({ photoOrder: value }),
    SetIncludeSeries: ($, { value }) => $.evolve({ includeSeries: value }),
    SetSeriesSize: ($, { value }) => $.evolve({ seriesSize: clampSize(value, $.model.seriesSize) }),
    SetSeriesOrder: ($, { value }) => $.evolve({ seriesOrder: value }),
    SubmittedPeer: ($, { openNow }) => {
      const round = buildPeerRound({
        topics: $.props.topics,
        perTopic: $.model.peerPerTopic,
        shortlistSize: $.model.peerShortlistSize,
      });

      return $.run(
        CreateRound.make({
          competitionId: $.props.competitionId,
          body: {
            ...round,
            open: openNow,
          },
        }).pipe(
          Command.match({
            onSuccess: () =>
              JudgingSetupMessage.SucceededSetup({
                message: openNow ? "Participant voting is open." : "Participant voting is set up as a draft.",
              }),
            onFailure: (error) => JudgingSetupMessage.FailedSetup({ error }),
          }),
        ),
      );
    },
    SubmittedJury: ($) => {
      const rounds = buildJuryRounds({
        topics: $.props.topics,
        classes: $.props.classes,
        includePhotos: $.model.includePhotos,
        photoSize: $.model.photoSize,
        photoOrder: $.model.photoOrder,
        includeSeries: $.model.includeSeries,
        seriesSize: $.model.seriesSize,
        seriesOrder: $.model.seriesOrder,
      });

      if (rounds.length === 0) {
        return $.model;
      }

      return $.run(
        CreateRoundsBatch.make({
          competitionId: $.props.competitionId,
          rounds,
        }).pipe(
          Command.match({
            onSuccess: () =>
              JudgingSetupMessage.SucceededSetup({
                message: "Jury judging is ready. Add jurors, then open when ready.",
              }),
            onFailure: (error) => JudgingSetupMessage.FailedSetup({ error }),
          }),
        ),
      );
    },
    SucceededSetup: ($, { message }) => $.run(toastSuccess(message)),
    FailedSetup: ($, { error }) =>
      $.run(
        toastError(
          errorText(
            error,
            { RoundHasNoEntries: "There are no submitted photos to vote on yet." },
            "Couldn't set up judging. Try again.",
          ),
        ),
      ),
  },
  view: (h, model) => {
    const { topics, classes } = h.props;
    const recommended = defaultJudgingChoice(h.props);
    const multiTopic = topics.length > 1;
    const submissions = totalSubmissions(topics);
    const pending = h.isRunning(CreateRound) || h.isRunning(CreateRoundsBatch);
    const juryRoundCount = (model.includePhotos ? 1 : 0) + (multiTopic && model.includeSeries ? 1 : 0);

    const peerVotesSubtitle =
      multiTopic && model.peerPerTopic
        ? model.peerShortlistSize === 1
          ? "Each participant picks their favorite in every topic."
          : "Each participant picks 3 photos in every topic."
        : model.peerShortlistSize === 1
          ? "Each participant picks their favorite photo overall."
          : "Each participant picks 3 photos overall.";

    const modeOption = (opts: {
      readonly id: "peer" | "jury";
      readonly title: string;
      readonly description: string;
      readonly icon: typeof IconUsers;
    }) => {
      const active = model.choice === opts.id;

      let btn = h.button
        .key(opts.id)
        .attr("type", "button")
        .attr("role", "radio")
        .attr("aria-checked", active ? "true" : "false")
        .attr("data-slot", "judging-mode-option")
        .on("click", JudgingSetupMessage.PickedChoice({ choice: opts.id }));

      if (active) {
        btn = btn.attr("data-active", "");
      }

      return btn.children(
        h.span
          .attr("data-slot", "judging-mode-title")
          .class("flex items-center gap-2 text-[14.5px] font-semibold")
          .children(
            h.span
              .attr("aria-hidden", "true")
              .attr("data-slot", "judging-mode-icon")
              .class("inline-flex")
              .children(opts.icon(h, { size: 16, stroke: 1.75 })),
            h.span.children(opts.title),
            recommended === opts.id
              ? h.span
                  .class(
                    "rounded-full bg-blue-hour/12 px-2 py-0.5 font-mono text-[10px] font-medium text-blue-hour-ink",
                  )
                  .children("Suggested")
              : null,
          ),
        h.span.class("text-[13px] leading-snug text-muted-foreground").children(opts.description),
      );
    };

    const shortlistControls = (opts: {
      readonly keyPrefix: string;
      readonly enabled: boolean;
      readonly size: number;
      readonly order: JuryOrderChoice;
      readonly sizeLabel: string;
      readonly orderLabel: string;
      readonly onSize: (value: number | null) => typeof JudgingSetupMessage.Type;
      readonly onOrder: (value: JuryOrderChoice) => typeof JudgingSetupMessage.Type;
    }) =>
      h.div
        .class(
          opts.enabled
            ? "flex shrink-0 flex-wrap items-center gap-2.5 transition-opacity"
            : "pointer-events-none flex shrink-0 flex-wrap items-center gap-2.5 opacity-30 transition-opacity",
        )
        .children(
          h.label.class("inline-flex items-center gap-2 text-xs text-muted-foreground").children(
            "Pick",
            NumberField(h, {
              key: `${opts.keyPrefix}-size`,
              props: { value: opts.size, min: 1, max: 50, step: 1, disabled: !opts.enabled },
              onEmit: {
                Updated: ({ value }) => opts.onSize(value),
                Committed: ({ value }) => opts.onSize(value),
              },
              view: (num) =>
                num
                  .root(h.div.attr("data-slot", "number-input"))
                  .children(
                    num
                      .group(h.div.attr("data-slot", "number-input-group").class("w-16"))
                      .children(
                        num.input(
                          h.input
                            .attr("data-slot", "number-input-control")
                            .attr("aria-label", opts.sizeLabel)
                            .disabled(!opts.enabled)
                            .class("h-8 text-center font-mono text-xs"),
                        ),
                      ),
                  ),
            }),
          ),
          opts.size > 1
            ? UiSegmentedControl(h, {
                key: `${opts.keyPrefix}-order`,
                "aria-label": opts.orderLabel,
                disabled: !opts.enabled,
                value: opts.order,
                options: ORDER_OPTIONS,
                onChange: opts.onOrder,
              })
            : null,
        );

    const peerGroupingLabel =
      submissions > 0
        ? `Vote on each topic separately or all ${submissions} photos together.`
        : "Vote on each topic separately or all photos together.";

    const photoCheckboxId = h.id("setup-topic-photos");
    const seriesCheckboxId = h.id("setup-participant-series");

    let panelEl = h.div.key(model.choice).attr("data-slot", "judging-setup-panel").class("flex flex-col gap-6");

    if (model.switched) {
      panelEl = panelEl.attr("data-switched", "");
    }

    const panelContent =
      model.choice === "jury"
        ? panelEl.children(
            h.div.class("flex flex-col divide-y divide-border border-y border-border").children(
              h.div.class("flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4.5").children(
                h.label
                  .attr("for", photoCheckboxId)
                  .class("flex min-w-55 flex-1 cursor-pointer items-start gap-3")
                  .children(
                    UiCheckbox(h, {
                      key: "include-photos",
                      id: photoCheckboxId,
                      checked: model.includePhotos,
                      class: "mt-0.5",
                      onToggle: JudgingSetupMessage.SetIncludePhotos({ value: !model.includePhotos }),
                    }),
                    h.span
                      .class(
                        model.includePhotos
                          ? "flex flex-col gap-1 transition-opacity"
                          : "flex flex-col gap-1 opacity-45 transition-opacity",
                      )
                      .children(
                        h.span
                          .class("flex flex-wrap items-baseline gap-x-2 gap-y-0.5")
                          .children(
                            h.span
                              .class("text-sm font-medium text-foreground")
                              .children(multiTopic ? "Topic photos" : "Photos"),
                            h.span
                              .class("text-xs text-muted-foreground")
                              .children(
                                multiTopic
                                  ? `All ${topics.length} topics judged separately`
                                  : "All submitted photos in one pool",
                              ),
                          ),
                        h.span.class("text-[13px] leading-snug text-muted-foreground").children(
                          describeJuryShortlist({
                            size: model.photoSize,
                            order: model.photoOrder,
                            target: "photo",
                            scope: multiTopic ? "topic" : "all",
                          }),
                        ),
                      ),
                  ),
                shortlistControls({
                  keyPrefix: "photo",
                  enabled: model.includePhotos,
                  size: model.photoSize,
                  order: model.photoOrder,
                  sizeLabel: "Photos shortlist size",
                  orderLabel: "Photos shortlist ordering",
                  onSize: (value) => JudgingSetupMessage.SetPhotoSize({ value }),
                  onOrder: (value) => JudgingSetupMessage.SetPhotoOrder({ value }),
                }),
              ),
              multiTopic
                ? h.div.class("flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4.5").children(
                    h.label
                      .attr("for", seriesCheckboxId)
                      .class("flex min-w-55 flex-1 cursor-pointer items-start gap-3")
                      .children(
                        UiCheckbox(h, {
                          key: "include-series",
                          id: seriesCheckboxId,
                          checked: model.includeSeries,
                          class: "mt-0.5",
                          onToggle: JudgingSetupMessage.SetIncludeSeries({ value: !model.includeSeries }),
                        }),
                        h.span
                          .class(
                            model.includeSeries
                              ? "flex flex-col gap-1 transition-opacity"
                              : "flex flex-col gap-1 opacity-45 transition-opacity",
                          )
                          .children(
                            h.span
                              .class("flex flex-wrap items-baseline gap-x-2 gap-y-0.5")
                              .children(
                                h.span.class("text-sm font-medium text-foreground").children("Participant series"),
                                h.span
                                  .class("text-xs text-muted-foreground")
                                  .children(
                                    classes.length > 0
                                      ? `Contact sheet per class (${classes.length} ${classes.length === 1 ? "class" : "classes"})`
                                      : "Contact sheet of each participant's photos",
                                  ),
                              ),
                            h.span.class("text-[13px] leading-snug text-muted-foreground").children(
                              describeJuryShortlist({
                                size: model.seriesSize,
                                order: model.seriesOrder,
                                target: "series",
                                scope: classes.length > 0 ? "class" : "all",
                              }),
                            ),
                          ),
                      ),
                    shortlistControls({
                      keyPrefix: "series",
                      enabled: model.includeSeries,
                      size: model.seriesSize,
                      order: model.seriesOrder,
                      sizeLabel: "Series shortlist size",
                      orderLabel: "Series shortlist ordering",
                      onSize: (value) => JudgingSetupMessage.SetSeriesSize({ value }),
                      onOrder: (value) => JudgingSetupMessage.SetSeriesOrder({ value }),
                    }),
                  )
                : null,
            ),
            h.div.class("flex flex-wrap items-center justify-between gap-4").children(
              h.div
                .class("flex flex-col gap-0.5 text-[13px] text-muted-foreground tabular-nums")
                .children(
                  h.strong
                    .class("font-medium text-foreground")
                    .children(
                      juryRoundCount === 0
                        ? "Select at least one category"
                        : `${juryRoundCount} draft ${juryRoundCount === 1 ? "round" : "rounds"} ready to create`,
                    ),
                  h.span.children(
                    "Jurors always get private 1–5 star culling to narrow down photos before shortlisting.",
                  ),
                ),
              UiButton(h, {
                variant: "solid",
                disabled: pending || juryRoundCount === 0,
                pending,
                onClick: JudgingSetupMessage.SubmittedJury(),
                children: "Set up jury judging",
              }),
            ),
          )
        : panelEl.children(
            h.div.class("flex flex-col divide-y divide-border border-y border-border").children(
              h.div.class("flex flex-wrap items-center justify-between gap-5 py-4.5").children(
                h.div
                  .class("flex min-w-55 flex-1 flex-col gap-0.5")
                  .children(
                    h.span.class("text-sm font-medium text-foreground").children("Votes per participant"),
                    h.span.class("text-[13px] text-muted-foreground").children(peerVotesSubtitle),
                  ),
                UiSegmentedControl(h, {
                  key: "peer-votes",
                  "aria-label": "Votes per participant",
                  value: model.peerShortlistSize === 3 ? "3" : "1",
                  options: [
                    { value: "1", label: "1 vote" },
                    { value: "3", label: "3 votes" },
                  ],
                  onChange: (value) => JudgingSetupMessage.SetPeerShortlistSize({ value: value === "3" ? 3 : 1 }),
                }),
              ),
              multiTopic
                ? h.div.class("flex flex-wrap items-center justify-between gap-5 py-4.5").children(
                    h.div
                      .class("flex min-w-55 flex-1 flex-col gap-0.5")
                      .children(
                        h.span.class("text-sm font-medium text-foreground").children("Grouping"),
                        h.span.class("text-[13px] text-muted-foreground").children(peerGroupingLabel),
                      ),
                    UiSegmentedControl(h, {
                      key: "peer-grouping",
                      "aria-label": "Grouping",
                      value: model.peerPerTopic ? "topic" : "all",
                      options: [
                        { value: "topic", label: `Per topic (${topics.length})` },
                        { value: "all", label: "All photos" },
                      ],
                      onChange: (value) => JudgingSetupMessage.SetPeerPerTopic({ value: value === "topic" }),
                    }),
                  )
                : null,
            ),
            h.div.class("flex flex-wrap items-center justify-between gap-4").children(
              h.div
                .class("flex flex-col gap-0.5 text-[13px] text-muted-foreground tabular-nums")
                .children(
                  h.strong
                    .class("font-medium text-foreground")
                    .children(
                      submissions > 0
                        ? `${submissions} ${submissions === 1 ? "submitted photo" : "submitted photos"} ready`
                        : "No photos submitted yet",
                    ),
                  h.span.children(
                    submissions > 0
                      ? "Own photos are hidden automatically from each voter."
                      : "Save as a draft and open once uploads arrive.",
                  ),
                ),
              h.div.class("flex flex-wrap items-center gap-2").children(
                submissions > 0
                  ? UiButton(h, {
                      variant: "outline",
                      disabled: pending,
                      onClick: JudgingSetupMessage.SubmittedPeer({ openNow: false }),
                      children: "Save as draft",
                    })
                  : null,
                UiButton(h, {
                  variant: "solid",
                  disabled: pending,
                  pending,
                  onClick: JudgingSetupMessage.SubmittedPeer({ openNow: submissions > 0 }),
                  children: submissions > 0 ? "Start voting now" : "Set up participant voting",
                }),
              ),
            ),
          );

    return h.div.class("flex w-full flex-col gap-6").children(
      h.div
        .attr("role", "radiogroup")
        .attr("aria-label", "How should winners be picked")
        .attr("data-slot", "judging-mode-track")
        .attr("data-choice", model.choice)
        .children(
          h.span.attr("aria-hidden", "true").attr("data-slot", "judging-mode-thumb"),
          modeOption({
            id: "peer",
            title: "Participants vote",
            description: "Everyone who submitted votes on everyone else's photos straight from the event page.",
            icon: IconUsers,
          }),
          modeOption({
            id: "jury",
            title: "Invited jury",
            description: "Give each juror one personal link covering all topics and classes you assign.",
            icon: IconStar,
          }),
        ),
      panelContent,
    );
  },
});
