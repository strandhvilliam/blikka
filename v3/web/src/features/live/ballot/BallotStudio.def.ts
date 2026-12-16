import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import { trustedJson } from "@/api/client.ts";
import type { RoundRules } from "@/api/rounds.ts";
import {
  type BallotEntry,
  type BallotFilter,
  type BallotTopic,
  ballotProgress,
  prefetchEntry,
} from "../BallotView.logic.ts";
import type { VirtualGridMetrics } from "../virtualGrid.ts";

export const darkPopoverSurface =
  "rounded-2xl! border! border-white/12! bg-[#1a1a18]/98! text-white! shadow-[0_18px_48px_-14px_rgb(0_0_0/0.75)]! backdrop-blur-xl!";

export const StudioFilmstripMount = Mount.make(
  "BallotStudioFilmstrip",
  {
    args: {
      activeIndex: Schema.Number,
      entries: trustedJson<ReadonlyArray<BallotEntry>>(),
      isSeries: Schema.Boolean,
    },
  },
  (container: HTMLElement, initialArgs, changes) => {
    const sync = (activeIndex: number, entries: ReadonlyArray<BallotEntry>, isSeries: boolean) => {
      for (const offset of [1, -1, 2]) {
        const entry = entries[activeIndex + offset];

        if (entry) {
          prefetchEntry(entry, isSeries);
        }
      }

      const activeEl = container.querySelector<HTMLElement>("[data-active-thumb='true']");

      activeEl?.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" });
    };

    sync(initialArgs.activeIndex, initialArgs.entries, initialArgs.isSeries);

    return Stream.runForEach(changes, ({ activeIndex, entries, isSeries }) =>
      Effect.sync(() => sync(activeIndex, entries, isSeries)),
    ).pipe(Effect.as(Component.noop));
  },
);

export const StudioMessage = UiSchema.TaggedEnum({
  SetPicksOpen: { open: Schema.Boolean },
  SetNoteOpen: { open: Schema.Boolean },
  SetShortcutsOpen: { open: Schema.Boolean },
  SetTopicOpen: { open: Schema.Boolean },
  ToggledNoteShortcut: {},
  ToggledGridShortcut: {},
  GridMetricsChanged: { metrics: trustedJson<VirtualGridMetrics>() },
  SelectedEntry: { index: Schema.Number },
  ToggledInspecting: { inspecting: Schema.Boolean },
  JumpedToEntry: { entryId: Schema.String },
  ChangedIndex: { index: Schema.Number },
  ChangedFilter: { filter: trustedJson<BallotFilter>() },
  ChangedTopic: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenedFullscreen: {},
  Voted: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvoted: { entryId: Schema.String },
  ToggledSaved: { entryId: Schema.String },
  RequestedSubmit: {},
  ClickedBackToSummary: {},
});

export const BallotStudioEvents = UiSchema.TaggedEnum({
  SelectEntry: { index: Schema.Number },
  ToggleInspecting: { inspecting: Schema.Boolean },
  JumpToEntry: { entryId: Schema.String },
  IndexChanged: { index: Schema.Number },
  FilterChanged: { filter: trustedJson<BallotFilter>() },
  TopicChanged: { position: Schema.NullOr(Schema.Number) },
  ResetFilters: {},
  OpenFullscreen: {},
  Vote: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvote: { entryId: Schema.String },
  ToggleSaved: { entryId: Schema.String },
  RequestSubmit: {},
  BackToSummary: {},
});

export type StateBanner = {
  readonly tone: "leaf" | "muted";
  readonly title: string;
  readonly body: string;
};

export const BallotStudioModel = Schema.Struct({
  picksOpen: Schema.Boolean,
  noteOpen: Schema.Boolean,
  shortcutsOpen: Schema.Boolean,
  topicOpen: Schema.Boolean,
  gridMetrics: trustedJson<VirtualGridMetrics>(),
});

export type BallotStudioModel = typeof BallotStudioModel.Type;

export const BallotStudioDef = Html.component({
  name: "BallotStudio",
  props: Schema.Struct({
    detail: trustedJson<BallotDetail>(),
    entries: trustedJson<ReadonlyArray<BallotEntry>>(),
    allEntries: trustedJson<ReadonlyArray<BallotEntry>>(),
    activeIndex: Schema.Number,
    inspecting: Schema.Boolean,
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
    submitting: Schema.Boolean,
    hasBackToSummary: Schema.Boolean,
  }),
  model: BallotStudioModel,
  message: StudioMessage,
  events: BallotStudioEvents,
});

export type StudioViewState = {
  readonly model: BallotStudioModel;
  readonly rules: RoundRules;
  readonly isSeries: boolean;
  readonly single: boolean;
  readonly progress: ReturnType<typeof ballotProgress>;
  readonly votesById: ReadonlyMap<string, BallotVote>;
  readonly savedIds: ReadonlySet<string>;
  readonly current: BallotEntry | null;
  readonly hasPrev: boolean;
  readonly hasNext: boolean;
  readonly hasActiveFilter: boolean;
};
