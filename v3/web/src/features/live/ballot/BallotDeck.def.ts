import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import { trustedJson } from "@/api/client.ts";
import type { BallotEntry, BallotFilter, BallotTopic, ballotProgress } from "../BallotView.logic.ts";
import type { VirtualGridMetrics } from "../virtualGrid.ts";
import { DeckStageOutputSchema } from "./BallotDeckStageMount.ts";

export const BallotDeckMessage = UiSchema.TaggedEnum({
  StageEvent: { event: DeckStageOutputSchema },
  RequestedAnimatedStep: { delta: Schema.Literals([-1, 1]) },
  OpenedGrid: {},
  ClosedGrid: {},
  GridMetricsChanged: { metrics: trustedJson<VirtualGridMetrics>() },
  SelectedFromGrid: { index: Schema.Number },
  SetInfoOpen: { open: Schema.Boolean },
  SetNoteOpen: { open: Schema.Boolean },
  ClickedBack: {},
  ChangedFilter: { filter: trustedJson<BallotFilter>() },
  ChangedTopic: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenedFullscreen: {},
  Voted: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvoted: { entryId: Schema.String },
  ToggledSaved: { entryId: Schema.String },
  RequestedSubmit: {},
  RequestedSubmitFromInfo: {},
});

export const BallotDeckEvents = UiSchema.TaggedEnum({
  Back: {},
  IndexChanged: { index: Schema.Number },
  FilterChanged: { filter: trustedJson<BallotFilter>() },
  TopicChanged: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenFullscreen: {},
  Vote: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvote: { entryId: Schema.String },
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
  noteOpen: Schema.Boolean,
  stepSeq: Schema.Number,
  stepDir: Schema.Literals([-1, 0, 1]),
});

export type BallotDeckModel = typeof BallotDeckModel.Type;

export const BallotDeckDef = Html.component({
  name: "BallotDeck",
  props: Schema.Struct({
    detail: trustedJson<BallotDetail>(),
    entries: trustedJson<ReadonlyArray<BallotEntry>>(),
    allEntries: trustedJson<ReadonlyArray<BallotEntry>>(),
    activeIndex: Schema.Number,
    savedIds: Schema.Array(Schema.String),
    topics: trustedJson<ReadonlyArray<BallotTopic>>(),
    filter: trustedJson<BallotFilter>(),
    topicPosition: Schema.NullOr(Schema.Number),
    locked: Schema.Boolean,
    errorMessage: Schema.NullOr(Schema.String),
    stateLabel: Schema.NullOr(Schema.String),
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
  readonly isSeries: boolean;
  readonly single: boolean;
  readonly progress: ReturnType<typeof ballotProgress>;
  readonly current: BallotEntry | null;
  readonly vote: BallotVote | undefined;
  readonly savedIds: ReadonlySet<string>;
};
