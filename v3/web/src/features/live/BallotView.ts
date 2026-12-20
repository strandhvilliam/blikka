import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as Mount from "effect/ui/Mount";
import { SubmitBallot } from "@/api/ballots.ts";
import { errorText } from "@/api/client.ts";
import { roundState } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { BallotDeck } from "./BallotDeck.ts";
import { BallotFinished } from "./BallotFinished.ts";
import { BallotLightbox } from "./BallotLightbox.ts";
import { BallotStudio } from "./BallotStudio.ts";
import {
  clampIndex,
  distinctTopics,
  filterEntries,
  isJuryBallot,
  isSinglePick,
  parseSavedIds,
  shouldUseDeck,
} from "./BallotView.logic.ts";
import {
  ballotDisplayTitle,
  BallotViewDef,
  BallotViewEvents,
  BallotViewMessage,
  formatDeadline,
  getSavedSet,
  getStarsMap,
  getVisibleEntries,
  LoadSavedRawMount,
  rulesText,
  voteErrorMessages,
} from "./ballot/BallotView.def.ts";
import {
  handleConfirmedSubmit,
  handleFavoriteKeyPressed,
  handlePickKeyPressed,
  handleReorderVotes,
  handleSaveKeyPressed,
  handleSetStar,
  handleSinglePickUnvoted,
  handleSinglePickVoted,
  handleStarKeyPressed,
  handleStepStarKey,
  handleToggleSaved,
  handleUnvote,
  handleVote,
} from "./ballot/BallotView.update.ts";
import { BallotDarkroomShell, SubmitBallotDialog, ViewfinderNotice } from "./ballot/BallotViewChrome.ts";

export { BallotViewEvents } from "./ballot/BallotView.def.ts";

