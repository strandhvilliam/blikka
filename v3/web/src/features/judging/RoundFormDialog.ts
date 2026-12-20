import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import type { Division } from "@/api/divisions.ts";
import { InviteJuror, type Juror, jurorLink } from "@/api/jurors.ts";
import {
  CreateRound,
  type Round,
  type RoundCreate,
  type RoundScope,
  type RoundTarget,
  type RoundUpdate,
  UpdateRound,
} from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconPlus, IconUserPlus } from "@/components/icons.ts";
import { UiButton, UiCheckbox, UiInput } from "@/components/ui/kit.ts";
import { copyWithToast, toastSuccess } from "@/components/ui/toast.ts";
import { WallClockInput } from "@/components/WallClockInput.ts";
import { instantOf, wallClockOf } from "@/lib/timeZone.ts";
import { shortlistConfigFromStyle, suggestRoundName, type VotingStyle, votingStyleFromRound } from "./judging.logic.ts";

export type CustomSeedEntry = {
  readonly id: string;
  readonly submissionId: string | null;
  readonly participantId: string;
  readonly label: string;
};

export type RoundDialogMode =
  | { readonly kind: "closed" }
  | { readonly kind: "create"; readonly defaultVoters: "jury" | "participants" }
  | { readonly kind: "edit"; readonly round: Round }
  | {
      readonly kind: "followup";
      readonly sourceRound: Round;
      readonly entries: ReadonlyArray<CustomSeedEntry>;
      readonly isTiebreaker: boolean;
    };

const RoundFormModel = Schema.Struct({
  voters: Schema.Literals(["jury", "participants"]),
  scope: Schema.Literals(["all", "topic", "class", "custom"]),
  topicId: Schema.NullOr(Schema.String),
  classId: Schema.NullOr(Schema.String),
  divisionId: Schema.NullOr(Schema.String),
  name: Schema.String,
  nameEdited: Schema.Boolean,
  style: Schema.Literals(["pick_one", "rank_top", "pick_favorite", "pick_many"]),
  pickCount: Schema.String,
  jurorIds: Schema.Array(Schema.String),
  showDeadline: Schema.Boolean,
  closesAtWall: Schema.String,
  inlineJudgeOpen: Schema.Boolean,
  inlineJudgeName: Schema.String,
  inlineJudgeEmail: Schema.String,
  inlineJudgeError: Schema.NullOr(Schema.String),
  error: Schema.NullOr(Schema.String),
  openAfterSave: Schema.Boolean,
});

const RoundFormMessage = UiSchema.TaggedEnum({
  SetVoters: { voters: Schema.Literals(["jury", "participants"]) },
  PickScope: {
    scope: Schema.Literals(["all", "topic", "class"]),
    topicId: Schema.NullOr(Schema.String),
    classId: Schema.NullOr(Schema.String),
  },
  SetDivision: { divisionId: Schema.NullOr(Schema.String) },
  SetName: { value: Schema.String },
  SetStyle: { style: Schema.Literals(["pick_one", "rank_top", "pick_favorite", "pick_many"]) },
  SetPickCount: { value: Schema.String },
  ToggleJuror: { jurorId: Schema.String },
  ToggleDeadline: { show: Schema.Boolean },
  SetClosesAt: { value: Schema.String },
  ToggleInlineJudge: { open: Schema.Boolean },
  SetInlineJudgeName: { value: Schema.String },
  SetInlineJudgeEmail: { value: Schema.String },
  SubmitInlineJudge: {},
  InlineJudgeSucceeded: { juror: trustedJson<Juror>(), token: Schema.String },
  InlineJudgeFailed: { message: Schema.String },
  SubmitForm: { openNow: Schema.Boolean },
  SubmitSucceeded: { round: trustedJson<Round>() },
  SubmitFailed: { message: Schema.String },
  ResetFromProps: {},
  OpenChanged: { open: Schema.Boolean },
  RequestClose: {},
});

const RoundFormEvents = UiSchema.TaggedEnum({
  Closed: {},
  Saved: { round: trustedJson<Round>() },
});

