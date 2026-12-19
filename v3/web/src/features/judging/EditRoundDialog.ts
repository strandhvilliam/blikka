import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { NumberField } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { type Round, type RoundRanking, UpdateRound } from "@/api/rounds.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { UiButton, UiSegmentedControl } from "@/components/ui/kit.ts";

const RankingSchema = Schema.Literals(["none", "favorite", "ranked"]);

const EditRoundDialogProps = Schema.Struct({
  round: trustedJson<Round>(),
  title: Schema.String,
  buttonLabel: Schema.optionalKey(Schema.String),
});

const EditRoundDialogModel = Schema.Struct({
  open: Schema.Boolean,
  shortlistSize: Schema.Int,
  ranking: RankingSchema,
  saveError: Schema.Boolean,
});

const EditRoundDialogMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  UpdatedSize: { value: Schema.NullOr(Schema.Number) },
  UpdatedRanking: { ranking: RankingSchema },
  Submitted: {},
  Saved: {},
  Failed: {},
});

const clampSize = (value: number | null, fallback: number): number => {
  if (value === null || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(1, Math.min(50, Math.round(value)));
};

export const EditRoundDialog = Html.component({
  name: "EditRoundDialog",
  props: EditRoundDialogProps,
  model: EditRoundDialogModel,
  message: EditRoundDialogMessage,
}).make({
  init: ($) => ({
    open: false,
    shortlistSize: $.props.round.shortlist_size,
    ranking: $.props.round.ranking,
    saveError: false,
  }),
  update: {
    SetOpen: ($, { open }) =>
      open
        ? {
            open: true,
            shortlistSize: $.props.round.shortlist_size,
            ranking: $.props.round.ranking,
            saveError: false,
          }
        : $.evolve({ open: false }),
    UpdatedSize: ($, { value }) => {
      const next = clampSize(value, $.model.shortlistSize);

      return $.evolve({
        shortlistSize: next,
        ranking:
          next === 1
            ? "none"
            : $.model.ranking === "none" && $.props.round.voters === "jury"
              ? "favorite"
              : $.model.ranking,
      });
    },
    UpdatedRanking: ($, { ranking }) => $.evolve({ ranking }),
    Submitted: ($) => {
      const ranking: RoundRanking =
        $.model.shortlistSize === 1 || $.props.round.voters === "participants" ? "none" : $.model.ranking;

      return $.evolve({ saveError: false }).run(
        UpdateRound.make({
          competitionId: $.props.round.competition_id,
          roundId: $.props.round.id,
          body: {
            shortlist_size: $.model.shortlistSize,
            ranking,
          },
        }).pipe(
          Command.match({
            onSuccess: () => EditRoundDialogMessage.Saved(),
            onFailure: () => EditRoundDialogMessage.Failed(),
          }),
        ),
      );
    },
    Saved: ($) => $.evolve({ open: false, saveError: false }),
    Failed: ($) => $.evolve({ saveError: true }),
  },
  view: (h, model) => {
    const { round, title, buttonLabel } = h.props;
    const saving = h.isRunning(UpdateRound);
    const isJury = round.voters === "jury";

    const rankingOptions: ReadonlyArray<{ readonly value: RoundRanking; readonly label: string }> = isJury
      ? [
          { value: "favorite", label: "+ 1 favorite" },
          { value: "ranked", label: "Ranked 1–N" },
          { value: "none", label: "Unordered" },
        ]
      : [
          { value: "none", label: "Unordered" },
          { value: "favorite", label: "+ 1 favorite" },
          { value: "ranked", label: "Ranked 1–N" },
        ];

    return h.div.style({ display: "contents" }).children(
      UiButton(h, {
        onClick: EditRoundDialogMessage.SetOpen({ open: true }),
        children: buttonLabel ?? "Edit",
      }),
      FormDialogView(h, {
        key: `edit-round-dialog-${round.id}`,
        open: model.open,
        onOpenChange: (open) => EditRoundDialogMessage.SetOpen({ open }),
        title: `Edit ${title}`,
        description: "Adjust the shortlist rules before this round opens.",
        class: "max-w-md",
        children: h.form
          .class("flex flex-col gap-5")
          .on("submit", EditRoundDialogMessage.Submitted())
          .children(
            h.div.class("flex items-center justify-between gap-4").children(
              h.div
                .class("flex flex-col gap-0.5")
                .children(
                  h.span.class("text-sm font-medium text-foreground").children("Shortlist size"),
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children("How many entries each voter must pick before submitting."),
                ),
              NumberField(h, {
                key: `edit-round-size-${round.id}`,
                props: { value: model.shortlistSize, min: 1, max: 50, step: 1 },
                onEmit: {
                  Updated: ({ value }) => EditRoundDialogMessage.UpdatedSize({ value }),
                  Committed: ({ value }) => EditRoundDialogMessage.UpdatedSize({ value }),
                },
                view: (num) =>
                  num
                    .root(h.div.attr("data-slot", "number-input"))
                    .children(
                      num
                        .group(h.div.attr("data-slot", "number-input-group").class("w-20"))
                        .children(
                          num.input(
                            h.input
                              .attr("data-slot", "number-input-control")
                              .attr("aria-label", "Shortlist size")
                              .class("h-9 text-center font-mono text-sm"),
                          ),
                        ),
                    ),
              }),
            ),
            model.shortlistSize > 1 && isJury
              ? h.div.class("flex flex-col gap-2").children(
                  h.span.class("text-sm font-medium text-foreground").children("Ordering"),
                  UiSegmentedControl(h, {
                    key: `edit-round-ranking-${round.id}`,
                    "aria-label": "Shortlist ordering",
                    value: model.ranking,
                    options: rankingOptions,
                    onChange: (ranking) => EditRoundDialogMessage.UpdatedRanking({ ranking }),
                  }),
                )
              : null,
            FormError(h, model.saveError && "Couldn't save changes. Try again."),
            UiButton(h, {
              type: "submit",
              variant: "solid",
              class: "self-end",
              disabled: saving,
              pending: saving,
              children: "Save changes",
            }),
          ),
      }),
    );
  },
});
