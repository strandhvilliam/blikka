import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { makeRadioGroup, NumberField, Select } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import { CreateRound, type RoundRules } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconPlus } from "@/components/icons.ts";
import { UiButton, UiField, UiInput, UiSwitch } from "@/components/ui/kit.ts";
import { AppNavigation } from "@/routes/routes.ts";

const ALL = "all";

const TargetSchema = Schema.Literals(["photo", "series"]);
const VotersSchema = Schema.Literals(["jury", "participants"]);
const MethodSchema = Schema.Literals(["stars5", "stars10", "pick"]);
const SelectKeySchema = Schema.Literals(["topic", "class", "division"]);

type SelectKey = typeof SelectKeySchema.Type;

const TargetRadioGroup = makeRadioGroup({ value: TargetSchema });
const VotersRadioGroup = makeRadioGroup({ value: VotersSchema });
const MethodRadioGroup = makeRadioGroup({ value: MethodSchema });

const targetItems = [{ value: "photo" }, { value: "series" }] as const;
const votersItems = [{ value: "jury" }, { value: "participants" }] as const;
const methodItems = [{ value: "pick" }, { value: "stars5" }, { value: "stars10" }] as const;

const NewRoundProps = Schema.Struct({
  competition: trustedJson<Competition>(),
  topics: trustedJson<ReadonlyArray<Topic>>(),
  classes: trustedJson<ReadonlyArray<Class>>(),
  divisions: trustedJson<ReadonlyArray<Division>>(),
});

const NewRoundModel = Schema.Struct({
  open: Schema.Boolean,
  name: Schema.String,
  target: TargetSchema,
  voters: VotersSchema,
  method: MethodSchema,
  maxVotes: Schema.NullOr(Schema.Number),
  favorite: Schema.Boolean,
  topicId: Schema.String,
  classId: Schema.String,
  divisionId: Schema.String,
  openSelect: Schema.NullOr(SelectKeySchema),
  createError: Schema.Boolean,
});

const NewRoundMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  UpdatedName: { value: Schema.String },
  UpdatedTarget: { target: TargetSchema },
  UpdatedVoters: { voters: VotersSchema },
  UpdatedMethod: { method: MethodSchema },
  UpdatedMaxVotes: { value: Schema.NullOr(Schema.Number) },
  UpdatedFavorite: { favorite: Schema.Boolean },
  UpdatedPool: { key: SelectKeySchema, value: Schema.String },
  SetSelectOpen: { key: SelectKeySchema, open: Schema.Boolean },
  Submitted: {},
  Created: { roundId: Schema.String },
  FailedCreate: {},
});

type NewRoundMessageType = typeof NewRoundMessage.Type;

const initialModel = (open: boolean) => ({
  open,
  name: "",
  target: "photo" as const,
  voters: "jury" as const,
  method: "pick" as const,
  maxVotes: 10,
  favorite: true,
  topicId: ALL,
  classId: ALL,
  divisionId: ALL,
  openSelect: null,
  createError: false,
});

const chosen = (value: string) => (value === ALL ? null : value);