const buildInitialModel = (props: {
  readonly mode: RoundDialogMode;
  readonly topics: ReadonlyArray<Topic>;
  readonly classes: ReadonlyArray<Class>;
  readonly timeZone: string;
}): typeof RoundFormModel.Type => {
  const { mode, topics, classes, timeZone } = props;

  if (mode.kind === "edit") {
    const { round } = mode;

    return {
      voters: round.voters,
      scope: round.scope,
      topicId: round.topic_id,
      classId: round.class_id,
      divisionId: round.division_id,
      name: round.name,
      nameEdited: true,
      style: votingStyleFromRound(round),
      pickCount: String(Math.max(2, round.shortlist_size)),
      jurorIds: round.jurors.map((item) => item.juror_id),
      showDeadline: round.closes_at !== null,
      closesAtWall: wallClockOf(round.closes_at, timeZone),
      inlineJudgeOpen: false,
      inlineJudgeName: "",
      inlineJudgeEmail: "",
      inlineJudgeError: null,
      error: null,
      openAfterSave: false,
    };
  }

  if (mode.kind === "followup") {
    const voters = mode.sourceRound.voters;

    return {
      voters,
      scope: "custom",
      topicId: null,
      classId: null,
      divisionId: null,
      name: mode.isTiebreaker ? `${mode.sourceRound.name} · Tiebreaker` : `${mode.sourceRound.name} · Follow-up`,
      nameEdited: false,
      style: "pick_one",
      pickCount: "3",
      jurorIds: voters === "jury" ? mode.sourceRound.jurors.map((item) => item.juror_id) : [],
      showDeadline: false,
      closesAtWall: "",
      inlineJudgeOpen: false,
      inlineJudgeName: "",
      inlineJudgeEmail: "",
      inlineJudgeError: null,
      error: null,
      openAfterSave: true,
    };
  }

  const defaultVoters = mode.kind === "create" ? mode.defaultVoters : "jury";
  const defaultTopic = defaultVoters === "jury" ? (topics[0] ?? null) : null;
  const scope: RoundScope = defaultTopic ? "topic" : "all";

  return {
    voters: defaultVoters,
    scope,
    topicId: defaultTopic?.id ?? null,
    classId: null,
    divisionId: null,
    name: suggestRoundName({
      voters: defaultVoters,
      scope,
      topicId: defaultTopic?.id ?? null,
      classId: null,
      topics,
      classes,
    }),
    nameEdited: false,
    style: defaultVoters === "participants" ? "pick_one" : "rank_top",
    pickCount: "3",
    jurorIds: [],
    showDeadline: false,
    closesAtWall: "",
    inlineJudgeOpen: false,
    inlineJudgeName: "",
    inlineJudgeEmail: "",
    inlineJudgeError: null,
    error: null,
    openAfterSave: defaultVoters === "participants",
  };
};

const roundErrorMessages = {
  RoundHasNoEntries: "There are no submissions in this round yet. Save it as a draft and open it once photos are in.",
  RoundWindowInvalid: "Deadline must be in the future.",
  RoundStarted: "This round has already opened, so only its name and deadline can change.",
  RoundConfigInvalid: "Check the round settings and try again.",
};

