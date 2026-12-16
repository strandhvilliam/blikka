import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import { CreateRound, type RoundRules } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconPlus } from "@/components/icons.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { AppNavigation } from "@/routes/routes.ts";
import {
  ALL_POOL,
  MethodSchema,
  NewRoundPoolFieldset,
  NewRoundRulesFieldsets,
  SelectKeySchema,
  TargetSchema,
  VotersSchema,
} from "./NewRoundFormFields.ts";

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

const initialModel = (open: boolean) => ({
  open,
  name: "",
  target: "photo" as const,
  voters: "jury" as const,
  method: "pick" as const,
  maxVotes: 10,
  favorite: true,
  topicId: ALL_POOL,
  classId: ALL_POOL,
  divisionId: ALL_POOL,
  openSelect: null,
  createError: false,
});

const chosen = (value: string) => (value === ALL_POOL ? null : value);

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
            ...NewRoundRulesFieldsets(h, {
              targetId: h.id("target"),
              votersId: h.id("voters"),
              methodId: h.id("method"),
              target: model.target,
              voters: model.voters,
              method: model.method,
              maxVotes: model.maxVotes,
              favorite: model.favorite,
              onTarget: (target) => NewRoundMessage.UpdatedTarget({ target }),
              onVoters: (voters) => NewRoundMessage.UpdatedVoters({ voters }),
              onMethod: (method) => NewRoundMessage.UpdatedMethod({ method }),
              onMaxVotes: (value) => NewRoundMessage.UpdatedMaxVotes({ value }),
              onFavorite: (favorite) => NewRoundMessage.UpdatedFavorite({ favorite }),
            }),
            NewRoundPoolFieldset(h, {
              isSeries,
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
