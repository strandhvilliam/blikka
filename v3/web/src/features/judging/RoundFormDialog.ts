import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Dialog, Popover } from "effect/ui/kit";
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
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconChevronDown, IconMinus, IconPlus, IconUserPlus, IconUsers, IconX } from "@/components/icons.ts";
import { UiButton, UiInput, UiSwitch } from "@/components/ui/kit.ts";
import { copyWithToast, toastSuccess } from "@/components/ui/toast.ts";
import { WallClockInput } from "@/components/WallClockInput.ts";
import { plural, position } from "@/lib/format.ts";
import { instantOf, wallClockOf } from "@/lib/timeZone.ts";
import {
  jurorInitials,
  shortlistConfigFromStyle,
  suggestRoundName,
  type VotingStyle,
  votingStyleFromRound,
} from "./judging.logic.ts";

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

type OpenPopover = "target" | "style" | "judges" | "division" | null;

const RoundFormModel = Schema.Struct({
  voters: Schema.Literals(["jury", "participants"]),
  scope: Schema.Literals(["all", "topic", "class", "custom"]),
  topicId: Schema.NullOr(Schema.String),
  classId: Schema.NullOr(Schema.String),
  divisionId: Schema.NullOr(Schema.String),
  name: Schema.String,
  nameEdited: Schema.Boolean,
  style: Schema.Literals(["pick_one", "rank_top", "pick_favorite", "pick_many"]),
  pickCount: Schema.Number,
  jurorIds: Schema.Array(Schema.String),
  showDeadline: Schema.Boolean,
  closesAtWall: Schema.String,
  openImmediately: Schema.Boolean,
  openPopover: Schema.NullOr(Schema.Literals(["target", "style", "judges", "division"])),
  inlineJudgeOpen: Schema.Boolean,
  inlineJudgeName: Schema.String,
  inlineJudgeEmail: Schema.String,
  inlineJudgeError: Schema.NullOr(Schema.String),
  error: Schema.NullOr(Schema.String),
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
  StepPickCount: { delta: Schema.Number },
  ToggleJuror: { jurorId: Schema.String },
  ToggleDeadline: { show: Schema.Boolean },
  SetClosesAt: { value: Schema.String },
  SetOpenImmediately: { open: Schema.Boolean },
  SetPopover: { popover: Schema.NullOr(Schema.Literals(["target", "style", "judges", "division"])) },
  ToggleInlineJudge: { open: Schema.Boolean },
  SetInlineJudgeName: { value: Schema.String },
  SetInlineJudgeEmail: { value: Schema.String },
  SubmitInlineJudge: {},
  InlineJudgeSucceeded: { juror: trustedJson<Juror>(), token: Schema.String },
  InlineJudgeFailed: { message: Schema.String },
  SubmitForm: {},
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

const styleOptions: ReadonlyArray<{ readonly value: VotingStyle; readonly label: string; readonly hint: string }> = [
  { value: "pick_one", label: "Pick 1 winner", hint: "Each voter chooses a single favorite." },
  { value: "rank_top", label: "Rank top N", hint: "Voters order their top picks from 1st to Nth." },
  { value: "pick_favorite", label: "Pick N + 1 favorite", hint: "Unranked shortlist with one standout #1." },
  { value: "pick_many", label: "Pick N", hint: "Unranked shortlist of equal picks." },
];

const formatStyleSummary = (style: VotingStyle, pickCount: number): string => {
  if (style === "pick_one") {
    return "Pick 1 winner";
  }

  if (style === "rank_top") {
    return `Rank top ${pickCount}`;
  }

  if (style === "pick_favorite") {
    return `Pick ${pickCount} + favorite`;
  }

  return `Pick ${pickCount}`;
};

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
      pickCount: Math.max(2, round.shortlist_size),
      jurorIds: round.jurors.map((item) => item.juror_id),
      showDeadline: round.closes_at !== null,
      closesAtWall: wallClockOf(round.closes_at, timeZone),
      openImmediately: false,
      openPopover: null,
      inlineJudgeOpen: false,
      inlineJudgeName: "",
      inlineJudgeEmail: "",
      inlineJudgeError: null,
      error: null,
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
      pickCount: 3,
      jurorIds: voters === "jury" ? mode.sourceRound.jurors.map((item) => item.juror_id) : [],
      showDeadline: false,
      closesAtWall: "",
      openImmediately: true,
      openPopover: null,
      inlineJudgeOpen: false,
      inlineJudgeName: "",
      inlineJudgeEmail: "",
      inlineJudgeError: null,
      error: null,
    };
  }

  const defaultVoters = mode.kind === "create" ? mode.defaultVoters : "jury";
  const singleTopic = topics.length <= 1 && classes.length === 0;
  const defaultTopic = !singleTopic && defaultVoters === "jury" ? (topics[0] ?? null) : null;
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
    pickCount: 3,
    jurorIds: [],
    showDeadline: false,
    closesAtWall: "",
    openImmediately: defaultVoters === "participants",
    openPopover: null,
    inlineJudgeOpen: false,
    inlineJudgeName: "",
    inlineJudgeEmail: "",
    inlineJudgeError: null,
    error: null,
  };
};

