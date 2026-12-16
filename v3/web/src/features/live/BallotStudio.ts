import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { ballotProgress, isSinglePick } from "./BallotView.logic.ts";
import { BallotStudioDef, BallotStudioEvents, StudioMessage } from "./ballot/BallotStudio.def.ts";
import { StudioGridFragment } from "./ballot/BallotStudioGrid.ts";
import { StudioInspectorFragment } from "./ballot/BallotStudioInspector.ts";
import { StudioBannersFragment, StudioTopBarFragment } from "./ballot/BallotStudioTopBar.ts";

export { BallotStudioEvents, type StateBanner } from "./ballot/BallotStudio.def.ts";

export const BallotStudio = BallotStudioDef.make({
  init: () => ({
    picksOpen: false,
    noteOpen: false,
    shortcutsOpen: false,
    topicOpen: false,
    gridMetrics: { width: 1360, height: 0, scrollTop: 0 },
  }),
  subscriptions: ({ model, props }) => {
    const current = props.entries[props.activeIndex] ?? null;
    const rows: Array<HtmlKeyboard.Shortcut<typeof StudioMessage.Type>> = [];

    if (props.inspecting && props.showNotes && current !== null) {
      rows.push({ key: "n", message: StudioMessage.ToggledNoteShortcut() });
    }

    if (!model.picksOpen && !model.noteOpen && !model.shortcutsOpen && !model.topicOpen) {
      rows.push({ key: "g", message: StudioMessage.ToggledGridShortcut() });
    }

    return [rows.length > 0 ? HtmlSubscription.keySequences(rows) : false];
  },
  update: {
    SetPicksOpen: ($, { open }) => $.evolve({ picksOpen: open }),
    SetNoteOpen: ($, { open }) => $.evolve({ noteOpen: open }),
    SetShortcutsOpen: ($, { open }) => $.evolve({ shortcutsOpen: open }),
    SetTopicOpen: ($, { open }) => $.evolve({ topicOpen: open }),
    ToggledNoteShortcut: ($) => $.evolve({ noteOpen: !$.model.noteOpen }),
    ToggledGridShortcut: ($) => $.emit(BallotStudioEvents.ToggleInspecting({ inspecting: !$.props.inspecting })),
    GridMetricsChanged: ($, { metrics }) => $.evolve({ gridMetrics: metrics }),
    SelectedEntry: ($, { index }) => $.emit(BallotStudioEvents.SelectEntry({ index })),
    ToggledInspecting: ($, { inspecting }) => $.emit(BallotStudioEvents.ToggleInspecting({ inspecting })),
    JumpedToEntry: ($, { entryId }) => $.evolve({ picksOpen: false }).emit(BallotStudioEvents.JumpToEntry({ entryId })),
    ChangedIndex: ($, { index }) => $.emit(BallotStudioEvents.IndexChanged({ index })),
    ChangedFilter: ($, { filter }) => $.emit(BallotStudioEvents.FilterChanged({ filter })),
    ChangedTopic: ($, { position }) =>
      $.evolve({ topicOpen: false }).emit(BallotStudioEvents.TopicChanged({ position })),
    ResetFilters: ($) => $.emit(BallotStudioEvents.ResetFilters()),
    OpenedFullscreen: ($) => $.emit(BallotStudioEvents.OpenFullscreen()),
    Voted: ($, { entryId, body }) => $.emit(BallotStudioEvents.Vote({ entryId, body })),
    Unvoted: ($, { entryId }) => $.emit(BallotStudioEvents.Unvote({ entryId })),
    ToggledSaved: ($, { entryId }) => $.emit(BallotStudioEvents.ToggleSaved({ entryId })),
    RequestedSubmit: ($) => $.emit(BallotStudioEvents.RequestSubmit()),
    ClickedBackToSummary: ($) => $.emit(BallotStudioEvents.BackToSummary()),
  },
  view: (h, model) => {
    const { detail, entries, activeIndex, inspecting, savedIds: savedIdList, filter, topicPosition } = h.props;
    const { ballot, votes } = detail;
    const { rules } = ballot;

    const state = {
      model,
      rules,
      isSeries: ballot.target === "series",
      single: isSinglePick(rules),
      progress: ballotProgress(detail),
      votesById: new Map(votes.map((vote) => [vote.entry_id, vote])),
      savedIds: new Set(savedIdList),
      current: entries[activeIndex] ?? null,
      hasPrev: activeIndex > 0,
      hasNext: activeIndex < entries.length - 1,
      hasActiveFilter: filter.kind !== "all" || topicPosition !== null,
    };

    return h.div
      .class("fixed inset-0 z-10 flex h-dvh w-full flex-col overflow-hidden bg-[#111110] text-[#f3f0e8]")
      .children(
        StudioTopBarFragment(h, state),
        ...StudioBannersFragment(h),
        inspecting ? StudioInspectorFragment(h, state) : StudioGridFragment(h, state),
      );
  },
});