const PoolSelect = (
  h: Html.H<NewRoundMessageType>,
  opts: {
    readonly selectKey: SelectKey;
    readonly label: string;
    readonly all: string;
    readonly items: ReadonlyArray<{ readonly value: string; readonly label: string }>;
    readonly value: string;
    readonly open: boolean;
  },
) => {
  const options = [{ value: ALL, label: opts.all }, ...opts.items];

  return h.div.attr("data-slot", "field").children(
    Select(h, {
      key: `pool-select-${opts.selectKey}`,
      props: {
        open: opts.open,
        value: opts.value,
        items: options,
      },
      onEmit: {
        RequestedOpen: () => NewRoundMessage.SetSelectOpen({ key: opts.selectKey, open: true }),
        RequestedClose: () => NewRoundMessage.SetSelectOpen({ key: opts.selectKey, open: false }),
        Picked: ({ value }) =>
          NewRoundMessage.UpdatedPool({
            key: opts.selectKey,
            value: Schema.is(Schema.String)(value) ? value : ALL,
          }),
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.style({ display: "contents" }).children(
          select.label(h.div.attr("data-slot", "field-label")).children(opts.label),
          select
            .trigger(h.button.attr("data-slot", "select-trigger"))
            .children(select.value(h.span.attr("data-slot", "select-value"))),
          select.backdrop(h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent" })),
          select
            .positioner(
              h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
            )
            ?.children(
              select.popup(h.div.attr("data-slot", "select-content")).children(
                select.list(h.div).children(
                  ...options.map((item) =>
                    select.item({ element: h.div.attr("data-slot", "select-item"), value: item.value }).children(
                      select.itemText(h.div).children(item.label),
                      select
                        .itemIndicator({
                          element: h.span.attr("data-slot", "select-item-indicator"),
                          value: item.value,
                        })
                        ?.children(IconCheck(h, { size: 14 })),
                    ),
                  ),
                ),
              ),
            ),
        ),
    }),
  );
};

export const NewRound = Html.component({
  name: "NewRound",
  props: NewRoundProps,
  model: NewRoundModel,
  message: NewRoundMessage,
}).make({
  init: () => initialModel(false),
  update: {
    SetOpen: ($, { open }) => (open ? initialModel(true) : $.evolve({ open: false, openSelect: null })),
    UpdatedName: ($, { value }) => $.evolve({ name: value }),
    UpdatedTarget: ($, { target }) => $.evolve({ target }),
    UpdatedVoters: ($, { voters }) => $.evolve({ voters }),
    UpdatedMethod: ($, { method }) => $.evolve({ method }),
    UpdatedMaxVotes: ($, { value }) => $.evolve({ maxVotes: value }),
    UpdatedFavorite: ($, { favorite }) => $.evolve({ favorite }),
    UpdatedPool: ($, { key, value }) => {
      if (key === "topic") {
        return $.evolve({ topicId: value, openSelect: null });
      }

      if (key === "class") {
        return $.evolve({ classId: value, openSelect: null });
      }

      return $.evolve({ divisionId: value, openSelect: null });
    },
    SetSelectOpen: ($, { key, open }) =>
      $.evolve({ openSelect: open ? key : $.model.openSelect === key ? null : $.model.openSelect }),
    Submitted: ($) => {
      const trimmed = $.model.name.trim();

      if (!trimmed || ($.model.method === "pick" && !$.model.maxVotes)) {
        return $.model;
      }

      const rules: RoundRules =
        $.model.method === "pick"
          ? { method: "pick", max_votes: $.model.maxVotes ?? 1, favorite: $.model.favorite }
          : { method: "rating", scale: $.model.method === "stars10" ? 10 : 5, favorite: $.model.favorite };

      const isSeries = $.model.target === "series";

      return $.evolve({ createError: false }).run(
        CreateRound.make({
          competitionId: $.props.competition.id,
          body: {
            name: trimmed,
            target: $.model.target,
            voters: $.model.voters,
            rules,
            topic_id: isSeries ? null : chosen($.model.topicId),
            class_id: chosen($.model.classId),
            division_id: chosen($.model.divisionId),
          },
        }).pipe(
          Command.match({
            onSuccess: (round) => NewRoundMessage.Created({ roundId: round.id }),
            onFailure: () => NewRoundMessage.FailedCreate(),
          }),
        ),
      );
    },
    Created: ($, { roundId }) =>
      $.set(initialModel(false)).run(
        AppNavigation.EventJudgingRound.push({
          params: {
            organizationId: $.props.competition.organization_id,
            competitionId: $.props.competition.id,
            roundId,
          },
        }).pipe(Command.asNoop),
      ),
    FailedCreate: ($) => $.evolve({ createError: true }),
  },
  view: (h, model) => {
    const { topics, classes, divisions } = h.props;
    const isSeries = model.target === "series";
    const creating = h.isRunning(CreateRound);
    const nameId = h.id("name");
    const targetId = h.id("target");
    const votersId = h.id("voters");
    const methodId = h.id("method");

    return h.div.style({ display: "contents" }).children(
      UiButton(h, {
        variant: "solid",
        onClick: NewRoundMessage.SetOpen({ open: true }),
        children: [IconPlus(h), "New round"],
      }),
      FormDialogView(h, {
        key: "new-round-dialog",
        open: model.open,
        onOpenChange: (open) => NewRoundMessage.SetOpen({ open }),
        title: "New round",
        description: "The entries are fixed when you open the round.",
        class: "max-w-lg",
        children: h.form
          .class("flex flex-col gap-6")
          .on("submit", NewRoundMessage.Submitted())
          .children(
            UiField(h, {
              id: nameId,
              label: "Name",
              children: UiInput(h, {
                id: nameId,
                autofocus: true,
                required: true,
                maxLength: 100,
                placeholder: isSeries ? "8 hours series" : "Jury round",
                value: model.name,
                onInput: (value) => NewRoundMessage.UpdatedName({ value }),
              }),
            }),
            h.fieldset
              .attr("data-slot", "field-set")
              .class("flex flex-col gap-3")
              .children(
                h.legend
                  .attr("data-slot", "field-legend")
                  .attr("id", targetId)
                  .class("mb-3 text-sm font-medium")
                  .children("What are they judging?"),
                TargetRadioGroup(h, {
                  key: "target-radio",
                  props: { value: model.target, items: targetItems },
                  onEmit: { Picked: ({ value }) => NewRoundMessage.UpdatedTarget({ target: value }) },
                  view: (group) =>
                    group
                      .root(
                        h.div
                          .attr("data-slot", "radio-group")
                          .attr("aria-labelledby", targetId)
                          .class("flex flex-col gap-3"),
                      )
                      .children(
                        h.label
                          .attr("data-slot", "label")
                          .class("flex items-center gap-2")
                          .children(
                            group.radio({ element: h.button.attr("data-slot", "radio"), value: "photo" }).children(
                              group.indicator({
                                element: h.span.attr("data-slot", "radio-indicator"),
                                value: "photo",
                              }),
                            ),
                            "Individual photos",
                          ),
                        h.label
                          .attr("data-slot", "label")
                          .class("flex items-center gap-2")
                          .children(
                            group.radio({ element: h.button.attr("data-slot", "radio"), value: "series" }).children(
                              group.indicator({
                                element: h.span.attr("data-slot", "radio-indicator"),
                                value: "series",
                              }),
                            ),
                            "Participant series (contact sheet)",
                          ),
                      ),
                }),
              ),
            h.fieldset
              .attr("data-slot", "field-set")
              .class("flex flex-col gap-3")
              .children(
                h.legend
                  .attr("data-slot", "field-legend")
                  .attr("id", votersId)
                  .class("mb-3 text-sm font-medium")
                  .children("Who votes?"),
                VotersRadioGroup(h, {
                  key: "voters-radio",
                  props: { value: model.voters, items: votersItems },
                  onEmit: { Picked: ({ value }) => NewRoundMessage.UpdatedVoters({ voters: value }) },
                  view: (group) =>
                    group
                      .root(
                        h.div
                          .attr("data-slot", "radio-group")
                          .attr("aria-labelledby", votersId)
                          .class("flex flex-col gap-3"),
                      )
                      .children(
                        h.label
                          .attr("data-slot", "label")
                          .class("flex items-center gap-2")
                          .children(
                            group.radio({ element: h.button.attr("data-slot", "radio"), value: "jury" }).children(
                              group.indicator({
                                element: h.span.attr("data-slot", "radio-indicator"),
                                value: "jury",
                              }),
                            ),
                            "A jury you invite by email",
                          ),
                        h.label
                          .attr("data-slot", "label")
                          .class("flex items-center gap-2")
                          .children(
                            group
                              .radio({ element: h.button.attr("data-slot", "radio"), value: "participants" })
                              .children(
                                group.indicator({
                                  element: h.span.attr("data-slot", "radio-indicator"),
                                  value: "participants",
                                }),
                              ),
                            isSeries
                              ? "The participants, on everyone else's series"
                              : "The participants, on everyone else's photos",
                          ),
                      ),
                }),
              ),
            h.fieldset
              .attr("data-slot", "field-set")
              .class("flex flex-col gap-3")
              .children(
                h.legend
                  .attr("data-slot", "field-legend")
                  .attr("id", methodId)
                  .class("mb-3 text-sm font-medium")
                  .children("How do they vote?"),
                MethodRadioGroup(h, {
                  key: "method-radio",
                  props: { value: model.method, items: methodItems },
                  onEmit: { Picked: ({ value }) => NewRoundMessage.UpdatedMethod({ method: value }) },
                  view: (group) =>
                    group
                      .root(
                        h.div
                          .attr("data-slot", "radio-group")
                          .attr("aria-labelledby", methodId)
                          .class("flex flex-col gap-3"),
                      )
                      .children(
                        h.label
                          .attr("data-slot", "label")
                          .class("flex items-center gap-2")
                          .children(
                            group.radio({ element: h.button.attr("data-slot", "radio"), value: "pick" }).children(
                              group.indicator({
                                element: h.span.attr("data-slot", "radio-indicator"),
                                value: "pick",
                              }),
                            ),
                            "Pick a shortlist",
                          ),
                        h.label
                          .attr("data-slot", "label")
                          .class("flex items-center gap-2")
                          .children(
                            group.radio({ element: h.button.attr("data-slot", "radio"), value: "stars5" }).children(
                              group.indicator({
                                element: h.span.attr("data-slot", "radio-indicator"),
                                value: "stars5",
                              }),
                            ),
                            `Rate every ${isSeries ? "series" : "photo"}, 1 to 5 stars`,
                          ),
                        h.label
                          .attr("data-slot", "label")
                          .class("flex items-center gap-2")
                          .children(
                            group.radio({ element: h.button.attr("data-slot", "radio"), value: "stars10" }).children(
                              group.indicator({
                                element: h.span.attr("data-slot", "radio-indicator"),
                                value: "stars10",
                              }),
                            ),
                            `Rate every ${isSeries ? "series" : "photo"}, 1 to 10 stars`,
                          ),
                      ),
                }),
                model.method === "pick"
                  ? h.div.class("ms-6 flex flex-col gap-3").children(
                      h.label
                        .attr("data-slot", "label")
                        .class("flex items-center gap-3")
                        .children(
                          "Picks per voter",
                          NumberField(h, {
                            key: "max-votes",
                            props: {
                              value: model.maxVotes,
                              min: 1,
                              max: 100,
                              step: 1,
                            },
                            onEmit: {
                              Updated: ({ value }) => NewRoundMessage.UpdatedMaxVotes({ value }),
                              Committed: ({ value }) => NewRoundMessage.UpdatedMaxVotes({ value }),
                            },
                            view: (num) =>
                              num
                                .root(h.div.attr("data-slot", "number-input"))
                                .children(
                                  num
                                    .group(h.div.attr("data-slot", "number-input-group").class("w-24"))
                                    .children(
                                      num.input(
                                        h.input
                                          .attr("data-slot", "number-input-control")
                                          .attr("aria-label", "Picks per voter"),
                                      ),
                                    ),
                                ),
                          }),
                        ),
                    )
                  : null,
                h.label
                  .attr("data-slot", "label")
                  .class("flex items-center gap-3")
                  .children(
                    UiSwitch(h, {
                      checked: model.favorite,
                      onToggle: (favorite) => NewRoundMessage.UpdatedFavorite({ favorite }),
                    }),
                    "Each voter also marks one favorite",
                  ),
              ),
            !isSeries || classes.length > 0 || divisions.length > 0
              ? h.fieldset
                  .attr("data-slot", "field-set")
                  .class("flex flex-col gap-3")
                  .children(
                    h.legend
                      .attr("data-slot", "field-legend")
                      .class("mb-3 text-sm font-medium")
                      .children(isSeries ? "Which series?" : "Which photos?"),
                    !isSeries
                      ? PoolSelect(h, {
                          selectKey: "topic",
                          label: "Topic",
                          all: "All topics",
                          items: topics.map((topic) => ({
                            value: topic.id,
                            label: `${topic.position}. ${topic.name}`,
                          })),
                          value: model.topicId,
                          open: model.openSelect === "topic",
                        })
                      : null,
                    classes.length > 0
                      ? PoolSelect(h, {
                          selectKey: "class",
                          label: "Class",
                          all: "All classes",
                          items: classes.map((entry) => ({ value: entry.id, label: entry.name })),
                          value: model.classId,
                          open: model.openSelect === "class",
                        })
                      : null,
                    divisions.length > 0
                      ? PoolSelect(h, {
                          selectKey: "division",
                          label: "Division",
                          all: "All divisions",
                          items: divisions.map((entry) => ({ value: entry.id, label: entry.name })),
                          value: model.divisionId,
                          open: model.openSelect === "division",
                        })
                      : null,
                  )
              : null,
            FormError(h, model.createError && "Couldn't create the round. Try again."),
            UiButton(h, {
              type: "submit",
              variant: "solid",
              class: "self-end",
              disabled: creating || !model.name.trim() || (model.method === "pick" && !model.maxVotes),
              pending: creating,
              children: "Create round",
            }),
          ),
      }),
    );
  },
});
