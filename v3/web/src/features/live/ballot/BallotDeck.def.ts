import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Ballot, BallotDetail, BallotVote } from "@/api/ballots.ts";
import { trustedJson } from "@/api/client.ts";
import type { BallotEntry, BallotFilter, BallotTopic, ballotProgress } from "../BallotView.logic.ts";
import type { VirtualGridMetrics } from "../virtualGrid.ts";
import { DeckStageOutputSchema } from "./BallotDeckStageMount.ts";
import type { StateBanner } from "./BallotStudio.def.ts";
import type { VoteBody } from "./BallotView.def.ts";

export const BallotDeckMessage = UiSchema.TaggedEnum({
  StageEvent: { event: DeckStageOutputSchema },
  RequestedAnimatedStep: { delta: Schema.Literals([-1, 1]) },
  OpenedGrid: {},
  ClosedGrid: {},
  GridMetricsChanged: { metrics: trustedJson<VirtualGridMetrics>() },
  SelectedFromGrid: { index: Schema.Number },
  SetInfoOpen: { open: Schema.Boolean },
  SetPicksOpen: { open: Schema.Boolean },
  SetNoteOpen: { open: Schema.Boolean },
  SelectedBallot: { ballot: trustedJson<Ballot>() },
  JumpedToEntry: { entryId: Schema.String },
  ClickedBack: {},
  ChangedFilter: { filter: trustedJson<BallotFilter>() },
  ChangedTopic: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenedFullscreen: {},
  Voted: { entryId: Schema.String, body: trustedJson<VoteBody>() },
  Unvoted: { entryId: Schema.String },
  ReorderedVotes: { entryIds: Schema.Array(Schema.String) },
  SetStar: { entryId: Schema.String, stars: Schema.NullOr(Schema.Number) },
  ToggledSaved: { entryId: Schema.String },
  RequestedSubmit: {},
  RequestedSubmitFromInfo: {},
  RequestedSubmitFromPicks: {},
});

export const BallotDeckEvents = UiSchema.TaggedEnum({
  Back: {},
  SelectBallot: { ballot: trustedJson<Ballot>() },
  OverlayOpenChanged: { open: Schema.Boolean },
  IndexChanged: { index: Schema.Number },
  JumpToEntry: { entryId: Schema.String },
  FilterChanged: { filter: trustedJson<BallotFilter>() },
  TopicChanged: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenFullscreen: {},
  Vote: { entryId: Schema.String, body: trustedJson<VoteBody>() },
  Unvote: { entryId: Schema.String },
  ReorderVotes: { entryIds: Schema.Array(Schema.String) },
  SetStar: { entryId: Schema.String, stars: Schema.NullOr(Schema.Number) },
  ToggleSaved: { entryId: Schema.String },
  RequestSubmit: {},
});

export const BallotDeckModel = Schema.Struct({
  chromeVisible: Schema.Boolean,
  gridOpen: Schema.Boolean,
  gridMounted: Schema.Boolean,
  gridMetrics: trustedJson<VirtualGridMetrics>(),
  gridScrollSeq: Schema.Number,
  infoOpen: Schema.Boolean,
  picksOpen: Schema.Boolean,
  noteOpen: Schema.Boolean,
  stepSeq: Schema.Number,
  stepDir: Schema.Literals([-1, 0, 1]),
});

export type BallotDeckModel = typeof BallotDeckModel.Type;

export const BallotDeckDef = Html.component({
  name: "BallotDeck",
  props: Schema.Struct({
    detail: trustedJson<BallotDetail>(),
    ballots: Schema.optional(trustedJson<ReadonlyArray<Ballot>>()),
    backHref: Schema.optional(Schema.String),
    backLabel: Schema.optional(Schema.String),
    entries: trustedJson<ReadonlyArray<BallotEntry>>(),
    allEntries: trustedJson<ReadonlyArray<BallotEntry>>(),
    activeIndex: Schema.Number,
    savedIds: Schema.Array(Schema.String),
    topics: trustedJson<ReadonlyArray<BallotTopic>>(),
    filter: trustedJson<BallotFilter>(),
    topicPosition: Schema.NullOr(Schema.Number),
    locked: Schema.Boolean,
    errorMessage: Schema.NullOr(Schema.String),
    stateBanner: Schema.NullOr(trustedJson<StateBanner>()),
    rulesLabel: Schema.String,
    deadlineText: Schema.NullOr(Schema.String),
    showNotes: Schema.Boolean,
    hasBack: Schema.Boolean,
  }),
  model: BallotDeckModel,
  message: BallotDeckMessage,
  events: BallotDeckEvents,
});

export type DeckSheetsContext = {
  readonly model: BallotDeckModel;
  readonly isJury: boolean;
  readonly isSeries: boolean;
  readonly single: boolean;
  readonly progress: ReturnType<typeof ballotProgress>;
  readonly current: BallotEntry | null;
  readonly vote: BallotVote | undefined;
  readonly savedIds: ReadonlySet<string>;
};
