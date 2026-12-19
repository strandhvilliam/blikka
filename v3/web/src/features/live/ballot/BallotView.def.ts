import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import type { Ballot, BallotDetail } from "@/api/ballots.ts";
import type { Caller } from "@/api/caller.ts";
import { ApiError, trustedJson } from "@/api/client.ts";
import { dateLocales } from "@/lib/locale.ts";
import { NowShared } from "@/lib/now.ts";
import { ballotSliceLabel } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import {
  type BallotEntry,
  type BallotFilter,
  ballotProgress,
  clampIndex,
  filterEntries,
  parseSavedIds,
  readSavedRaw,
  writeSavedIds,
} from "../BallotView.logic.ts";

export type VoteBody = { favorite?: boolean; note?: string | null };

export const ballotDisplayTitle = (ballot: Ballot, allBallots?: ReadonlyArray<Ballot>): string =>
  ballotSliceLabel(ballot, ballot.voters === "jury" ? m.vote_judging_title() : m.vote_title(), {
    allBallots,
    formatRound: (n) => m.vote_round_number({ n }),
  });

export const voteErrorMessages = (detail?: BallotDetail) => {
  const progress = detail ? ballotProgress(detail) : null;

  return {
    VoteLimitReached: m.vote_error_limit(),
    BallotIncomplete: progress?.needsFavorite
      ? m.vote_error_favorite_required()
      : m.vote_error_incomplete({ required: progress?.target ?? 1 }),
    RoundNotOpen: m.vote_error_closed(),
    BallotSubmitted: m.vote_error_submitted(),
  };
};

export const rulesText = (ballot: Pick<Ballot, "shortlist_size" | "ranking">) => {
  if (ballot.shortlist_size === 1) {
    return m.vote_rules_pick_one();
  }

  if (ballot.ranking === "ranked") {
    return m.vote_rules_rank({ max: ballot.shortlist_size });
  }

  const base = m.vote_rules_pick_many({ max: ballot.shortlist_size });

  return ballot.ranking === "favorite" ? `${base}${m.vote_rules_plus_favorite()}` : base;
};

export const formatDeadline = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat(dateLocales[getLocale()], {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));

export const LoadSavedRawMount = Mount.make(
  "BallotLoadSavedRaw",
  { args: { ballotId: Schema.String } },
  (_el: HTMLElement, { ballotId }) => Effect.sync(() => readSavedRaw(ballotId)),
);

export const WriteSavedIdsCommand = Command.make(
  "BallotWriteSavedIds",
  { args: { ballotId: Schema.String, ids: Schema.Array(Schema.String) } },
  ({ ballotId, ids }) =>
    Effect.sync(() => {
      writeSavedIds(ballotId, new Set(ids));

      return Component.noop;
    }),
);

export const BallotViewMessage = UiSchema.TaggedEnum({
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
  SetOverlayOpen: { open: Schema.Boolean },
  RequestSubmitFromLightbox: {},
  SetConfirmOpen: { open: Schema.Boolean },
  SetReviewing: { reviewing: Schema.Boolean },
  Vote: { entryId: Schema.String, body: trustedJson<VoteBody>() },
  Unvote: { entryId: Schema.String },
  ReorderVotes: { entryIds: Schema.Array(Schema.String) },
  SetStar: { entryId: Schema.String, stars: Schema.NullOr(Schema.Number) },
  ToggleSaved: { entryId: Schema.String },
  StarKeyPressed: { stars: Schema.NullOr(Schema.Number) },
  StepStarKey: { delta: Schema.Literals([-1, 1]) },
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

export const BallotViewModel = Schema.Struct({
  isDesktop: Schema.NullOr(Schema.Boolean),
  inspecting: Schema.Boolean,
  filter: trustedJson<BallotFilter>(),
  topicPosition: Schema.NullOr(Schema.Number),
  rawIndex: Schema.Number,
  fullscreen: Schema.Boolean,
  overlayOpen: Schema.Boolean,
  confirmOpen: Schema.Boolean,
  reviewing: Schema.Boolean,
  savedRaw: Schema.String,
  savedOverrides: Schema.NullOr(Schema.Array(Schema.String)),
  mutationError: Schema.NullOr(trustedJson<ApiError>()),
  submitError: Schema.NullOr(trustedJson<ApiError>()),
  submittingSingle: Schema.Boolean,
});

export const BallotViewDef = Html.component({
  name: "BallotView",
  props: Schema.Struct({
    caller: trustedJson<Caller>(),
    detail: trustedJson<BallotDetail>(),
    ballots: Schema.optional(trustedJson<ReadonlyArray<Ballot>>()),
    backHref: Schema.optional(Schema.String),
    backLabel: Schema.optional(Schema.String),
    showNotes: Schema.optional(Schema.Boolean),
    nextBallot: Schema.optional(Schema.NullOr(trustedJson<Ballot>())),
    hasNextBallotHandler: Schema.optional(Schema.Boolean),
    hasOpenPortalHandler: Schema.optional(Schema.Boolean),
  }),
  model: BallotViewModel,
  message: BallotViewMessage,
  events: BallotViewEvents,
  reads: { now: NowShared },
});

export const getSavedSet = (
  detail: BallotDetail,
  model: { readonly savedRaw: string; readonly savedOverrides: ReadonlyArray<string> | null },
): Set<string> =>
  model.savedOverrides !== null ? new Set(model.savedOverrides) : parseSavedIds(model.savedRaw, detail.entries);

export const getStarsMap = (detail: BallotDetail): Map<string, number> =>
  new Map(detail.stars.map((item) => [item.entry_id, item.stars]));

export const getVisibleEntries = (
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
  const starsById = getStarsMap(detail);
  const savedIds = getSavedSet(detail, model);

  return filterEntries(
    detail.entries,
    votesById,
    starsById,
    savedIds,
    model.filter,
    isSeries ? null : model.topicPosition,
    detail.ballot.ranking,
  );
};

export const getActiveEntry = (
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
