import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { AlertDialog } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { type Ballot, type BallotDetail, SubmitBallot, UnvoteEntry, VoteEntry } from "@/api/ballots.ts";
import type { Caller } from "@/api/caller.ts";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { FormError } from "@/components/FormError.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { BlikkaMark } from "@/components/Wordmark.ts";
import { dateLocales } from "@/lib/locale.ts";
import { NowShared } from "@/lib/now.ts";
import { roundState } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { entryLabelText, entryMetaText } from "./BallotControls.ts";
import { BallotDeck } from "./BallotDeck.ts";
import { BallotFinished } from "./BallotFinished.ts";
import { BallotLightbox } from "./BallotLightbox.ts";
import { BallotStudio } from "./BallotStudio.ts";
import {
  type BallotEntry,
  type BallotFilter,
  ballotProgress,
  clampIndex,
  distinctTopics,
  entryImageUrl,
  filterEntries,
  isSinglePick,
  parseSavedIds,
  readSavedRaw,
  shouldUseDeck,
  stepScore,
  writeSavedIds,
} from "./BallotView.logic.ts";

const VIEWFINDER_CORNERS = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
] as const;

const voteErrorMessages = () => ({
  VoteLimitReached: m.vote_error_limit(),
  RoundNotOpen: m.vote_error_closed(),
  BallotSubmitted: m.vote_error_submitted(),
});

const rulesText = (rules: RoundRules) => {
  const base =
    rules.method === "rating"
      ? m.vote_rules_rate({ scale: rules.scale })
      : rules.max_votes === 1
        ? m.vote_rules_pick_one()
        : m.vote_rules_pick_many({ max: rules.max_votes });

  return rules.favorite ? `${base}${m.vote_rules_plus_favorite()}` : base;
};

const formatDeadline = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat(dateLocales[getLocale()], {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));

const LoadSavedRawMount = Mount.make(
  "BallotLoadSavedRaw",
  { args: { ballotId: Schema.String } },
  (_el: HTMLElement, { ballotId }) => Effect.sync(() => readSavedRaw(ballotId)),
);

const WriteSavedIdsCommand = Command.make(
  "BallotWriteSavedIds",
  { args: { ballotId: Schema.String, ids: Schema.Array(Schema.String) } },
  ({ ballotId, ids }) =>
    Effect.sync(() => {
      writeSavedIds(ballotId, new Set(ids));

      return Component.noop;
    }),
);

const BallotViewMessage = UiSchema.TaggedEnum({
  MediaQueryChanged: { isDesktop: Schema.Boolean },
  HydratedSavedRaw: { raw: Schema.String },
  SetInspecting: { inspecting: Schema.Boolean },
  SelectEntry: { index: Schema.Number },
  SetIndex: { index: Schema.Number },
  StepIndex: { delta: Schema.Literals([-1, 1]) },
  SetFilter: { filter: trustedJson<BallotFilter>() },
  SetTopic: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  JumpToEntry: { entryId: Schema.String },
  SetFullscreen: { open: Schema.Boolean },
  ToggleFullscreen: {},
  SetConfirmOpen: { open: Schema.Boolean },
  SetReviewing: { reviewing: Schema.Boolean },
  Vote: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvote: { entryId: Schema.String },
  ToggleSaved: { entryId: Schema.String },
  ScoreKeyPressed: { score: Schema.NullOr(Schema.Number) },
  StepScoreKey: { delta: Schema.Literals([-1, 1]) },
  PickKeyPressed: {},
  FavoriteKeyPressed: {},
  SaveKeyPressed: {},
  MutationSucceeded: {},
  MutationFailed: { error: trustedJson<ApiError>() },
  ConfirmedSubmit: {},
  SinglePickUnvoted: { targetEntryId: Schema.String, alreadyVoted: Schema.Boolean },
  SinglePickVoted: {},
  SubmitSucceeded: {},
  SubmitFailed: { error: trustedJson<ApiError>() },
  ClickedNextBallot: { ballot: trustedJson<Ballot>() },
  ClickedOpenPortal: {},
});

export const BallotViewEvents = UiSchema.TaggedEnum({
  NextBallot: { ballot: trustedJson<Ballot>() },
  OpenPortal: {},
});