const roundErrorMessages = {
  RoundHasNoEntries: "There are no submissions in this round yet. Save it as a draft and open it once photos are in.",
  RoundWindowInvalid: "Deadline must be in the future.",
  RoundStarted: "This round has already opened, so only its name and deadline can change.",
  RoundConfigInvalid: "Check the round settings and try again.",
};

const segGroupClass = "inline-flex items-center gap-0.5 rounded-[9px] bg-muted p-[3px]";

const segButtonClass = (active: boolean) =>
  `h-7 cursor-pointer rounded-[6.5px] px-3 text-xs font-medium whitespace-nowrap transition-[background-color,color,box-shadow,transform] duration-150 ease-[var(--ease-snappy)] motion-safe:active:scale-[0.97] ${
    active
      ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
      : "bg-transparent text-muted-foreground hover:text-foreground"
  }`;

const selectTriggerClass =
  "inline-flex h-8.5 cursor-pointer items-center justify-between gap-2.5 rounded-[9px] border border-border bg-card px-3 text-[13px] font-medium text-foreground shadow-[0_1px_1px_rgb(0_0_0/0.025)] hover:border-foreground/25 hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border)";

const ledgerRowClass =
  "grid grid-cols-1 items-center gap-2 border-b border-border/70 px-5 py-3.5 last:border-b-0 sm:grid-cols-[148px_minmax(0,1fr)] sm:gap-3.5";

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
      const singleTopic = $.props.topics.length <= 1 && $.props.classes.length === 0;

      const nextScope: RoundScope =
        $.props.mode.kind === "followup"
          ? "custom"
          : singleTopic || voters === "participants"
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
        openImmediately: $.props.mode.kind === "create" ? voters === "participants" : $.model.openImmediately,
        openPopover: null,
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
        openPopover: null,
        error: null,
      });
    },
    SetDivision: ($, { divisionId }) => $.evolve({ divisionId, openPopover: null, error: null }),
    SetName: ($, { value }) => $.evolve({ name: value, nameEdited: value.trim().length > 0, error: null }),
    SetStyle: ($, { style }) => $.evolve({ style, openPopover: null, error: null }),
    StepPickCount: ($, { delta }) =>
      $.evolve({ pickCount: Math.max(2, Math.min(50, $.model.pickCount + delta)), error: null }),
    ToggleJuror: ($, { jurorId }) => {
      const exists = $.model.jurorIds.includes(jurorId);
      const next = exists ? $.model.jurorIds.filter((id) => id !== jurorId) : [...$.model.jurorIds, jurorId];

      return $.evolve({ jurorIds: next });
    },
    ToggleDeadline: ($, { show }) =>
      $.evolve({ showDeadline: show, closesAtWall: show ? $.model.closesAtWall : "", error: null }),
    SetClosesAt: ($, { value }) => $.evolve({ closesAtWall: value, error: null }),
    SetOpenImmediately: ($, { open }) => $.evolve({ openImmediately: open }),
    SetPopover: ($, { popover }) =>
      $.evolve({
        openPopover: popover,
        inlineJudgeOpen: popover === "judges" ? $.model.inlineJudgeOpen : false,
        inlineJudgeError: null,
      }),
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
      }).run(copyWithToast(jurorLink(token), `Added ${juror.name} · judging link copied`));
    },
    InlineJudgeFailed: ($, { message }) => $.evolve({ inlineJudgeError: message }),
    SubmitForm: ($) => {
      const trimmedName = $.model.name.trim();

      if (!trimmedName) {
        return $.evolve({ error: "Enter a name for the round." });
      }

      const closesAt = $.model.showDeadline ? instantOf($.model.closesAtWall, $.props.timeZone) : null;
      const { shortlist_size, ranking } = shortlistConfigFromStyle($.model.style, $.model.pickCount);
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

        return $.evolve({ error: null, openPopover: null }).run(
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
          open: $.model.openImmediately,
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

        return $.evolve({ error: null, openPopover: null }).run(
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
        open: $.model.openImmediately,
        closes_at: closesAt,
      };

      if ($.model.voters === "jury" && $.model.jurorIds.length > 0) {
        body.juror_ids = [...$.model.jurorIds];
      }

      return $.evolve({ error: null, openPopover: null }).run(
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

    const eyebrow = isEdit
      ? "Edit round"
      : isFollowup
        ? mode.isTiebreaker
          ? "Tiebreaker round"
          : "Follow-up round"
        : "New round";

    const selectedTopic = topics.find((item) => item.id === model.topicId) ?? topics[0] ?? null;
    const selectedClass = classes.find((item) => item.id === model.classId) ?? classes[0] ?? null;
    const selectedDivision = divisions.find((item) => item.id === model.divisionId) ?? null;
    const selectedStyle = styleOptions.find((item) => item.value === model.style) ?? styleOptions[1]!;
    const selectedJurors = jurors.filter((item) => model.jurorIds.includes(item.id));
    const selectedJurorSet = new Set(model.jurorIds);

    const singleTopic = topics.length <= 1 && classes.length === 0;
    const showScopeRow = !structureLocked && !isFollowup && !singleTopic;

    const scopePillText = isFollowup
      ? `${mode.entries.length} ${mode.sourceRound.target === "series" ? "series" : "photos"}`
      : model.scope === "topic" && selectedTopic
        ? `${plural(selectedTopic.submissions, "photo")}`
        : model.scope === "class" && selectedClass
          ? `${selectedClass.name} series`
          : singleTopic && topics[0]
            ? plural(topics[0].submissions, "photo")
            : "All photos";

    const votersPillText =
      model.voters === "participants"
        ? "All participants"
        : selectedJurors.length === 0
          ? "No judges yet"
          : plural(selectedJurors.length, "judge");

    const togglePopover = (popover: Exclude<OpenPopover, null>) => (open: boolean) =>
      RoundFormMessage.SetPopover({ popover: open ? popover : null });

    const renderTargetPicker = () => {
      if (model.scope === "all") {
        return h.span.class("font-mono text-xs text-muted-foreground").children("All submitted photos");
      }

      const label =
        model.scope === "topic" && selectedTopic
          ? `${selectedTopic.position}. ${selectedTopic.name}`
          : model.scope === "class" && selectedClass
            ? `${selectedClass.name} series`
            : "Choose…";

      const meta = model.scope === "topic" && selectedTopic ? `${selectedTopic.submissions}` : null;

      return Popover(h, {
        key: "round-dialog-target-pop",
        props: { open: model.openPopover === "target", align: "start", sideOffset: 6 },
        onEmit: {
          RequestedOpen: () => RoundFormMessage.SetPopover({ popover: "target" }),
          RequestedClose: () => RoundFormMessage.SetPopover({ popover: null }),
          Settled: () => undefined,
        },
        view: (popover) =>
          h.div.style({ display: "contents" }).children(
            popover
              .trigger({
                element: h.button.attr("type", "button").attr("data-slot", "popover-trigger").class(selectTriggerClass),
              })
              .children(
                h.span.class("truncate").children(label),
                h.span
                  .class("inline-flex shrink-0 items-center gap-1.5")
                  .children(
                    meta ? h.span.class("font-mono text-[11px] text-muted-foreground").children(meta) : null,
                    IconChevronDown(h, { size: 13, class: "text-muted-foreground" }),
                  ),
              ),
            popover.portal(h.div)?.children(
              popover.positioner(h.div.attr("data-slot", "popover-positioner")).children(
                popover
                  .popup(h.div.attr("data-slot", "popover-content").attr("data-layout", "menu").class("w-64"))
                  .children(
                    h.div
                      .attr("data-slot", "popover-header")
                      .children(model.scope === "topic" ? "Topics" : "Class series"),
                    h.div
                      .attr("data-slot", "popover-list")
                      .class("max-h-60")
                      .children(
                        ...(model.scope === "topic"
                          ? topics.map((topic) => {
                              const selected = model.topicId === topic.id;

                              return h.button
                                .key(topic.id)
                                .attr("type", "button")
                                .attr("data-slot", "popover-item")
                                .attr("data-selected", selected ? "" : undefined)
                                .on(
                                  "click",
                                  RoundFormMessage.PickScope({ scope: "topic", topicId: topic.id, classId: null }),
                                )
                                .children(
                                  h.span
                                    .class("flex min-w-0 items-center gap-2")
                                    .children(
                                      h.span
                                        .class("font-mono text-[11px] text-muted-foreground tabular-nums")
                                        .children(position(topic.position)),
                                      h.span.class("truncate").children(topic.name),
                                    ),
                                  h.span
                                    .class("inline-flex shrink-0 items-center gap-1.5")
                                    .children(
                                      h.span
                                        .class("font-mono text-[11px] text-muted-foreground tabular-nums")
                                        .children(String(topic.submissions)),
                                      selected ? IconCheck(h, { size: 13, class: "text-foreground" }) : null,
                                    ),
                                );
                            })
                          : classes.map((entryClass) => {
                              const selected = model.classId === entryClass.id;

                              return h.button
                                .key(entryClass.id)
                                .attr("type", "button")
                                .attr("data-slot", "popover-item")
                                .attr("data-selected", selected ? "" : undefined)
                                .on(
                                  "click",
                                  RoundFormMessage.PickScope({
                                    scope: "class",
                                    topicId: null,
                                    classId: entryClass.id,
                                  }),
                                )
                                .children(
                                  h.span.class("truncate").children(`${entryClass.name} series`),
                                  selected ? IconCheck(h, { size: 13, class: "shrink-0 text-foreground" }) : null,
                                );
                            })),
                      ),
                  ),
              ),
            ),
          ),
      });
    };

    const renderStylePicker = () =>
      Popover(h, {
        key: "round-dialog-style-pop",
        props: { open: model.openPopover === "style", align: "start", sideOffset: 6 },
        onEmit: {
          RequestedOpen: () => RoundFormMessage.SetPopover({ popover: "style" }),
          RequestedClose: () => RoundFormMessage.SetPopover({ popover: null }),
          Settled: () => undefined,
        },
        view: (popover) =>
          h.div.style({ display: "contents" }).children(
            popover
              .trigger({
                element: h.button
                  .attr("type", "button")
                  .attr("data-slot", "popover-trigger")
                  .class(`${selectTriggerClass} min-w-48`),
              })
              .children(
                h.span.children(selectedStyle.label),
                IconChevronDown(h, { size: 13, class: "text-muted-foreground" }),
              ),
            popover.portal(h.div)?.children(
              popover.positioner(h.div.attr("data-slot", "popover-positioner")).children(
                popover
                  .popup(h.div.attr("data-slot", "popover-content").attr("data-layout", "menu").class("w-72"))
                  .children(
                    h.div.attr("data-slot", "popover-header").children("Voting style"),
                    h.div.attr("data-slot", "popover-list").children(
                      ...styleOptions.map((option) => {
                        const selected = model.style === option.value;

                        return h.button
                          .key(option.value)
                          .attr("type", "button")
                          .attr("data-slot", "popover-item")
                          .attr("data-selected", selected ? "" : undefined)
                          .class("py-2")
                          .on("click", RoundFormMessage.SetStyle({ style: option.value }))
                          .children(
                            h.span
                              .class("flex flex-col gap-0.5")
                              .children(
                                h.span.class("text-[13px] font-medium text-foreground").children(option.label),
                                h.span
                                  .class("text-xs leading-snug font-normal text-muted-foreground")
                                  .children(option.hint),
                              ),
                            selected ? IconCheck(h, { size: 14, class: "shrink-0 text-foreground" }) : null,
                          );
                      }),
                    ),
                  ),
              ),
            ),
          ),
      });

    const renderStepper = () =>
      h.span
        .class("inline-flex h-8.5 items-center overflow-hidden rounded-[9px] border border-border bg-card")
        .children(
          h.button
            .attr("type", "button")
            .attr("aria-label", "Decrease picks")
            .disabled(model.pickCount <= 2)
            .class(
              "inline-flex h-full w-7.5 cursor-pointer items-center justify-center text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-snappy)] hover:bg-muted hover:text-foreground disabled:cursor-default disabled:opacity-35 motion-safe:active:scale-[0.94]",
            )
            .on("click", RoundFormMessage.StepPickCount({ delta: -1 }))
            .children(IconMinus(h, { size: 12 })),
          h.span
            .class("min-w-8 border-x border-border px-1 text-center font-mono text-xs font-medium tabular-nums")
            .children(String(model.pickCount)),
          h.button
            .attr("type", "button")
            .attr("aria-label", "Increase picks")
            .disabled(model.pickCount >= 50)
            .class(
              "inline-flex h-full w-7.5 cursor-pointer items-center justify-center text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-snappy)] hover:bg-muted hover:text-foreground disabled:cursor-default disabled:opacity-35 motion-safe:active:scale-[0.94]",
            )
            .on("click", RoundFormMessage.StepPickCount({ delta: 1 }))
            .children(IconPlus(h, { size: 12 })),
        );

    const renderJudgesPicker = () =>
      Popover(h, {
        key: "round-dialog-judges-pop",
        props: { open: model.openPopover === "judges", align: "start", sideOffset: 6 },
        onEmit: {
          RequestedOpen: () => togglePopover("judges")(true),
          RequestedClose: () => togglePopover("judges")(false),
          Settled: () => undefined,
        },
        view: (popover) =>
          h.div.style({ display: "contents" }).children(
            popover
              .trigger({
                element: h.button
                  .attr("type", "button")
                  .attr("data-slot", "popover-trigger")
                  .attr("data-variant", "outline")
                  .class("h-7.5 gap-1 px-2.5 text-xs"),
              })
              .children(IconPlus(h, { size: 12 }), selectedJurors.length === 0 ? "Assign judge" : "Add judge"),
            popover.portal(h.div)?.children(
              popover.positioner(h.div.attr("data-slot", "popover-positioner")).children(
                popover
                  .popup(h.div.attr("data-slot", "popover-content").attr("data-layout", "menu").class("w-66"))
                  .children(
                    h.div
                      .attr("data-slot", "popover-header")
                      .children(
                        "Assign judges",
                        selectedJurors.length > 0
                          ? h.span
                              .class("font-mono text-[11px] tabular-nums")
                              .children(`${selectedJurors.length}/${jurors.length}`)
                          : null,
                      ),
                    jurors.length > 0
                      ? h.div
                          .attr("data-slot", "popover-list")
                          .class("max-h-52")
                          .children(
                            ...jurors.map((juror) => {
                              const checked = selectedJurorSet.has(juror.id);

                              return h.button
                                .key(juror.id)
                                .attr("type", "button")
                                .attr("data-slot", "popover-item")
                                .attr("data-selected", checked ? "" : undefined)
                                .on("click", RoundFormMessage.ToggleJuror({ jurorId: juror.id }))
                                .children(
                                  h.span
                                    .class("flex min-w-0 items-center gap-2")
                                    .children(
                                      h.span
                                        .class(
                                          "inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground",
                                        )
                                        .children(jurorInitials(juror.name)),
                                      h.span.class("truncate").children(juror.name),
                                    ),
                                  h.span
                                    .class(
                                      `inline-flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                                        checked
                                          ? "border-foreground bg-foreground text-background"
                                          : "border-foreground/25 bg-card"
                                      }`,
                                    )
                                    .children(checked ? IconCheck(h, { size: 11 }) : null),
                                );
                            }),
                          )
                      : h.p.attr("data-slot", "popover-empty").children("No judges invited yet."),
                    h.div.attr("data-slot", "popover-footer").children(
                      model.inlineJudgeOpen
                        ? h.div.class("flex flex-col gap-2 p-2").children(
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
                            FormError(h, model.inlineJudgeError),
                            h.div.class("flex items-center justify-end gap-1.5").children(
                              UiButton(h, {
                                variant: "ghost",
                                class: "h-7 px-2.5 text-xs",
                                onClick: RoundFormMessage.ToggleInlineJudge({ open: false }),
                                children: "Cancel",
                              }),
                              UiButton(h, {
                                variant: "solid",
                                pending: invitingInline,
                                disabled: !model.inlineJudgeName.trim(),
                                class: "h-7 px-2.5 text-xs",
                                onClick: RoundFormMessage.SubmitInlineJudge(),
                                children: "Invite & add",
                              }),
                            ),
                          )
                        : h.button
                            .attr("type", "button")
                            .attr("data-slot", "popover-item")
                            .class("justify-start text-muted-foreground hover:text-foreground")
                            .on("click", RoundFormMessage.ToggleInlineJudge({ open: true }))
                            .children(IconUserPlus(h, { size: 14 }), "Invite new judge…"),
                    ),
                  ),
              ),
            ),
          ),
      });

    const renderDivisionPicker = () =>
      Popover(h, {
        key: "round-dialog-division-pop",
        props: { open: model.openPopover === "division", align: "start", sideOffset: 6 },
        onEmit: {
          RequestedOpen: () => togglePopover("division")(true),
          RequestedClose: () => togglePopover("division")(false),
          Settled: () => undefined,
        },
        view: (popover) =>
          h.div.style({ display: "contents" }).children(
            popover
              .trigger({
                element: h.button.attr("type", "button").attr("data-slot", "popover-trigger").class(selectTriggerClass),
              })
              .children(
                h.span.children(selectedDivision ? selectedDivision.name : "All divisions"),
                IconChevronDown(h, { size: 13, class: "text-muted-foreground" }),
              ),
            popover.portal(h.div)?.children(
              popover.positioner(h.div.attr("data-slot", "popover-positioner")).children(
                popover
                  .popup(h.div.attr("data-slot", "popover-content").attr("data-layout", "menu").class("w-56"))
                  .children(
                    h.div.attr("data-slot", "popover-list").children(
                      h.button
                        .key("all-divisions")
                        .attr("type", "button")
                        .attr("data-slot", "popover-item")
                        .attr("data-selected", model.divisionId === null ? "" : undefined)
                        .on("click", RoundFormMessage.SetDivision({ divisionId: null }))
                        .children("All divisions", model.divisionId === null ? IconCheck(h, { size: 13 }) : null),
                      ...divisions.map((division) => {
                        const selected = model.divisionId === division.id;

                        return h.button
                          .key(division.id)
                          .attr("type", "button")
                          .attr("data-slot", "popover-item")
                          .attr("data-selected", selected ? "" : undefined)
                          .on("click", RoundFormMessage.SetDivision({ divisionId: division.id }))
                          .children(division.name, selected ? IconCheck(h, { size: 13 }) : null);
                      }),
                    ),
                  ),
              ),
            ),
          ),
      });

    return Dialog(h, {
      key: "round-form-dialog",
      props: { open: isOpen },
      onEmit: {
        RequestedOpen: () => RoundFormMessage.OpenChanged({ open: true }),
        RequestedClose: () => RoundFormMessage.OpenChanged({ open: false }),
        Settled: () => undefined,
      },
      view: (dialog) =>
        h.div.style({ display: "contents" }).children(
          dialog.portal(h.div)?.children(
            dialog.backdrop(
              h.div.attr("data-slot", "dialog-backdrop").class("fixed inset-0 z-50 bg-background/65! backdrop-blur-md"),
            ),
            dialog
              .viewport(h.div.class("fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4"))
              .children(
                dialog
                  .popup(
                    h.div
                      .attr("data-slot", "dialog-content")
                      .style({ "--dialog-top": "clamp(1.5rem, 11dvh, 7rem)" })
                      .class("grain-panel relative w-full max-w-[680px] overflow-y-auto rounded-2xl text-foreground"),
                  )
                  .children(
                    h.form
                      .class("flex flex-col")
                      .on("submit", () => RoundFormMessage.SubmitForm(), { preventDefault: true })
                      .children(
                        // Editorial Frame Header
                        h.div.class("px-6 pt-5 pb-4").children(
                          h.div
                            .class("mb-1.5 flex items-center justify-between gap-3")
                            .children(
                              dialog
                                .title(
                                  h.h2
                                    .attr("data-slot", "dialog-title")
                                    .class("text-xs font-medium text-muted-foreground"),
                                )
                                .children(eyebrow),
                              dialog
                                .close(
                                  h.button
                                    .attr("data-slot", "dialog-close")
                                    .attr("data-variant", "ghost")
                                    .attr("aria-label", "Close")
                                    .class("-me-1.5 -mt-1 size-7.5 shrink-0 p-0 text-muted-foreground"),
                                )
                                .children(IconX(h, { size: 15 })),
                            ),
                          h.input
                            .attr("type", "text")
                            .attr("aria-label", "Round name")
                            .attr("placeholder", "Round name…")
                            .attr("required", "")
                            .class(
                              "w-full border-0 bg-transparent p-0 text-[22px] leading-snug font-semibold tracking-tight text-foreground placeholder:text-muted-foreground/50 focus:outline-none",
                            )
                            .value(model.name)
                            .on("input", ({ value }) => RoundFormMessage.SetName({ value })),
                          h.div
                            .class("mt-2.5 flex flex-wrap items-center gap-1.5")
                            .children(
                              h.span
                                .class(
                                  "inline-flex items-center rounded-full bg-card/80 px-2.5 py-0.5 text-xs text-foreground/80 ring-1 ring-foreground/8",
                                )
                                .children(scopePillText),
                              h.span
                                .class(
                                  "inline-flex items-center rounded-full bg-card/80 px-2.5 py-0.5 text-xs text-foreground/80 ring-1 ring-foreground/8",
                                )
                                .children(formatStyleSummary(model.style, model.pickCount)),
                              h.span
                                .class(
                                  "inline-flex items-center rounded-full bg-card/80 px-2.5 py-0.5 text-xs text-foreground/80 ring-1 ring-foreground/8",
                                )
                                .children(votersPillText),
                              model.showDeadline && model.closesAtWall
                                ? h.span
                                    .class(
                                      "inline-flex items-center rounded-full bg-card/80 px-2.5 py-0.5 text-xs text-foreground/80 ring-1 ring-foreground/8",
                                    )
                                    .children(`Closes ${model.closesAtWall.replace("T", " ")}`)
                                : null,
                            ),
                        ),
                        // White Inset Property Ledger
                        h.div
                          .class(
                            "mx-4 mb-4 rounded-[13px] bg-card shadow-[0_0_0_1px_var(--color-border),0_2px_6px_rgb(0_0_0/0.025)]",
                          )
                          .children(
                            isFollowup
                              ? h.div
                                  .class(ledgerRowClass)
                                  .children(
                                    h.span.class("text-[13px] font-medium text-muted-foreground").children("Entries"),
                                    h.div
                                      .class("flex flex-wrap items-center gap-1.5")
                                      .children(
                                        ...mode.entries.map((entry) =>
                                          h.span
                                            .key(entry.id)
                                            .class(
                                              "inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground",
                                            )
                                            .children(entry.label),
                                        ),
                                      ),
                                  )
                              : null,
                            !structureLocked
                              ? h.div.class(ledgerRowClass).children(
                                  h.span.class("text-[13px] font-medium text-muted-foreground").children("Voters"),
                                  h.div.class("flex flex-wrap items-center gap-2.5").children(
                                    h.div.class(segGroupClass).children(
                                      h.button
                                        .attr("type", "button")
                                        .class(segButtonClass(model.voters === "jury"))
                                        .on("click", RoundFormMessage.SetVoters({ voters: "jury" }))
                                        .children("Jury"),
                                      h.button
                                        .attr("type", "button")
                                        .class(segButtonClass(model.voters === "participants"))
                                        .on("click", RoundFormMessage.SetVoters({ voters: "participants" }))
                                        .children("Participants"),
                                    ),
                                    model.voters === "participants"
                                      ? h.span
                                          .class("inline-flex items-center gap-1.5 text-xs text-muted-foreground")
                                          .children(IconUsers(h, { size: 13 }), "Own photos hidden automatically")
                                      : null,
                                  ),
                                )
                              : null,
                            showScopeRow
                              ? h.div.class(ledgerRowClass).children(
                                  h.span.class("text-[13px] font-medium text-muted-foreground").children("Judging"),
                                  h.div.class("flex flex-wrap items-center gap-2").children(
                                    h.div.class(segGroupClass).children(
                                      topics.length > 0
                                        ? h.button
                                            .attr("type", "button")
                                            .class(segButtonClass(model.scope === "topic"))
                                            .on(
                                              "click",
                                              RoundFormMessage.PickScope({
                                                scope: "topic",
                                                topicId: selectedTopic?.id ?? null,
                                                classId: null,
                                              }),
                                            )
                                            .children("Topic")
                                        : null,
                                      classes.length > 0
                                        ? h.button
                                            .attr("type", "button")
                                            .class(segButtonClass(model.scope === "class"))
                                            .on(
                                              "click",
                                              RoundFormMessage.PickScope({
                                                scope: "class",
                                                topicId: null,
                                                classId: selectedClass?.id ?? null,
                                              }),
                                            )
                                            .children("Class")
                                        : null,
                                      h.button
                                        .attr("type", "button")
                                        .class(segButtonClass(model.scope === "all"))
                                        .on(
                                          "click",
                                          RoundFormMessage.PickScope({ scope: "all", topicId: null, classId: null }),
                                        )
                                        .children("All"),
                                    ),
                                    renderTargetPicker(),
                                  ),
                                )
                              : null,
                            !structureLocked && !isFollowup && divisions.length > 0
                              ? h.div
                                  .class(ledgerRowClass)
                                  .children(
                                    h.span.class("text-[13px] font-medium text-muted-foreground").children("Division"),
                                    h.div.class("flex flex-wrap items-center gap-2").children(renderDivisionPicker()),
                                  )
                              : null,
                            !structureLocked
                              ? h.div
                                  .class(ledgerRowClass)
                                  .children(
                                    h.span
                                      .class("text-[13px] font-medium text-muted-foreground")
                                      .children("Voting style"),
                                    h.div
                                      .class("flex flex-wrap items-center gap-2")
                                      .children(
                                        renderStylePicker(),
                                        model.style !== "pick_one" ? renderStepper() : null,
                                      ),
                                  )
                              : null,
                            !structureLocked && !isEdit && model.voters === "jury"
                              ? h.div.class(ledgerRowClass).children(
                                  h.span.class("text-[13px] font-medium text-muted-foreground").children("Judges"),
                                  h.div.class("flex flex-wrap items-center gap-1.5").children(
                                    ...selectedJurors.map((juror) =>
                                      h.span
                                        .key(juror.id)
                                        .class(
                                          "inline-flex h-7.5 items-center gap-1.5 rounded-full bg-muted pl-1 pr-2 text-xs font-medium text-foreground",
                                        )
                                        .children(
                                          h.span
                                            .class(
                                              "inline-flex size-5.5 items-center justify-center rounded-full bg-card text-[9.5px] font-semibold text-foreground",
                                            )
                                            .children(jurorInitials(juror.name)),
                                          h.span.children(juror.name),
                                          h.button
                                            .attr("type", "button")
                                            .attr("aria-label", `Remove ${juror.name}`)
                                            .class(
                                              "cursor-pointer text-muted-foreground transition-colors hover:text-foreground",
                                            )
                                            .on("click", RoundFormMessage.ToggleJuror({ jurorId: juror.id }))
                                            .children("×"),
                                        ),
                                    ),
                                    renderJudgesPicker(),
                                  ),
                                )
                              : null,
                            h.div.class(ledgerRowClass).children(
                              h.span.class("text-[13px] font-medium text-muted-foreground").children("Deadline"),
                              h.div.class("flex flex-wrap items-center gap-2").children(
                                h.div.class(segGroupClass).children(
                                  h.button
                                    .attr("type", "button")
                                    .class(segButtonClass(!model.showDeadline))
                                    .on("click", RoundFormMessage.ToggleDeadline({ show: false }))
                                    .children("Close manually"),
                                  h.button
                                    .attr("type", "button")
                                    .class(segButtonClass(model.showDeadline))
                                    .on("click", RoundFormMessage.ToggleDeadline({ show: true }))
                                    .children("Set closing time"),
                                ),
                                model.showDeadline
                                  ? h.div.class("w-full max-w-60").children(
                                      WallClockInput(h, {
                                        idPrefix: "round-closes-at",
                                        label: "Closing time",
                                        value: model.closesAtWall,
                                        onChange: (value) => RoundFormMessage.SetClosesAt({ value }),
                                      }),
                                    )
                                  : null,
                              ),
                            ),
                          ),
                        model.error ? h.div.class("mx-5 mb-3").children(FormError(h, model.error)) : null,
                        // Editorial Frame Footer
                        h.div.class("flex flex-wrap items-center justify-between gap-3 px-6 pt-0.5 pb-5").children(
                          !isEdit
                            ? h.label
                                .attr("for", "round-open-immediately")
                                .class(
                                  "inline-flex cursor-pointer items-center gap-2.5 text-[13px] font-medium text-muted-foreground select-none",
                                )
                                .children(
                                  UiSwitch(h, {
                                    id: "round-open-immediately",
                                    checked: model.openImmediately,
                                    onToggle: (open) => RoundFormMessage.SetOpenImmediately({ open }),
                                  }),
                                  "Open immediately",
                                )
                            : h.span
                                .class("text-xs text-muted-foreground")
                                .children(
                                  structureLocked
                                    ? "Live round · only name and deadline can change."
                                    : "Draft round · settings can still change.",
                                ),
                          h.div.class("flex items-center gap-2").children(
                            UiButton(h, {
                              variant: "ghost",
                              disabled: saving,
                              onClick: RoundFormMessage.RequestClose(),
                              children: "Cancel",
                            }),
                            UiButton(h, {
                              type: "submit",
                              variant: "solid",
                              pending: saving,
                              disabled: !model.name.trim(),
                              children: isEdit
                                ? "Save changes"
                                : model.openImmediately
                                  ? "Create & open"
                                  : "Save draft",
                            }),
                          ),
                        ),
                      ),
                  ),
              ),
          ),
        ),
    });
  },
});