export const RoundFormDialog = Html.component({
  name: "RoundFormDialog",
  props: Schema.Struct({
    competitionId: Schema.String,
    timeZone: Schema.String,
    mode: trustedJson<RoundDialogMode>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    classes: trustedJson<ReadonlyArray<Class>>(),
    divisions: trustedJson<ReadonlyArray<Division>>(),
    jurors: trustedJson<ReadonlyArray<Juror>>(),
  }),
  model: RoundFormModel,
  message: RoundFormMessage,
  events: RoundFormEvents,
}).make({
  init: ({ props }) => buildInitialModel(props),
  onPropsChange: (props, previous) => (props.mode !== previous.mode ? RoundFormMessage.ResetFromProps() : undefined),
  update: {
    ResetFromProps: ($) => buildInitialModel($.props),
    OpenChanged: ($, { open }) => (open ? $.model : $.emit(RoundFormEvents.Closed())),
    SetVoters: ($, { voters }) => {
      const nextScope: RoundScope =
        $.props.mode.kind === "followup"
          ? "custom"
          : voters === "participants"
            ? "all"
            : $.model.scope === "all" && $.props.topics[0]
              ? "topic"
              : $.model.scope;

      const nextTopicId = nextScope === "topic" ? ($.model.topicId ?? $.props.topics[0]?.id ?? null) : null;
      const nextClassId = nextScope === "class" ? $.model.classId : null;

      const nextStyle: VotingStyle =
        $.props.mode.kind === "followup" ? $.model.style : voters === "participants" ? "pick_one" : "rank_top";

      const nextName = $.model.nameEdited
        ? $.model.name
        : suggestRoundName({
            voters,
            scope: nextScope,
            topicId: nextTopicId,
            classId: nextClassId,
            topics: $.props.topics,
            classes: $.props.classes,
            isTiebreaker: $.props.mode.kind === "followup" ? $.props.mode.isTiebreaker : false,
          });

      return $.evolve({
        voters,
        scope: nextScope,
        topicId: nextTopicId,
        classId: nextClassId,
        style: nextStyle,
        name: nextName,
        error: null,
      });
    },
    PickScope: ($, { scope, topicId, classId }) => {
      const nextName = $.model.nameEdited
        ? $.model.name
        : suggestRoundName({
            voters: $.model.voters,
            scope,
            topicId,
            classId,
            topics: $.props.topics,
            classes: $.props.classes,
          });

      return $.evolve({
        scope,
        topicId,
        classId,
        name: nextName,
        error: null,
      });
    },
    SetDivision: ($, { divisionId }) => $.evolve({ divisionId, error: null }),
    SetName: ($, { value }) => $.evolve({ name: value, nameEdited: true, error: null }),
    SetStyle: ($, { style }) => $.evolve({ style, error: null }),
    SetPickCount: ($, { value }) => $.evolve({ pickCount: value, error: null }),
    ToggleJuror: ($, { jurorId }) => {
      const exists = $.model.jurorIds.includes(jurorId);
      const next = exists ? $.model.jurorIds.filter((id) => id !== jurorId) : [...$.model.jurorIds, jurorId];

      return $.evolve({ jurorIds: next });
    },
    ToggleDeadline: ($, { show }) =>
      $.evolve({ showDeadline: show, closesAtWall: show ? $.model.closesAtWall : "", error: null }),
    SetClosesAt: ($, { value }) => $.evolve({ closesAtWall: value, error: null }),
    ToggleInlineJudge: ($, { open }) =>
      $.evolve({
        inlineJudgeOpen: open,
        inlineJudgeName: open ? $.model.inlineJudgeName : "",
        inlineJudgeEmail: open ? $.model.inlineJudgeEmail : "",
        inlineJudgeError: null,
      }),
    SetInlineJudgeName: ($, { value }) => $.evolve({ inlineJudgeName: value, inlineJudgeError: null }),
    SetInlineJudgeEmail: ($, { value }) => $.evolve({ inlineJudgeEmail: value, inlineJudgeError: null }),
    SubmitInlineJudge: ($) => {
      const trimmedName = $.model.inlineJudgeName.trim();

      if (!trimmedName) {
        return $.model;
      }

      const trimmedEmail = $.model.inlineJudgeEmail.trim();

      return $.evolve({ inlineJudgeError: null }).run(
        InviteJuror.make({
          competitionId: $.props.competitionId,
          body: {
            name: trimmedName,
            email: trimmedEmail ? trimmedEmail : null,
          },
        }).pipe(
          Command.match({
            onSuccess: ({ juror, token }) => RoundFormMessage.InlineJudgeSucceeded({ juror, token }),
            onFailure: (cause) =>
              RoundFormMessage.InlineJudgeFailed({
                message: errorText(
                  cause,
                  { JurorAlreadyInvited: "A judge with that email is already invited." },
                  "Could not invite judge.",
                ),
              }),
          }),
        ),
      );
    },
    InlineJudgeSucceeded: ($, { juror, token }) => {
      const nextJurorIds = $.model.jurorIds.includes(juror.id) ? $.model.jurorIds : [...$.model.jurorIds, juror.id];

      return $.evolve({
        jurorIds: nextJurorIds,
        inlineJudgeOpen: false,
        inlineJudgeName: "",
        inlineJudgeEmail: "",
        inlineJudgeError: null,
      }).run(copyWithToast(jurorLink(token), `Added ${juror.name} — judging link copied`));
    },
    InlineJudgeFailed: ($, { message }) => $.evolve({ inlineJudgeError: message }),
    SubmitForm: ($, { openNow }) => {
      const trimmedName = $.model.name.trim();

      if (!trimmedName) {
        return $.model;
      }

      const closesAt = $.model.showDeadline ? instantOf($.model.closesAtWall, $.props.timeZone) : null;
      const { shortlist_size, ranking } = shortlistConfigFromStyle($.model.style, Number($.model.pickCount));
      const { mode } = $.props;

      if (mode.kind === "edit") {
        const isDraft = mode.round.status === "draft";

        const body: RoundUpdate = isDraft
          ? {
              name: trimmedName,
              voters: $.model.voters,
              shortlist_size,
              ranking,
              closes_at: closesAt,
            }
          : {
              name: trimmedName,
              closes_at: closesAt,
            };

        if (isDraft && mode.round.scope !== "custom" && $.model.scope !== "custom") {
          body.scope = $.model.scope;
          body.topic_id = $.model.scope === "topic" ? $.model.topicId : null;
          body.class_id = $.model.scope === "class" ? $.model.classId : null;
          body.division_id = $.model.divisionId;
        }

        return $.evolve({ error: null, openAfterSave: false }).run(
          UpdateRound.make({
            competitionId: $.props.competitionId,
            roundId: mode.round.id,
            body,
          }).pipe(
            Command.match({
              onSuccess: (round) => RoundFormMessage.SubmitSucceeded({ round }),
              onFailure: (cause) =>
                RoundFormMessage.SubmitFailed({
                  message: errorText(cause, roundErrorMessages, "Could not save round."),
                }),
            }),
          ),
        );
      }

      if (mode.kind === "followup") {
        const target: RoundTarget = mode.sourceRound.target;

        const body: Omit<RoundCreate, "competition_id"> = {
          name: trimmedName,
          voters: $.model.voters,
          scope: "custom",
          target,
          source_round_id: mode.sourceRound.id,
          shortlist_size,
          ranking,
          open: openNow,
          closes_at: closesAt,
        };

        if (target === "photo") {
          body.submission_ids = mode.entries.flatMap((item) => (item.submissionId ? [item.submissionId] : []));
        } else {
          body.participant_ids = mode.entries.map((item) => item.participantId);
        }

        if ($.model.voters === "jury" && $.model.jurorIds.length > 0) {
          body.juror_ids = [...$.model.jurorIds];
        }

        return $.evolve({ error: null, openAfterSave: openNow }).run(
          CreateRound.make({ competitionId: $.props.competitionId, body }).pipe(
            Command.match({
              onSuccess: (round) => RoundFormMessage.SubmitSucceeded({ round }),
              onFailure: (cause) =>
                RoundFormMessage.SubmitFailed({
                  message: errorText(cause, roundErrorMessages, "Could not create round."),
                }),
            }),
          ),
        );
      }

      const body: Omit<RoundCreate, "competition_id"> = {
        name: trimmedName,
        voters: $.model.voters,
        scope: $.model.scope,
        topic_id: $.model.scope === "topic" ? $.model.topicId : null,
        class_id: $.model.scope === "class" ? $.model.classId : null,
        division_id: $.model.divisionId,
        shortlist_size,
        ranking,
        open: openNow,
        closes_at: closesAt,
      };

      if ($.model.voters === "jury" && $.model.jurorIds.length > 0) {
        body.juror_ids = [...$.model.jurorIds];
      }

      return $.evolve({ error: null, openAfterSave: openNow }).run(
        CreateRound.make({ competitionId: $.props.competitionId, body }).pipe(
          Command.match({
            onSuccess: (round) => RoundFormMessage.SubmitSucceeded({ round }),
            onFailure: (cause) =>
              RoundFormMessage.SubmitFailed({
                message: errorText(cause, roundErrorMessages, "Could not create round."),
              }),
          }),
        ),
      );
    },
    SubmitSucceeded: ($, { round }) => {
      const toastLabel =
        $.props.mode.kind === "edit"
          ? `Updated "${round.name}"`
          : round.status === "open"
            ? `Opened "${round.name}"`
            : `Created "${round.name}"`;

      return $.evolve({ error: null }).emit(RoundFormEvents.Saved({ round })).run(toastSuccess(toastLabel));
    },
    SubmitFailed: ($, { message }) => $.evolve({ error: message }),
    RequestClose: ($) => $.emit(RoundFormEvents.Closed()),
  },
  view: (h, model) => {
    const { mode, topics, classes, divisions, jurors } = h.props;
    const isOpen = mode.kind !== "closed";
    const isEdit = mode.kind === "edit";
    const isFollowup = mode.kind === "followup";
    const structureLocked = isEdit && mode.round.status !== "draft";
    const saving = h.isRunning(CreateRound) || h.isRunning(UpdateRound);
    const invitingInline = h.isRunning(InviteJuror);

    const dialogTitle = isEdit
      ? "Edit round"
      : isFollowup
        ? mode.isTiebreaker
          ? "Start tiebreaker round"
          : "New follow-up round"
        : model.voters === "participants"
          ? "Start participant voting"
          : "New judging round";

    const dialogDescription = isFollowup
      ? `Limited to ${mode.entries.length} selected ${mode.sourceRound.target === "series" ? "series" : "photos"}.`
      : structureLocked
        ? "This round is already live. You can rename it or adjust its deadline."
        : "Pick what is being judged, how voters select entries, and who votes.";

    const styleOptions: ReadonlyArray<{ value: VotingStyle; label: string; hint: string }> = [
      { value: "pick_one", label: "Pick 1 winner", hint: "Single choice" },
      { value: "rank_top", label: "Rank top N", hint: "1st, 2nd, 3rd..." },
      { value: "pick_favorite", label: "Pick N + 1 favorite", hint: "Shortlist with #1" },
      { value: "pick_many", label: "Pick N", hint: "Unranked shortlist" },
    ];

    return FormDialogView(h, {
      key: "round-form-dialog",
      open: isOpen,
      title: dialogTitle,
      description: dialogDescription,
      class: "max-w-lg",
      onOpenChange: (open) => RoundFormMessage.OpenChanged({ open }),
      children: h.form
        .class("flex flex-col gap-5")
        .on("submit", () => RoundFormMessage.SubmitForm({ openNow: isFollowup || model.voters === "participants" }), {
          preventDefault: true,
        })
        .children(
          isFollowup
            ? h.div
                .class("flex flex-col gap-1.5 rounded-lg bg-muted/60 px-3.5 py-2.5")
                .children(
                  h.span.class("text-xs font-medium text-muted-foreground").children("Included entries"),
                  h.div
                    .class("flex flex-wrap gap-1.5")
                    .children(
                      ...mode.entries.map((entry) =>
                        h.span
                          .key(entry.id)
                          .class("rounded-full bg-card px-2.5 py-0.5 text-xs font-medium ring-1 ring-border")
                          .children(entry.label),
                      ),
                    ),
                )
            : null,
          !structureLocked
            ? h.div.class("flex flex-col gap-1.5").children(
                h.span.class("text-sm font-medium").children("Who votes"),
                h.div.class("grid grid-cols-2 gap-2").children(
                  ...(
                    [
                      { value: "jury" as const, label: "Jury", hint: "Assigned judges" },
                      { value: "participants" as const, label: "Participants", hint: "All participants" },
                    ] as const
                  ).map((option) => {
                    const active = model.voters === option.value;

                    return h.button
                      .key(option.value)
                      .attr("type", "button")
                      .class(
                        `flex flex-col items-start rounded-lg border px-3 py-2 text-start transition-colors ${
                          active
                            ? "border-foreground bg-foreground/5 text-foreground"
                            : "border-border bg-card text-muted-foreground hover:text-foreground"
                        }`,
                      )
                      .on("click", RoundFormMessage.SetVoters({ voters: option.value }))
                      .children(
                        h.span.class("text-sm font-medium").children(option.label),
                        h.span.class("text-xs text-muted-foreground").children(option.hint),
                      );
                  }),
                ),
              )
            : null,
          !structureLocked && !isFollowup && model.voters === "jury"
            ? h.div.class("flex flex-col gap-2").children(
                h.span.class("text-sm font-medium").children("What is being judged"),
                h.div.class("flex flex-wrap gap-1.5").children(
                  ...topics.map((topic) => {
                    const active = model.scope === "topic" && model.topicId === topic.id;

                    return h.button
                      .key(`topic-${topic.id}`)
                      .attr("type", "button")
                      .class(
                        `inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-card text-foreground hover:bg-muted/60"
                        }`,
                      )
                      .on("click", RoundFormMessage.PickScope({ scope: "topic", topicId: topic.id, classId: null }))
                      .children(`${topic.position}. ${topic.name}`);
                  }),
                  ...classes.map((entryClass) => {
                    const active = model.scope === "class" && model.classId === entryClass.id;

                    return h.button
                      .key(`class-${entryClass.id}`)
                      .attr("type", "button")
                      .class(
                        `inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-card text-foreground hover:bg-muted/60"
                        }`,
                      )
                      .on(
                        "click",
                        RoundFormMessage.PickScope({ scope: "class", topicId: null, classId: entryClass.id }),
                      )
                      .children(`${entryClass.name} series`);
                  }),
                  h.button
                    .key("scope-all")
                    .attr("type", "button")
                    .class(
                      `inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        model.scope === "all"
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-card text-foreground hover:bg-muted/60"
                      }`,
                    )
                    .on("click", RoundFormMessage.PickScope({ scope: "all", topicId: null, classId: null }))
                    .children("All photos"),
                ),
                divisions.length > 0
                  ? h.div.class("mt-1 flex flex-wrap items-center gap-1.5").children(
                      h.span.class("text-xs text-muted-foreground").children("Division:"),
                      h.button
                        .key("div-all")
                        .attr("type", "button")
                        .class(
                          `rounded-full border px-2.5 py-0.5 text-xs ${
                            model.divisionId === null
                              ? "border-foreground bg-foreground/10 font-medium text-foreground"
                              : "border-border text-muted-foreground hover:text-foreground"
                          }`,
                        )
                        .on("click", RoundFormMessage.SetDivision({ divisionId: null }))
                        .children("All"),
                      ...divisions.map((division) =>
                        h.button
                          .key(`div-${division.id}`)
                          .attr("type", "button")
                          .class(
                            `rounded-full border px-2.5 py-0.5 text-xs ${
                              model.divisionId === division.id
                                ? "border-foreground bg-foreground/10 font-medium text-foreground"
                                : "border-border text-muted-foreground hover:text-foreground"
                            }`,
                          )
                          .on("click", RoundFormMessage.SetDivision({ divisionId: division.id }))
                          .children(division.name),
                      ),
                    )
                  : null,
              )
            : null,
          !structureLocked
            ? h.div.class("flex flex-col gap-2").children(
                h.span.class("text-sm font-medium").children("How voters pick"),
                h.div.class("grid grid-cols-2 gap-2").children(
                  ...styleOptions.map((option) => {
                    const active = model.style === option.value;

                    return h.button
                      .key(option.value)
                      .attr("type", "button")
                      .class(
                        `flex flex-col items-start rounded-lg border px-3 py-2 text-start transition-colors ${
                          active
                            ? "border-foreground bg-foreground/5 text-foreground"
                            : "border-border bg-card text-muted-foreground hover:text-foreground"
                        }`,
                      )
                      .on("click", RoundFormMessage.SetStyle({ style: option.value }))
                      .children(
                        h.span.class("text-xs font-medium").children(option.label),
                        h.span.class("text-[11px] text-muted-foreground").children(option.hint),
                      );
                  }),
                ),
                model.style !== "pick_one"
                  ? h.div.class("flex items-center gap-2.5 pt-1").children(
                      h.label
                        .attr("for", "round-pick-count")
                        .class("text-xs text-muted-foreground")
                        .children("How many picks"),
                      UiInput(h, {
                        id: "round-pick-count",
                        type: "number",
                        min: 2,
                        max: 100,
                        class: "w-20 text-center tabular-nums",
                        value: model.pickCount,
                        onInput: (value) => RoundFormMessage.SetPickCount({ value }),
                      }),
                    )
                  : null,
              )
            : null,
          !isEdit && model.voters === "jury"
            ? h.div.class("flex flex-col gap-2").children(
                h.div.class("flex items-center justify-between gap-2").children(
                  h.span.class("text-sm font-medium").children("Assign judges"),
                  h.button
                    .attr("type", "button")
                    .class(
                      "inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground",
                    )
                    .on("click", RoundFormMessage.ToggleInlineJudge({ open: !model.inlineJudgeOpen }))
                    .children(IconUserPlus(h, { size: 14 }), model.inlineJudgeOpen ? "Cancel" : "Invite new judge"),
                ),
                jurors.length > 0
                  ? h.div.class("flex flex-col gap-1.5 rounded-lg border border-border p-2.5").children(
                      ...jurors.map((juror) => {
                        const checked = model.jurorIds.includes(juror.id);

                        return h.label
                          .key(juror.id)
                          .class(
                            "flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50",
                          )
                          .children(
                            h.span.class("flex items-center gap-2.5 text-sm").children(
                              UiCheckbox(h, {
                                key: `round-juror-${juror.id}`,
                                checked,
                                onToggle: RoundFormMessage.ToggleJuror({ jurorId: juror.id }),
                              }),
                              h.span.class("font-medium").children(juror.name),
                            ),
                            h.span.class("truncate text-xs text-muted-foreground").children(juror.email ?? "Link only"),
                          );
                      }),
                    )
                  : h.p
                      .class("text-xs text-muted-foreground")
                      .children("No judges invited yet. Invite one below or assign judges later."),
                model.inlineJudgeOpen
                  ? h.div
                      .class("flex flex-col gap-2 rounded-lg border border-dashed border-border bg-muted/40 p-3")
                      .children(
                        h.div.class("grid grid-cols-1 gap-2 sm:grid-cols-2").children(
                          UiInput(h, {
                            placeholder: "Judge name",
                            value: model.inlineJudgeName,
                            onInput: (value) => RoundFormMessage.SetInlineJudgeName({ value }),
                          }),
                          UiInput(h, {
                            type: "email",
                            placeholder: "Email (optional)",
                            value: model.inlineJudgeEmail,
                            onInput: (value) => RoundFormMessage.SetInlineJudgeEmail({ value }),
                          }),
                        ),
                        FormError(h, model.inlineJudgeError),
                        h.div.class("flex justify-end").children(
                          UiButton(h, {
                            variant: "raised",
                            class: "h-8 px-3 text-xs",
                            pending: invitingInline,
                            disabled: !model.inlineJudgeName.trim(),
                            onClick: RoundFormMessage.SubmitInlineJudge(),
                            children: [IconPlus(h, { size: 14 }), "Add & copy link"],
                          }),
                        ),
                      )
                  : null,
              )
            : null,
          h.div.class("flex flex-col gap-1.5").children(
            h.label.attr("for", "round-name").class("text-sm font-medium").children("Round name"),
            UiInput(h, {
              id: "round-name",
              required: true,
              value: model.name,
              placeholder: "e.g. 1. Shadows",
              onInput: (value) => RoundFormMessage.SetName({ value }),
            }),
          ),
          h.div.class("flex flex-col gap-2").children(
            model.showDeadline
              ? h.div.class("flex flex-col gap-1.5").children(
                  WallClockInput(h, {
                    idPrefix: "round-deadline",
                    label: "Deadline (optional)",
                    value: model.closesAtWall,
                    onChange: (value) => RoundFormMessage.SetClosesAt({ value }),
                  }),
                  h.button
                    .attr("type", "button")
                    .class("self-start text-xs text-muted-foreground hover:text-foreground")
                    .on("click", RoundFormMessage.ToggleDeadline({ show: false }))
                    .children("Remove deadline"),
                )
              : h.button
                  .attr("type", "button")
                  .class("self-start text-xs font-medium text-muted-foreground hover:text-foreground")
                  .on("click", RoundFormMessage.ToggleDeadline({ show: true }))
                  .children("+ Add optional deadline"),
          ),
          FormError(h, model.error),
          h.div.class("flex flex-wrap items-center justify-end gap-2 pt-1").children(
            UiButton(h, {
              variant: "ghost",
              disabled: saving,
              onClick: RoundFormMessage.RequestClose(),
              children: "Cancel",
            }),
            isEdit
              ? UiButton(h, {
                  type: "submit",
                  variant: "solid",
                  pending: saving,
                  disabled: !model.name.trim(),
                  children: "Save changes",
                })
              : [
                  UiButton(h, {
                    variant: "outline",
                    pending: saving && !model.openAfterSave,
                    disabled: saving || !model.name.trim(),
                    onClick: RoundFormMessage.SubmitForm({ openNow: false }),
                    children: "Save draft",
                  }),
                  UiButton(h, {
                    variant: "solid",
                    pending: saving && model.openAfterSave,
                    disabled: saving || !model.name.trim(),
                    onClick: RoundFormMessage.SubmitForm({ openNow: true }),
                    children: [
                      IconCheck(h, { size: 15 }),
                      model.voters === "participants" ? "Start voting now" : "Create & open",
                    ],
                  }),
                ],
          ),
        ),
    });
  },
});