export const BallotView = Html.component({
  name: "BallotView",
  props: Schema.Struct({
    caller: trustedJson<Caller>(),
    detail: trustedJson<BallotDetail>(),
    showNotes: Schema.optional(Schema.Boolean),
    nextBallot: Schema.optional(Schema.NullOr(trustedJson<Ballot>())),
    hasNextBallotHandler: Schema.optional(Schema.Boolean),
    hasOpenPortalHandler: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    isDesktop: Schema.NullOr(Schema.Boolean),
    inspecting: Schema.Boolean,
    filter: trustedJson<BallotFilter>(),
    topicPosition: Schema.NullOr(Schema.Number),
    rawIndex: Schema.Number,
    fullscreen: Schema.Boolean,
    confirmOpen: Schema.Boolean,
    reviewing: Schema.Boolean,
    savedRaw: Schema.String,
    savedOverrides: Schema.NullOr(Schema.Array(Schema.String)),
    mutationError: Schema.NullOr(trustedJson<ApiError>()),
    submitError: Schema.NullOr(trustedJson<ApiError>()),
    submittingSingle: Schema.Boolean,
  }),
  message: BallotViewMessage,
  events: BallotViewEvents,
  reads: { now: NowShared },
}).make({
  init: () => ({
    isDesktop: null,
    inspecting: true,
    filter: { kind: "all" },
    topicPosition: null,
    rawIndex: 0,
    fullscreen: false,
    confirmOpen: false,
    reviewing: false,
    savedRaw: "",
    savedOverrides: null,
    mutationError: null,
    submitError: null,
    submittingSingle: false,
  }),
  subscriptions: ({ model, props }) => {
    const { ballot, entries, votes } = props.detail;
    const isSeries = ballot.target === "series";
    const now = new Date();
    const state = roundState(ballot, now);
    const locked = state !== "Open" || ballot.submitted_at !== null;
    const single = isSinglePick(ballot.rules);
    const showFinished = ballot.submitted_at !== null && (single || !model.reviewing);
    const immersive = model.isDesktop !== null && shouldUseDeck(model.isDesktop);
    const votesById = new Map(votes.map((item) => [item.entry_id, item]));

    const savedIds =
      model.savedOverrides !== null ? new Set(model.savedOverrides) : parseSavedIds(model.savedRaw, entries);

    const visibleEntries = filterEntries(
      entries,
      votesById,
      savedIds,
      model.filter,
      isSeries ? null : model.topicPosition,
    );

    const activeIndex = clampIndex(model.rawIndex, visibleEntries.length);
    const activeEntry = visibleEntries[activeIndex] ?? null;
    const canBrowse = entries.length > 0 && state !== "Draft" && !showFinished;

    const shortcutsLive =
      canBrowse &&
      !model.fullscreen &&
      !model.confirmOpen &&
      visibleEntries.length > 0 &&
      model.isDesktop !== null &&
      (immersive || model.inspecting);

    const ratingActive = shortcutsLive && !locked && ballot.rules.method === "rating";
    const pickActive = shortcutsLive && !locked && ballot.rules.method === "pick";

    const rows: Array<HtmlKeyboard.Shortcut<typeof BallotViewMessage.Type>> = [];

    if (shortcutsLive) {
      if (activeIndex > 0) {
        rows.push({ key: "ArrowLeft", message: BallotViewMessage.StepIndex({ delta: -1 }) });
      }

      if (activeIndex < visibleEntries.length - 1) {
        rows.push({ key: "ArrowRight", message: BallotViewMessage.StepIndex({ delta: 1 }) });
      }

      rows.push({ key: "f", message: BallotViewMessage.ToggleFullscreen() });

      if (!locked && activeEntry !== null) {
        rows.push({ key: "b", message: BallotViewMessage.SaveKeyPressed() });
      }

      if (ratingActive) {
        for (const score of [1, 2, 3, 4, 5]) {
          rows.push({ key: String(score), message: BallotViewMessage.ScoreKeyPressed({ score }) });
        }

        if (ballot.rules.method === "rating" && ballot.rules.scale === 10) {
          for (const score of [6, 7, 8, 9]) {
            rows.push({ key: String(score), message: BallotViewMessage.ScoreKeyPressed({ score }) });
          }

          rows.push({ key: "0", message: BallotViewMessage.ScoreKeyPressed({ score: 10 }) });
        } else {
          rows.push({ key: "0", message: BallotViewMessage.ScoreKeyPressed({ score: null }) });
        }

        rows.push(
          { key: "Backspace", message: BallotViewMessage.ScoreKeyPressed({ score: null }) },
          { key: "[", message: BallotViewMessage.StepScoreKey({ delta: -1 }) },
          { key: "]", message: BallotViewMessage.StepScoreKey({ delta: 1 }) },
        );
      }

      if (pickActive) {
        rows.push({ key: "s", message: BallotViewMessage.PickKeyPressed() });
      }

      if (!locked && activeEntry !== null && ballot.rules.favorite) {
        rows.push({ key: "w", message: BallotViewMessage.FavoriteKeyPressed() });
      }
    }

    return [
      HtmlSubscription.onMediaQuery("(min-width: 1024px)", (isDesktop) =>
        BallotViewMessage.MediaQueryChanged({ isDesktop }),
      ),
      rows.length > 0 ? HtmlSubscription.keySequences(rows) : false,
    ];
  },
  update: {
    MediaQueryChanged: ($, { isDesktop }) => $.evolve({ isDesktop }),
    HydratedSavedRaw: ($, { raw }) => $.evolve({ savedRaw: raw }),
    SetInspecting: ($, { inspecting }) => $.evolve({ inspecting }),
    SelectEntry: ($, { index }) => $.evolve({ rawIndex: index, inspecting: true }),
    SetIndex: ($, { index }) => {
      const visible = getVisibleEntries($.props.detail, $.model);

      return $.evolve({ rawIndex: clampIndex(index, visible.length) });
    },
    StepIndex: ($, { delta }) => {
      const visible = getVisibleEntries($.props.detail, $.model);
      const current = clampIndex($.model.rawIndex, visible.length);

      return $.evolve({ rawIndex: clampIndex(current + delta, visible.length) });
    },
    SetFilter: ($, { filter }) => $.evolve({ filter, rawIndex: 0 }),
    SetTopic: ($, { position }) => $.evolve({ topicPosition: position, rawIndex: 0 }),
    ResetFilters: ($) => $.evolve({ filter: { kind: "all" }, topicPosition: null, rawIndex: 0 }),
    JumpToEntry: ($, { entryId }) => {
      const visible = getVisibleEntries($.props.detail, $.model);
      const indexInVisible = visible.findIndex((entry) => entry.id === entryId);

      if (indexInVisible >= 0) {
        return $.evolve({ rawIndex: indexInVisible, inspecting: true });
      }

      const indexInAll = $.props.detail.entries.findIndex((entry) => entry.id === entryId);

      if (indexInAll >= 0) {
        return $.evolve({
          filter: { kind: "all" },
          topicPosition: null,
          rawIndex: indexInAll,
          inspecting: true,
        });
      }

      return $.model;
    },
    SetFullscreen: ($, { open }) => $.evolve({ fullscreen: open }),
    ToggleFullscreen: ($) => $.evolve({ fullscreen: !$.model.fullscreen }),
    SetConfirmOpen: ($, { open }) => {
      if (!open && ($.model.submittingSingle || $.model.confirmOpen === false)) {
        return $.model;
      }

      return $.evolve({
        confirmOpen: open,
        mutationError: open ? $.model.mutationError : null,
        submitError: open ? $.model.submitError : null,
      });
    },
    SetReviewing: ($, { reviewing }) => $.evolve({ reviewing }),
    Vote: ($, { entryId, body }) =>
      $.evolve({ mutationError: null }).run(
        VoteEntry.make({
          caller: $.props.caller,
          id: $.props.detail.ballot.id,
          vote: { entryId, ...body },
        }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.MutationSucceeded(),
            onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
          }),
        ),
      ),
    Unvote: ($, { entryId }) =>
      $.evolve({ mutationError: null }).run(
        UnvoteEntry.make({
          caller: $.props.caller,
          id: $.props.detail.ballot.id,
          entryId,
        }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.MutationSucceeded(),
            onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
          }),
        ),
      ),
    ToggleSaved: ($, { entryId }) => {
      const current = getSavedSet($.props.detail, $.model);

      if (current.has(entryId)) {
        current.delete(entryId);
      } else {
        current.add(entryId);
      }

      const ids = [...current];

      return $.evolve({ savedOverrides: ids }).run(
        WriteSavedIdsCommand.make({ ballotId: $.props.detail.ballot.id, ids }),
      );
    },
    SaveKeyPressed: ($) => {
      const activeEntry = getActiveEntry($.props.detail, $.model);

      if (!activeEntry) {
        return $.model;
      }

      const current = getSavedSet($.props.detail, $.model);

      if (current.has(activeEntry.id)) {
        current.delete(activeEntry.id);
      } else {
        current.add(activeEntry.id);
      }

      const ids = [...current];

      return $.evolve({ savedOverrides: ids }).run(
        WriteSavedIdsCommand.make({ ballotId: $.props.detail.ballot.id, ids }),
      );
    },
    ScoreKeyPressed: ($, { score }) => {
      const activeEntry = getActiveEntry($.props.detail, $.model);

      if (!activeEntry || $.props.detail.ballot.rules.method !== "rating") {
        return $.model;
      }

      const currentValue = $.props.detail.votes.find((v) => v.entry_id === activeEntry.id)?.value ?? null;

      if (score === null || score === currentValue) {
        return $.evolve({ mutationError: null }).run(
          UnvoteEntry.make({
            caller: $.props.caller,
            id: $.props.detail.ballot.id,
            entryId: activeEntry.id,
          }).pipe(
            Command.match({
              onSuccess: () => BallotViewMessage.MutationSucceeded(),
              onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
            }),
          ),
        );
      }

      return $.evolve({ mutationError: null }).run(
        VoteEntry.make({
          caller: $.props.caller,
          id: $.props.detail.ballot.id,
          vote: { entryId: activeEntry.id, value: score },
        }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.MutationSucceeded(),
            onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
          }),
        ),
      );
    },
    StepScoreKey: ($, { delta }) => {
      const activeEntry = getActiveEntry($.props.detail, $.model);
      const { rules } = $.props.detail.ballot;

      if (!activeEntry || rules.method !== "rating") {
        return $.model;
      }

      const currentValue = $.props.detail.votes.find((v) => v.entry_id === activeEntry.id)?.value ?? null;
      const next = stepScore(currentValue, delta, rules.scale);

      if (next === null) {
        return $.evolve({ mutationError: null }).run(
          UnvoteEntry.make({
            caller: $.props.caller,
            id: $.props.detail.ballot.id,
            entryId: activeEntry.id,
          }).pipe(
            Command.match({
              onSuccess: () => BallotViewMessage.MutationSucceeded(),
              onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
            }),
          ),
        );
      }

      return $.evolve({ mutationError: null }).run(
        VoteEntry.make({
          caller: $.props.caller,
          id: $.props.detail.ballot.id,
          vote: { entryId: activeEntry.id, value: next },
        }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.MutationSucceeded(),
            onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
          }),
        ),
      );
    },
    PickKeyPressed: ($) => {
      const activeEntry = getActiveEntry($.props.detail, $.model);
      const { rules } = $.props.detail.ballot;

      if (!activeEntry || rules.method !== "pick") {
        return $.model;
      }

      if (isSinglePick(rules)) {
        const current = getSavedSet($.props.detail, $.model);

        if (current.has(activeEntry.id)) {
          current.delete(activeEntry.id);
        } else {
          current.add(activeEntry.id);
        }

        const ids = [...current];

        return $.evolve({ savedOverrides: ids }).run(
          WriteSavedIdsCommand.make({ ballotId: $.props.detail.ballot.id, ids }),
        );
      }

      const voted = $.props.detail.votes.some((v) => v.entry_id === activeEntry.id);

      if (voted) {
        return $.evolve({ mutationError: null }).run(
          UnvoteEntry.make({
            caller: $.props.caller,
            id: $.props.detail.ballot.id,
            entryId: activeEntry.id,
          }).pipe(
            Command.match({
              onSuccess: () => BallotViewMessage.MutationSucceeded(),
              onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
            }),
          ),
        );
      }

      if ($.props.detail.votes.length < rules.max_votes) {
        return $.evolve({ mutationError: null }).run(
          VoteEntry.make({
            caller: $.props.caller,
            id: $.props.detail.ballot.id,
            vote: { entryId: activeEntry.id },
          }).pipe(
            Command.match({
              onSuccess: () => BallotViewMessage.MutationSucceeded(),
              onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
            }),
          ),
        );
      }

      return $.model;
    },
    FavoriteKeyPressed: ($) => {
      const activeEntry = getActiveEntry($.props.detail, $.model);
      const { rules } = $.props.detail.ballot;

      if (!activeEntry || !rules.favorite) {
        return $.model;
      }

      const existing = $.props.detail.votes.find((v) => v.entry_id === activeEntry.id);

      if (rules.method === "rating") {
        if (!existing) {
          return $.model;
        }
      } else if (!existing && $.props.detail.votes.length >= rules.max_votes) {
        return $.model;
      }

      return $.evolve({ mutationError: null }).run(
        VoteEntry.make({
          caller: $.props.caller,
          id: $.props.detail.ballot.id,
          vote: { entryId: activeEntry.id, favorite: !(existing?.favorite ?? false) },
        }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.MutationSucceeded(),
            onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
          }),
        ),
      );
    },
    MutationSucceeded: ($) => $.evolve({ mutationError: null }),
    MutationFailed: ($, { error }) => $.evolve({ mutationError: error }),
    ConfirmedSubmit: ($) => {
      const { ballot, votes } = $.props.detail;
      const single = isSinglePick(ballot.rules);
      const activeEntry = getActiveEntry($.props.detail, $.model);

      if (single && activeEntry) {
        const alreadyVoted = votes.some((v) => v.entry_id === activeEntry.id);
        const other = votes.find((item) => item.entry_id !== activeEntry.id);

        if (other) {
          return $.evolve({ submitError: null, submittingSingle: true }).run(
            UnvoteEntry.make({
              caller: $.props.caller,
              id: ballot.id,
              entryId: other.entry_id,
            }).pipe(
              Command.match({
                onSuccess: () =>
                  BallotViewMessage.SinglePickUnvoted({
                    targetEntryId: activeEntry.id,
                    alreadyVoted,
                  }),
                onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
              }),
            ),
          );
        }

        if (!alreadyVoted) {
          return $.evolve({ submitError: null, submittingSingle: true }).run(
            VoteEntry.make({
              caller: $.props.caller,
              id: ballot.id,
              vote: { entryId: activeEntry.id },
            }).pipe(
              Command.match({
                onSuccess: () => BallotViewMessage.SinglePickVoted(),
                onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
              }),
            ),
          );
        }
      }

      return $.evolve({ submitError: null, submittingSingle: true }).run(
        SubmitBallot.make({ caller: $.props.caller, id: ballot.id }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.SubmitSucceeded(),
            onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
          }),
        ),
      );
    },
    SinglePickUnvoted: ($, { targetEntryId, alreadyVoted }) => {
      const ballotId = $.props.detail.ballot.id;

      if (!alreadyVoted) {
        return $.run(
          VoteEntry.make({
            caller: $.props.caller,
            id: ballotId,
            vote: { entryId: targetEntryId },
          }).pipe(
            Command.match({
              onSuccess: () => BallotViewMessage.SinglePickVoted(),
              onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
            }),
          ),
        );
      }

      return $.run(
        SubmitBallot.make({ caller: $.props.caller, id: ballotId }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.SubmitSucceeded(),
            onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
          }),
        ),
      );
    },
    SinglePickVoted: ($) =>
      $.run(
        SubmitBallot.make({ caller: $.props.caller, id: $.props.detail.ballot.id }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.SubmitSucceeded(),
            onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
          }),
        ),
      ),
    SubmitSucceeded: ($) => $.evolve({ confirmOpen: false, submitError: null, submittingSingle: false }),
    SubmitFailed: ($, { error }) => $.evolve({ submitError: error, submittingSingle: false }),
    ClickedNextBallot: ($, { ballot }) => $.emit(BallotViewEvents.NextBallot({ ballot })),
    ClickedOpenPortal: ($) => $.emit(BallotViewEvents.OpenPortal()),
  },
  view: (h, model) => {
    const { detail, nextBallot, hasNextBallotHandler, hasOpenPortalHandler } = h.props;
    const showNotes = h.props.showNotes ?? true;
    const { ballot, entries, votes } = detail;
    const isSeries = ballot.target === "series";
    const now = new Date(h.reads.now);
    const state = roundState(ballot, now);
    const locked = state !== "Open" || ballot.submitted_at !== null;
    const savedIds = getSavedSet(detail, model);
    const single = isSinglePick(ballot.rules);
    const showFinished = ballot.submitted_at !== null && (single || !model.reviewing);
    const votesById = new Map(votes.map((item) => [item.entry_id, item]));
    const topics = isSeries ? [] : distinctTopics(entries);

    const visibleEntries = filterEntries(
      entries,
      votesById,
      savedIds,
      model.filter,
      isSeries ? null : model.topicPosition,
    );

    const activeIndex = clampIndex(model.rawIndex, visibleEntries.length);
    const activeEntry = visibleEntries[activeIndex] ?? null;

    const deadlineText =
      ballot.closes_at && state === "Open" ? formatDeadline(ballot.closes_at, ballot.time_zone) : null;

    const rulesLabel = rulesText(ballot.rules);

    const stateBanner =
      state === "Open" && ballot.submitted_at !== null
        ? { tone: "leaf" as const, title: m.vote_submitted_title(), body: m.vote_submitted_body() }
        : state === "Closed"
          ? { tone: "muted" as const, title: m.vote_closed_title(), body: m.vote_closed_body() }
          : null;

    if (state === "Draft" || entries.length === 0) {
      return h.div.class("flex flex-1 flex-col gap-4").children(
        h.header
          .class("rounded-2xl bg-card p-5 ring-1 ring-foreground/[0.06] [corner-shape:squircle]")
          .children(
            h.p.class("text-xs font-medium text-muted-foreground").children(ballot.competition_name),
            h.h1.class("mt-1 text-xl font-semibold tracking-tight sm:text-2xl").children(ballot.round_name),
            h.p.class("mt-0.5 text-sm text-muted-foreground").children(rulesLabel),
          ),
        ViewfinderNotice(h, {
          title: state === "Draft" ? m.vote_draft_title() : ballot.round_name,
          body: state === "Draft" ? m.vote_draft_body() : m.vote_empty(),
        }),
      );
    }

    if (showFinished) {
      return BallotFinished(h, {
        detail,
        deadlineText,
        nextBallot: nextBallot ?? null,
        onNextBallot: hasNextBallotHandler
          ? (next) => BallotViewMessage.ClickedNextBallot({ ballot: next })
          : undefined,
        onOpenPortal: hasOpenPortalHandler ? BallotViewMessage.ClickedOpenPortal() : undefined,
        onReview: single ? undefined : BallotViewMessage.SetReviewing({ reviewing: true }),
      });
    }

    if (model.isDesktop === null) {
      return h.div
        .style({ display: "contents" })
        .onMount(
          LoadSavedRawMount({ ballotId: ballot.id }).pipe(
            Mount.map((raw) => BallotViewMessage.HydratedSavedRaw({ raw })),
          ),
        )
        .children(BallotDarkroomShell(h, { ballot, firstEntry: entries[0] ?? null }));
    }

    const immersive = shouldUseDeck(model.isDesktop);
    const activeError = model.mutationError ?? model.submitError;
    const errorMessage = activeError ? errorText(activeError, voteErrorMessages(), m.vote_error_failed()) : null;
    const submitting = model.submittingSingle || h.isRunning(SubmitBallot);

    return h.div
      .style({ display: "contents" })
      .onMount(
        LoadSavedRawMount({ ballotId: ballot.id }).pipe(
          Mount.map((raw) => BallotViewMessage.HydratedSavedRaw({ raw })),
        ),
      )
      .children(
        immersive
          ? BallotDeck(h, {
              key: `deck-${ballot.id}`,
              props: {
                detail,
                entries: visibleEntries,
                allEntries: entries,
                activeIndex,
                votesById,
                savedIds,
                topics,
                filter: model.filter,
                topicPosition: model.topicPosition,
                locked,
                errorMessage,
                stateLabel: stateBanner?.title ?? null,
                rulesLabel,
                deadlineText,
                showNotes: showNotes && !single,
                hasBack: ballot.submitted_at !== null,
              },
              onEmit: {
                Back: () => BallotViewMessage.SetReviewing({ reviewing: false }),
                IndexChanged: ({ index }) => BallotViewMessage.SetIndex({ index }),
                FilterChanged: ({ filter }) => BallotViewMessage.SetFilter({ filter }),
                TopicChanged: ({ position }) => BallotViewMessage.SetTopic({ position }),
                ResetFilters: () => BallotViewMessage.ResetFilters(),
                OpenFullscreen: () => BallotViewMessage.SetFullscreen({ open: true }),
                Vote: ({ entryId, body }) => BallotViewMessage.Vote({ entryId, body }),
                Unvote: ({ entryId }) => BallotViewMessage.Unvote({ entryId }),
                ToggleSaved: ({ entryId }) => BallotViewMessage.ToggleSaved({ entryId }),
                RequestSubmit: () => BallotViewMessage.SetConfirmOpen({ open: true }),
              },
            })
          : BallotStudio(h, {
              key: `studio-${ballot.id}`,
              props: {
                detail,
                entries: visibleEntries,
                allEntries: entries,
                activeIndex,
                inspecting: model.inspecting,
                votesById,
                savedIds,
                topics,
                filter: model.filter,
                topicPosition: model.topicPosition,
                locked,
                errorMessage,
                stateBanner,
                rulesLabel,
                deadlineText,
                showNotes: showNotes && !single,
                submitting,
                hasBackToSummary: ballot.submitted_at !== null,
              },
              onEmit: {
                SelectEntry: ({ index }) => BallotViewMessage.SelectEntry({ index }),
                ToggleInspecting: ({ inspecting }) => BallotViewMessage.SetInspecting({ inspecting }),
                JumpToEntry: ({ entryId }) => BallotViewMessage.JumpToEntry({ entryId }),
                IndexChanged: ({ index }) => BallotViewMessage.SetIndex({ index }),
                FilterChanged: ({ filter }) => BallotViewMessage.SetFilter({ filter }),
                TopicChanged: ({ position }) => BallotViewMessage.SetTopic({ position }),
                ResetFilters: () => BallotViewMessage.ResetFilters(),
                OpenFullscreen: () => BallotViewMessage.SetFullscreen({ open: true }),
                Vote: ({ entryId, body }) => BallotViewMessage.Vote({ entryId, body }),
                Unvote: ({ entryId }) => BallotViewMessage.Unvote({ entryId }),
                ToggleSaved: ({ entryId }) => BallotViewMessage.ToggleSaved({ entryId }),
                RequestSubmit: () => BallotViewMessage.SetConfirmOpen({ open: true }),
                BackToSummary: () => BallotViewMessage.SetReviewing({ reviewing: false }),
              },
            }),
        BallotLightbox(h, {
          key: `lightbox-${ballot.id}`,
          props: {
            open: model.fullscreen,
            isSeries,
            entries: visibleEntries,
            activeIndex,
            rules: ballot.rules,
            votesById,
            votedCount: votes.length,
            savedIds,
            locked,
          },
          onEmit: {
            IndexChanged: ({ index }) => BallotViewMessage.SetIndex({ index }),
            Close: () => BallotViewMessage.SetFullscreen({ open: false }),
            Vote: ({ entryId, body }) => BallotViewMessage.Vote({ entryId, body }),
            Unvote: ({ entryId }) => BallotViewMessage.Unvote({ entryId }),
            ToggleSaved: ({ entryId }) => BallotViewMessage.ToggleSaved({ entryId }),
          },
        }),
        SubmitBallotDialog(h, {
          open: model.confirmOpen,
          detail,
          targetEntry: single ? activeEntry : null,
          isDesktop: model.isDesktop,
          submitting,
          error: model.submitError,
          onOpenChange: (open) => BallotViewMessage.SetConfirmOpen({ open }),
          onConfirm: BallotViewMessage.ConfirmedSubmit(),
        }),
      );
  },
});

