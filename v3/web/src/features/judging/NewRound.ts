import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import { CreateRound, type Round, type RoundRules, UpdateRound } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconPlus } from "@/components/icons.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { AppNavigation } from "@/routes/routes.ts";
import {
  ALL_POOL,
  type Method,
  MethodSchema,
  NewRoundPoolFieldset,
  NewRoundRulesFieldsets,
  SelectKeySchema,
  type SplitBy,
  SplitBySchema,
  TargetSchema,
  VotersSchema,
} from "./NewRoundFormFields.ts";

const NewRoundProps = Schema.Struct({
  competition: trustedJson<Competition>(),
  topics: trustedJson<ReadonlyArray<Topic>>(),
  classes: trustedJson<ReadonlyArray<Class>>(),
  divisions: trustedJson<ReadonlyArray<Division>>(),
  round: Schema.optionalKey(trustedJson<Round>()),
  buttonLabel: Schema.optionalKey(Schema.String),
  buttonVariant: Schema.optionalKey(Schema.Literals(["solid", "secondary", "outline", "ghost"])),
});

const NewRoundModel = Schema.Struct({
  open: Schema.Boolean,
  name: Schema.String,
  target: TargetSchema,
  splitBy: SplitBySchema,
  voters: VotersSchema,
  method: MethodSchema,
  maxVotes: Schema.NullOr(Schema.Number),
  favorite: Schema.Boolean,
  showMethod: Schema.Boolean,
  topicId: Schema.String,
  classId: Schema.String,
  divisionId: Schema.String,
  openSelect: Schema.NullOr(SelectKeySchema),
  saveError: Schema.Boolean,
});

const NewRoundMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  UpdatedName: { value: Schema.String },
  UpdatedTarget: { target: TargetSchema },
  UpdatedSplitBy: { splitBy: SplitBySchema },
  UpdatedVoters: { voters: VotersSchema },
  UpdatedMethod: { method: MethodSchema },
  UpdatedMaxVotes: { value: Schema.NullOr(Schema.Number) },
  UpdatedFavorite: { favorite: Schema.Boolean },
  ToggledShowMethod: {},
  UpdatedPool: { key: SelectKeySchema, value: Schema.String },
  SetSelectOpen: { key: SelectKeySchema, open: Schema.Boolean },
  Submitted: {},
  Created: { roundId: Schema.String },
  SavedEdit: {},
  FailedSave: {},
});

const methodOf = (rules: RoundRules): Method =>
  rules.method === "pick" ? "pick" : rules.scale === 10 ? "stars10" : "stars5";

const modelFromProps = (
  open: boolean,
  props: {
    readonly topics: ReadonlyArray<Topic>;
    readonly round?: Round | undefined;
  },
) => {
  if (props.round) {
    const r = props.round;

    return {
      open,
      name: r.name,
      target: r.target,
      splitBy: r.split_by,
      voters: r.voters,
      method: methodOf(r.rules),
      maxVotes: r.rules.method === "pick" ? r.rules.max_votes : 10,
      favorite: r.rules.favorite,
      showMethod: false,
      topicId: r.topic_id ?? ALL_POOL,
      classId: r.class_id ?? ALL_POOL,
      divisionId: r.division_id ?? ALL_POOL,
      openSelect: null,
      saveError: false,
    };
  }

  return {
    open,
    name: "",
    target: "photo" as const,
    splitBy: props.topics.length > 1 ? ("topic" as const) : ("none" as const),
    voters: "jury" as const,
    method: "pick" as const,
    maxVotes: 10,
    favorite: true,
    showMethod: false,
    topicId: ALL_POOL,
    classId: ALL_POOL,
    divisionId: ALL_POOL,
    openSelect: null,
    saveError: false,
  };
};

const chosen = (value: string) => (value === ALL_POOL ? null : value);