export const BallotView = BallotViewDef.make({
  init: () => ({
    isDesktop: null,
    inspecting: true,
    filter: { kind: "all" },
    topicPosition: null,
    rawIndex: 0,
    fullscreen: false,
    overlayOpen: false,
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
    const isJury = isJuryBallot(ballot);
    const isSeries = ballot.target === "series";
    const now = new Date();
    const state = roundState(ballot, now);
    const locked = state !== "Open" || ballot.submitted_at !== null;
    const single = isSinglePick(ballot);
    const showFinished = ballot.submitted_at !== null && (single || !model.reviewing);
    const immersive = model.isDesktop !== null && shouldUseDeck(model.isDesktop);
    const votesById = new Map(votes.map((item) => [item.entry_id, item]));
    const starsById = getStarsMap(props.detail);

    const savedIds =
      model.savedOverrides !== null ? new Set(model.savedOverrides) : parseSavedIds(model.savedRaw, entries);

    const visibleEntries = filterEntries(
      entries,
      votesById,
      starsById,
      savedIds,
      model.filter,
      isSeries ? null : model.topicPosition,
      ballot.ranking,
    );

    const activeIndex = clampIndex(model.rawIndex, visibleEntries.length);
    const activeEntry = visibleEntries[activeIndex] ?? null;
    const canBrowse = entries.length > 0 && state !== "Draft" && !showFinished;

    const shortcutsLive =
      canBrowse &&
      !model.fullscreen &&
      !model.overlayOpen &&
      !model.confirmOpen &&
      visibleEntries.length > 0 &&
      model.isDesktop !== null &&
      (immersive || model.inspecting);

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
        if (isJury) {
          for (const stars of [1, 2, 3, 4, 5]) {
            rows.push({ key: String(stars), message: BallotViewMessage.StarKeyPressed({ stars }) });
          }

          rows.push(
            { key: "0", message: BallotViewMessage.StarKeyPressed({ stars: null }) },
            { key: "Backspace", message: BallotViewMessage.StarKeyPressed({ stars: null }) },
            { key: "[", message: BallotViewMessage.StepStarKey({ delta: -1 }) },
            { key: "]", message: BallotViewMessage.StepStarKey({ delta: 1 }) },
          );
        } else {
          rows.push({ key: "b", message: BallotViewMessage.SaveKeyPressed() });
        }

        if (!single) {
          rows.push({ key: "s", message: BallotViewMessage.PickKeyPressed() });
        }

        if (ballot.ranking === "favorite") {
          rows.push({ key: "w", message: BallotViewMessage.FavoriteKeyPressed() });
        }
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
    SetOverlayOpen: ($, { open }) => $.evolve({ overlayOpen: open }),
    RequestSubmitFromLightbox: ($) =>
      $.evolve({ fullscreen: false, confirmOpen: true, mutationError: null, submitError: null }),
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
    Vote: handleVote,
    Unvote: handleUnvote,
    ReorderVotes: handleReorderVotes,
    SetStar: handleSetStar,
    ToggleSaved: handleToggleSaved,
    SaveKeyPressed: handleSaveKeyPressed,
    StarKeyPressed: handleStarKeyPressed,
    StepStarKey: handleStepStarKey,
    PickKeyPressed: handlePickKeyPressed,
    FavoriteKeyPressed: handleFavoriteKeyPressed,
    MutationSucceeded: ($) => $.evolve({ mutationError: null }),
    MutationFailed: ($, { error }) => $.evolve({ mutationError: error }),
    ConfirmedSubmit: handleConfirmedSubmit,
    SinglePickUnvoted: handleSinglePickUnvoted,
    SinglePickVoted: handleSinglePickVoted,
    SubmitSucceeded: ($) => $.evolve({ confirmOpen: false, submitError: null, submittingSingle: false }),
    SubmitFailed: ($, { error }) => $.evolve({ submitError: error, submittingSingle: false }),
    ClickedNextBallot: ($, { ballot }) => $.emit(BallotViewEvents.NextBallot({ ballot })),
    ClickedOpenPortal: ($) => $.emit(BallotViewEvents.OpenPortal()),
  },
  view: (h, model) => {
    const { detail, ballots, backHref, backLabel, nextBallot, hasNextBallotHandler, hasOpenPortalHandler } = h.props;
    const showNotes = h.props.showNotes ?? true;
    const { ballot, entries, votes, stars } = detail;
    const isJury = isJuryBallot(ballot);
    const isSeries = ballot.target === "series";
    const now = new Date(h.reads.now);
    const state = roundState(ballot, now);
    const locked = state !== "Open" || ballot.submitted_at !== null;
    const savedIds = getSavedSet(detail, model);
    const single = isSinglePick(ballot);
    const showFinished = ballot.submitted_at !== null && (single || !model.reviewing);
    const votesById = new Map(votes.map((item) => [item.entry_id, item]));
    const starsById = getStarsMap(detail);
    const topics = isSeries ? [] : distinctTopics(entries);
    const roundTitle = ballotDisplayTitle(ballot);

    const visibleEntries = filterEntries(
      entries,
      votesById,
      starsById,
      savedIds,
      model.filter,
      isSeries ? null : model.topicPosition,
      ballot.ranking,
    );

    const activeIndex = clampIndex(model.rawIndex, visibleEntries.length);
    const activeEntry = visibleEntries[activeIndex] ?? null;

    const deadlineText =
      ballot.closes_at && state === "Open" ? formatDeadline(ballot.closes_at, ballot.time_zone) : null;

    const rulesLabel = rulesText(ballot);

    const stateBanner =
      state === "Open" && ballot.submitted_at !== null
        ? { tone: "leaf" as const, title: m.vote_submitted_title(), body: m.vote_submitted_body() }
        : state === "Closed"
          ? { tone: "muted" as const, title: m.vote_closed_title(), body: m.vote_closed_body() }
          : null;

    if (ballot.ineligible_reason === "finalist" || state === "Draft" || entries.length === 0) {
      const notice =
        ballot.ineligible_reason === "finalist"
          ? { title: m.vote_finalist_sitout_title(), body: m.vote_finalist_sitout_body() }
          : state === "Draft"
            ? { title: m.vote_draft_title(), body: m.vote_draft_body() }
            : { title: roundTitle, body: m.vote_empty() };

      return h.div
        .class("flex flex-1 flex-col gap-4")
        .children(
          h.header
            .class("rounded-2xl bg-card p-5 ring-1 ring-foreground/[0.06] [corner-shape:squircle]")
            .children(
              h.p.class("text-xs font-medium text-muted-foreground").children(ballot.competition_name),
              h.h1.class("mt-1 text-xl font-semibold tracking-tight sm:text-2xl").children(roundTitle),
              h.p.class("mt-0.5 text-sm text-muted-foreground").children(rulesLabel),
            ),
          ViewfinderNotice(h, notice),
        );
    }

    if (showFinished) {
      return BallotFinished(h, {
        detail,
        allBallots: ballots,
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
        .children(BallotDarkroomShell(h, { ballot, allBallots: ballots, firstEntry: entries[0] ?? null }));
    }

    const savedIdList = [...savedIds];
    const immersive = shouldUseDeck(model.isDesktop);
    const activeError = model.mutationError ?? model.submitError;
    const errorMessage = activeError ? errorText(activeError, voteErrorMessages(detail), m.vote_error_failed()) : null;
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
                ballots,
                backHref,
                backLabel,
                entries: visibleEntries,
                allEntries: entries,
                activeIndex,
                savedIds: savedIdList,
                topics,
                filter: model.filter,
                topicPosition: model.topicPosition,
                locked,
                errorMessage,
                stateBanner,
                rulesLabel,
                deadlineText,
                showNotes: showNotes && !single,
                hasBack: ballot.submitted_at !== null,
              },
              onEmit: {
                Back: () => BallotViewMessage.SetReviewing({ reviewing: false }),
                SelectBallot: ({ ballot: next }) => BallotViewMessage.ClickedNextBallot({ ballot: next }),
                OverlayOpenChanged: ({ open }) => BallotViewMessage.SetOverlayOpen({ open }),
                IndexChanged: ({ index }) => BallotViewMessage.SetIndex({ index }),
                JumpToEntry: ({ entryId }) => BallotViewMessage.JumpToEntry({ entryId }),
                FilterChanged: ({ filter }) => BallotViewMessage.SetFilter({ filter }),
                TopicChanged: ({ position }) => BallotViewMessage.SetTopic({ position }),
                ResetFilters: () => BallotViewMessage.ResetFilters(),
                OpenFullscreen: () => BallotViewMessage.SetFullscreen({ open: true }),
                Vote: ({ entryId, body }) => BallotViewMessage.Vote({ entryId, body }),
                Unvote: ({ entryId }) => BallotViewMessage.Unvote({ entryId }),
                ReorderVotes: ({ entryIds }) => BallotViewMessage.ReorderVotes({ entryIds }),
                SetStar: ({ entryId, stars: nextStars }) => BallotViewMessage.SetStar({ entryId, stars: nextStars }),
                ToggleSaved: ({ entryId }) => BallotViewMessage.ToggleSaved({ entryId }),
                RequestSubmit: () => BallotViewMessage.SetConfirmOpen({ open: true }),
              },
            })
          : BallotStudio(h, {
              key: `studio-${ballot.id}`,
              props: {
                detail,
                ballots,
                backHref,
                backLabel,
                entries: visibleEntries,
                allEntries: entries,
                activeIndex,
                inspecting: model.inspecting,
                savedIds: savedIdList,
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
                SelectBallot: ({ ballot: next }) => BallotViewMessage.ClickedNextBallot({ ballot: next }),
                OverlayOpenChanged: ({ open }) => BallotViewMessage.SetOverlayOpen({ open }),
                ToggleInspecting: ({ inspecting }) => BallotViewMessage.SetInspecting({ inspecting }),
                JumpToEntry: ({ entryId }) => BallotViewMessage.JumpToEntry({ entryId }),
                IndexChanged: ({ index }) => BallotViewMessage.SetIndex({ index }),
                FilterChanged: ({ filter }) => BallotViewMessage.SetFilter({ filter }),
                TopicChanged: ({ position }) => BallotViewMessage.SetTopic({ position }),
                ResetFilters: () => BallotViewMessage.ResetFilters(),
                OpenFullscreen: () => BallotViewMessage.SetFullscreen({ open: true }),
                Vote: ({ entryId, body }) => BallotViewMessage.Vote({ entryId, body }),
                Unvote: ({ entryId }) => BallotViewMessage.Unvote({ entryId }),
                ReorderVotes: ({ entryIds }) => BallotViewMessage.ReorderVotes({ entryIds }),
                SetStar: ({ entryId, stars: nextStars }) => BallotViewMessage.SetStar({ entryId, stars: nextStars }),
                ToggleSaved: ({ entryId }) => BallotViewMessage.ToggleSaved({ entryId }),
                RequestSubmit: () => BallotViewMessage.SetConfirmOpen({ open: true }),
                BackToSummary: () => BallotViewMessage.SetReviewing({ reviewing: false }),
              },
            }),
        BallotLightbox(h, {
          key: `lightbox-${ballot.id}`,
          props: {
            open: model.fullscreen,
            isJury,
            isSeries,
            entries: visibleEntries,
            activeIndex,
            shortlistSize: ballot.shortlist_size,
            ranking: ballot.ranking,
            votes,
            stars,
            savedIds: savedIdList,
            locked,
            errorMessage,
          },
          onEmit: {
            IndexChanged: ({ index }) => BallotViewMessage.SetIndex({ index }),
            Close: () => BallotViewMessage.SetFullscreen({ open: false }),
            Vote: ({ entryId, body }) => BallotViewMessage.Vote({ entryId, body }),
            Unvote: ({ entryId }) => BallotViewMessage.Unvote({ entryId }),
            SetStar: ({ entryId, stars: nextStars }) => BallotViewMessage.SetStar({ entryId, stars: nextStars }),
            ToggleSaved: ({ entryId }) => BallotViewMessage.ToggleSaved({ entryId }),
            RequestSubmit: () => BallotViewMessage.RequestSubmitFromLightbox(),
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