const getSavedSet = (
  detail: BallotDetail,
  model: { readonly savedRaw: string; readonly savedOverrides: ReadonlyArray<string> | null },
): Set<string> =>
  model.savedOverrides !== null ? new Set(model.savedOverrides) : parseSavedIds(model.savedRaw, detail.entries);

const getVisibleEntries = (
  detail: BallotDetail,
  model: {
    readonly filter: BallotFilter;
    readonly topicPosition: number | null;
    readonly savedRaw: string;
    readonly savedOverrides: ReadonlyArray<string> | null;
  },
): Array<BallotEntry> => {
  const isSeries = detail.ballot.target === "series";
  const votesById = new Map(detail.votes.map((item) => [item.entry_id, item]));
  const savedIds = getSavedSet(detail, model);

  return filterEntries(detail.entries, votesById, savedIds, model.filter, isSeries ? null : model.topicPosition);
};

const getActiveEntry = (
  detail: BallotDetail,
  model: {
    readonly filter: BallotFilter;
    readonly topicPosition: number | null;
    readonly rawIndex: number;
    readonly savedRaw: string;
    readonly savedOverrides: ReadonlyArray<string> | null;
  },
): BallotEntry | null => {
  const visible = getVisibleEntries(detail, model);
  const index = clampIndex(model.rawIndex, visible.length);

  return visible[index] ?? null;
};