export const NewRound = Html.component({
  name: "NewRound",
  props: NewRoundProps,
  model: NewRoundModel,
  message: NewRoundMessage,
}).make({
  init: ($) => modelFromProps(false, $.props),
  update: {
    SetOpen: ($, { open }) => (open ? modelFromProps(true, $.props) : $.evolve({ open: false, openSelect: null })),
    UpdatedName: ($, { value }) => $.evolve({ name: value }),
    UpdatedTarget: ($, { target }) => {
      let splitBy: SplitBy = $.model.splitBy;

      if (target === "series" && splitBy === "topic") {
        splitBy = $.props.classes.length > 0 ? "class" : "none";
      }

      return $.evolve({
        target,
        splitBy,
        topicId: target === "series" ? ALL_POOL : $.model.topicId,
      });
    },
    UpdatedSplitBy: ($, { splitBy }) =>
      $.evolve({
        splitBy,
        topicId: splitBy === "topic" ? ALL_POOL : $.model.topicId,
        classId: splitBy === "class" ? ALL_POOL : $.model.classId,
        divisionId: splitBy === "division" ? ALL_POOL : $.model.divisionId,
      }),
    UpdatedVoters: ($, { voters }) =>
      $.evolve({
        voters,
        ...(voters === "participants" && !$.model.showMethod
          ? { method: "pick" as const, maxVotes: 1, favorite: false }
          : voters === "jury" && !$.model.showMethod
            ? { method: "pick" as const, maxVotes: 10, favorite: true }
            : {}),
      }),
    UpdatedMethod: ($, { method }) => $.evolve({ method }),
    UpdatedMaxVotes: ($, { value }) => $.evolve({ maxVotes: value }),
    UpdatedFavorite: ($, { favorite }) => $.evolve({ favorite }),
    ToggledShowMethod: ($) => $.evolve({ showMethod: !$.model.showMethod }),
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
      const splitBy = $.model.splitBy;

      const fields = {
        name: trimmed,
        target: $.model.target,
        split_by: splitBy,
        voters: $.model.voters,
        rules,
        topic_id: isSeries || splitBy === "topic" ? null : chosen($.model.topicId),
        class_id: splitBy === "class" ? null : chosen($.model.classId),
        division_id: splitBy === "division" ? null : chosen($.model.divisionId),
      };

      if ($.props.round) {
        return $.evolve({ saveError: false }).run(
          UpdateRound.make({
            competitionId: $.props.competition.id,
            roundId: $.props.round.id,
            body: fields,
          }).pipe(
            Command.match({
              onSuccess: () => NewRoundMessage.SavedEdit(),
              onFailure: () => NewRoundMessage.FailedSave(),
            }),
          ),
        );
      }

      return $.evolve({ saveError: false }).run(
        CreateRound.make({
          competitionId: $.props.competition.id,
          body: fields,
        }).pipe(
          Command.match({
            onSuccess: (round) => NewRoundMessage.Created({ roundId: round.id }),
            onFailure: () => NewRoundMessage.FailedSave(),
          }),
        ),
      );
    },
    Created: ($, { roundId }) =>
      $.set(modelFromProps(false, $.props)).run(
        AppNavigation.EventJudgingRound.push({
          params: {
            organizationId: $.props.competition.organization_id,
            competitionId: $.props.competition.id,
            roundId,
          },
        }).pipe(Command.asNoop),
      ),
    SavedEdit: ($) => $.evolve({ open: false, openSelect: null, saveError: false }),
    FailedSave: ($) => $.evolve({ saveError: true }),
  },
  view: (h, model) => {
    const { topics, classes, divisions, round } = h.props;
    const isEditing = round !== undefined;
    const isSeries = model.target === "series";
    const saving = h.isRunning(CreateRound) || h.isRunning(UpdateRound);
    const nameId = h.id("name");

    return h.div.style({ display: "contents" }).children(
      UiButton(h, {
        variant:
          h.props.buttonVariant === "secondary"
            ? undefined
            : (h.props.buttonVariant ?? (isEditing ? undefined : "solid")),
        onClick: NewRoundMessage.SetOpen({ open: true }),
        children: isEditing ? (h.props.buttonLabel ?? "Edit draft") : [IconPlus(h), h.props.buttonLabel ?? "New round"],
      }),
      FormDialogView(h, {
        key: isEditing ? `edit-round-dialog-${round.id}` : "new-round-dialog",
        open: model.open,
        onOpenChange: (open) => NewRoundMessage.SetOpen({ open }),
        title: isEditing ? "Edit draft round" : "New round",
        description: isEditing
          ? "You can change any setting until the round opens."
          : "Configure how photos or series are judged. You can edit draft settings anytime before opening.",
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
                placeholder: isSeries ? "Series jury" : "Topic jury",
                value: model.name,
                onInput: (value) => NewRoundMessage.UpdatedName({ value }),
              }),
            }),
            ...NewRoundRulesFieldsets(h, {
              targetId: h.id("target"),
              splitId: h.id("split"),
              votersId: h.id("voters"),
              methodId: h.id("method"),
              target: model.target,
              splitBy: model.splitBy,
              voters: model.voters,
              method: model.method,
              maxVotes: model.maxVotes,
              favorite: model.favorite,
              showMethod: model.showMethod,
              topicCount: topics.length,
              classCount: classes.length,
              divisionCount: divisions.length,
              onTarget: (target) => NewRoundMessage.UpdatedTarget({ target }),
              onSplitBy: (splitBy) => NewRoundMessage.UpdatedSplitBy({ splitBy }),
              onVoters: (voters) => NewRoundMessage.UpdatedVoters({ voters }),
              onMethod: (method) => NewRoundMessage.UpdatedMethod({ method }),
              onMaxVotes: (value) => NewRoundMessage.UpdatedMaxVotes({ value }),
              onFavorite: (favorite) => NewRoundMessage.UpdatedFavorite({ favorite }),
              onToggleShowMethod: () => NewRoundMessage.ToggledShowMethod(),
            }),
            NewRoundPoolFieldset(h, {
              isSeries,
              splitBy: model.splitBy,
              topics,
              classes,
              divisions,
              topicId: model.topicId,
              classId: model.classId,
              divisionId: model.divisionId,
              openSelect: model.openSelect,
              onSelectOpen: (key, open) => NewRoundMessage.SetSelectOpen({ key, open }),
              onPickPool: (key, value) => NewRoundMessage.UpdatedPool({ key, value }),
            }),
            FormError(h, model.saveError && "Couldn't save the round. Try again."),
            UiButton(h, {
              type: "submit",
              variant: "solid",
              class: "self-end",
              disabled: saving || !model.name.trim() || (model.method === "pick" && !model.maxVotes),
              pending: saving,
              children: isEditing ? "Save changes" : "Create round",
            }),
          ),
      }),
    );
  },
});