const BallotDarkroomShell = <M>(
  h: Html.H<M>,
  opts: {
    readonly ballot: Ballot;
    readonly firstEntry: BallotEntry | null;
  },
) => {
  const { ballot, firstEntry } = opts;
  const isSeries = ballot.target === "series";

  return h.div
    .class("fixed inset-0 z-10 flex h-dvh w-full flex-col overflow-hidden bg-zinc-950 text-[#f3f0e8] lg:bg-[#111110]")
    .children(
      h.header
        .class(
          "hidden h-12 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#161614] px-4 lg:flex",
        )
        .children(
          h.div
            .class("flex min-w-0 items-center gap-2.5")
            .children(
              BlikkaMark(h, { class: "h-4 shrink-0 text-white" }),
              h.span.attr("aria-hidden", "true").class("h-4 w-px shrink-0 bg-white/12"),
              h.div
                .class("flex min-w-0 items-baseline gap-2")
                .children(
                  h.h1.class("truncate text-sm font-semibold tracking-tight text-white").children(ballot.round_name),
                  h.span.class("hidden truncate text-xs text-white/45 xl:inline").children(ballot.competition_name),
                ),
            ),
        ),
      h.div.class("flex min-h-0 flex-1 items-center justify-center overflow-hidden lg:px-12 lg:py-4").children(
        firstEntry
          ? h.img
              .attrs({
                src: entryImageUrl(firstEntry, isSeries, "full"),
                alt: entryLabelText(firstEntry, isSeries),
                fetchpriority: "high",
              })
              .class(
                "max-h-full max-w-full object-contain select-none lg:rounded-md lg:shadow-[0_24px_64px_-24px_rgb(0_0_0/0.85)]",
              )
          : null,
      ),
      h.div
        .attr("aria-hidden", "true")
        .class("hidden h-14 shrink-0 border-t border-white/[0.08] bg-[#161614] lg:block"),
      h.div
        .attr("aria-hidden", "true")
        .class("hidden shrink-0 border-t border-white/[0.08] bg-[#0c0c0b] px-4 py-2.5 lg:block")
        .children(h.div.class("h-15")),
    );
};

const ViewfinderNotice = <M>(h: Html.H<M>, opts: { readonly title: string; readonly body: string }) =>
  h.div
    .class("relative mx-auto my-auto flex w-full max-w-md flex-col items-center gap-2 px-6 py-10 text-center")
    .children(
      ...VIEWFINDER_CORNERS.map((corner) =>
        h.span.key(corner).attr("aria-hidden", "true").class(`absolute size-3.5 border-foreground/20 ${corner}`),
      ),
      h.h2.class("text-xl font-semibold tracking-tight text-balance").children(opts.title),
      h.p.class("text-sm text-balance text-muted-foreground").children(opts.body),
    );

const SubmitBallotDialog = <M>(
  h: Html.H<M>,
  opts: {
    readonly open: boolean;
    readonly detail: BallotDetail;
    readonly targetEntry: BallotEntry | null;
    readonly isDesktop: boolean;
    readonly submitting: boolean;
    readonly error: ApiError | null;
    readonly onOpenChange: (open: boolean) => M;
    readonly onConfirm: M;
  },
) => {
  const { open, detail, targetEntry, isDesktop, submitting, error } = opts;
  const { ballot, entries, votes } = detail;
  const isSeries = ballot.target === "series";
  const single = isSinglePick(ballot.rules);
  const progress = ballotProgress(detail);

  const chosenEntry =
    targetEntry ?? (single && votes[0] ? (entries.find((entry) => entry.id === votes[0]!.entry_id) ?? null) : null);

  const title = chosenEntry
    ? m.vote_submit_confirm_single_title({ entry: m.vote_entry({ n: chosenEntry.number }) })
    : m.vote_submit_confirm_title();

  const subtitle = chosenEntry ? entryMetaText(chosenEntry, isSeries) : undefined;
  const lockedText = chosenEntry ? m.vote_submit_confirm_single_locked() : m.vote_submit_confirm_locked();
  const formattedError = error ? errorText(error, voteErrorMessages(), m.vote_error_failed()) : null;

  if (!isDesktop) {
    return SheetView(h, {
      key: "submit-ballot-sheet",
      open,
      onOpenChange: opts.onOpenChange,
      title,
      description: subtitle,
      children: h.div.class("flex flex-col gap-5").children(
        chosenEntry
          ? h.div.class("flex flex-col gap-3").children(
              h.div.class("overflow-hidden rounded-2xl bg-muted ring-1 ring-foreground/[0.06]").children(
                h.img
                  .attrs({
                    src: entryImageUrl(chosenEntry, isSeries, "full"),
                    alt: entryLabelText(chosenEntry, isSeries),
                  })
                  .class("aspect-[4/3] w-full object-contain"),
              ),
              h.p.class("text-sm text-pretty text-muted-foreground").children(lockedText),
            )
          : h.div
              .class("flex flex-col gap-1.5 text-sm text-muted-foreground")
              .children(
                h.span(
                  ballot.rules.method === "rating"
                    ? m.vote_submit_confirm_rated({ voted: progress.voted, total: progress.target })
                    : m.vote_submit_confirm_picked({ voted: progress.voted, max: ballot.rules.max_votes }),
                ),
                ballot.rules.method === "rating" && progress.remaining > 0
                  ? h.span(m.vote_submit_confirm_remaining({ remaining: progress.remaining }))
                  : null,
                ballot.rules.favorite
                  ? h.span(
                      progress.favoriteEntry
                        ? m.vote_submit_confirm_favorite({ entry: m.vote_entry({ n: progress.favoriteEntry.number }) })
                        : m.vote_submit_confirm_no_favorite(),
                    )
                  : null,
                h.span(lockedText),
              ),
        FormError(h, formattedError),
        h.div.class("grid grid-cols-2 gap-3").children(
          h.button
            .attr("type", "button")
            .attr("data-slot", "drawer-close")
            .disabled(submitting)
            .class("h-12 rounded-full bg-transparent text-base")
            .on("click", opts.onOpenChange(false))
            .children(m.live_cancel()),
          UiButton(h, {
            variant: "solid",
            "data-agent-confirm": lockedText,
            pending: submitting,
            class: "h-12 rounded-full text-base",
            onClick: opts.onConfirm,
            children: m.vote_submit_confirm_action(),
          }),
        ),
      ),
    });
  }

  return AlertDialog(h, {
    key: "submit-ballot-alert",
    props: { open },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => (submitting ? undefined : opts.onOpenChange(false)),
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div.style({ display: "contents" }).children(
        dialog.portal(h.div)?.children(
          dialog.backdrop(
            h.div.attr("data-slot", "alert-dialog-backdrop").class("fixed inset-0 z-50 bg-black/55! backdrop-blur-xs"),
          ),
          dialog
            .viewport(h.div.class("fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"))
            .children(
              dialog
                .popup(
                  h.div
                    .attr("data-slot", "alert-dialog-content")
                    .class(
                      "relative flex w-full max-w-md flex-col gap-4 rounded-xl border border-border bg-card p-6 text-foreground focus-visible:outline-none",
                    ),
                )
                .children(
                  h.div
                    .class("flex flex-col gap-1")
                    .children(
                      dialog
                        .title(h.h2.attr("data-slot", "alert-dialog-title").class("text-base font-semibold"))
                        .children(title),
                      subtitle ? h.p.class("text-sm text-muted-foreground").children(subtitle) : null,
                    ),
                  chosenEntry
                    ? h.div.class("flex flex-col gap-3").children(
                        h.div.class("overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/[0.06]").children(
                          h.img
                            .attrs({
                              src: entryImageUrl(chosenEntry, isSeries, "full"),
                              alt: entryLabelText(chosenEntry, isSeries),
                            })
                            .class("aspect-[4/3] w-full object-contain"),
                        ),
                        dialog
                          .description(
                            h.p
                              .attr("data-slot", "alert-dialog-description")
                              .class("text-sm text-pretty text-muted-foreground"),
                          )
                          .children(lockedText),
                      )
                    : dialog
                        .description(
                          h.p
                            .attr("data-slot", "alert-dialog-description")
                            .class("flex flex-col gap-1.5 text-sm text-muted-foreground"),
                        )
                        .children(
                          h.span(
                            ballot.rules.method === "rating"
                              ? m.vote_submit_confirm_rated({ voted: progress.voted, total: progress.target })
                              : m.vote_submit_confirm_picked({ voted: progress.voted, max: ballot.rules.max_votes }),
                          ),
                          ballot.rules.method === "rating" && progress.remaining > 0
                            ? h.span(m.vote_submit_confirm_remaining({ remaining: progress.remaining }))
                            : null,
                          ballot.rules.favorite
                            ? h.span(
                                progress.favoriteEntry
                                  ? m.vote_submit_confirm_favorite({
                                      entry: m.vote_entry({ n: progress.favoriteEntry.number }),
                                    })
                                  : m.vote_submit_confirm_no_favorite(),
                              )
                            : null,
                          h.span(lockedText),
                        ),
                  h.div.class("flex flex-col gap-3").children(
                    FormError(h, formattedError),
                    h.div.class("flex justify-end gap-2").children(
                      dialog
                        .close(h.button.attr("data-slot", "alert-dialog-close").disabled(submitting))
                        .children(m.live_cancel()),
                      UiButton(h, {
                        variant: "solid",
                        pending: submitting,
                        "data-agent-confirm": lockedText,
                        onClick: opts.onConfirm,
                        children: m.vote_submit_confirm_action(),
                      }),
                    ),
                  ),
                ),
            ),
        ),
      ),
  });
};
