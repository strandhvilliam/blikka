import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { ballotProgress, isJuryBallot, isSinglePick } from "./BallotView.logic.ts";
import { BallotStudioDef, BallotStudioEvents, StudioMessage } from "./ballot/BallotStudio.def.ts";
import { StudioGridFragment } from "./ballot/BallotStudioGrid.ts";
import { StudioInspectorFragment } from "./ballot/BallotStudioInspector.ts";
import { StudioBannersFragment, StudioTopBarFragment } from "./ballot/BallotStudioTopBar.ts";

export { BallotStudioEvents, type StateBanner } from "./ballot/BallotStudio.def.ts";

const anyPopoverOpen = (m: {
  readonly picksOpen: boolean;
  readonly noteOpen: boolean;
  readonly shortcutsOpen: boolean;
  readonly topicOpen: boolean;
  readonly switcherOpen: boolean;
}) => m.picksOpen || m.noteOpen || m.shortcutsOpen || m.topicOpen || m.switcherOpen;

export const BallotStudio = BallotStudioDef.make({
  init: () => ({
    picksOpen: false,
    noteOpen: false,
    shortcutsOpen: false,
    topicOpen: false,
    switcherOpen: false,
    gridMetrics: { width: 1360, height: 0, scrollTop: 0 },
  }),
  subscriptions: ({ model, props }) => {
    const current = props.entries[props.activeIndex] ?? null;
    const currentVote = current ? props.detail.votes.find((item) => item.entry_id === current.id) : undefined;

    const canOpenNote =
      props.inspecting && props.showNotes && current !== null && (!props.locked || Boolean(currentVote?.note));

    const popoverOpen = anyPopoverOpen(model);
    const rows: Array<HtmlKeyboard.Shortcut<typeof StudioMessage.Type>> = [];

    if (canOpenNote && (!popoverOpen || model.noteOpen)) {
      rows.push({ key: "n", message: StudioMessage.ToggledNoteShortcut() });
    }

    if (!popoverOpen) {
      rows.push({ key: "g", message: StudioMessage.ToggledGridShortcut() });
    }

    return [rows.length > 0 ? HtmlSubscription.keySequences(rows) : false];
  },
  update: {
    SetPicksOpen: ($, { open }) => {
      const next = { ...$.model, picksOpen: open };

      return $.evolve({ picksOpen: open }).emit(BallotStudioEvents.OverlayOpenChanged({ open: anyPopoverOpen(next) }));
    },
    SetNoteOpen: ($, { open }) => {
      const next = { ...$.model, noteOpen: open };

      return $.evolve({ noteOpen: open }).emit(BallotStudioEvents.OverlayOpenChanged({ open: anyPopoverOpen(next) }));
    },
    SetShortcutsOpen: ($, { open }) => {
      const next = { ...$.model, shortcutsOpen: open };

      return $.evolve({ shortcutsOpen: open }).emit(
        BallotStudioEvents.OverlayOpenChanged({ open: anyPopoverOpen(next) }),
      );
    },
    SetTopicOpen: ($, { open }) => {
      const next = { ...$.model, topicOpen: open };

      return $.evolve({ topicOpen: open }).emit(BallotStudioEvents.OverlayOpenChanged({ open: anyPopoverOpen(next) }));
    },
    SetSwitcherOpen: ($, { open }) => {
      const next = { ...$.model, switcherOpen: open };

      return $.evolve({ switcherOpen: open }).emit(
        BallotStudioEvents.OverlayOpenChanged({ open: anyPopoverOpen(next) }),
      );
    },
    SelectedBallot: ($, { ballot }) =>
      $.evolve({ switcherOpen: false })
        .emit(BallotStudioEvents.OverlayOpenChanged({ open: false }))
        .emit(BallotStudioEvents.SelectBallot({ ballot })),
    ToggledNoteShortcut: ($) => {
      const open = !$.model.noteOpen;
      const next = { ...$.model, noteOpen: open };

      return $.evolve({ noteOpen: open }).emit(BallotStudioEvents.OverlayOpenChanged({ open: anyPopoverOpen(next) }));
    },
    ToggledGridShortcut: ($) => $.emit(BallotStudioEvents.ToggleInspecting({ inspecting: !$.props.inspecting })),
    GridMetricsChanged: ($, { metrics }) => $.evolve({ gridMetrics: metrics }),
    SelectedEntry: ($, { index }) => $.emit(BallotStudioEvents.SelectEntry({ index })),
    ToggledInspecting: ($, { inspecting }) => $.emit(BallotStudioEvents.ToggleInspecting({ inspecting })),
    JumpedToEntry: ($, { entryId }) => {
      const next = { ...$.model, picksOpen: false };

      return $.evolve({ picksOpen: false })
        .emit(BallotStudioEvents.OverlayOpenChanged({ open: anyPopoverOpen(next) }))
        .emit(BallotStudioEvents.JumpToEntry({ entryId }));
    },
    ChangedIndex: ($, { index }) => $.emit(BallotStudioEvents.IndexChanged({ index })),
    ChangedFilter: ($, { filter }) => $.emit(BallotStudioEvents.FilterChanged({ filter })),
    ChangedTopic: ($, { position }) => {
      const next = { ...$.model, topicOpen: false };

      return $.evolve({ topicOpen: false })
        .emit(BallotStudioEvents.OverlayOpenChanged({ open: anyPopoverOpen(next) }))
        .emit(BallotStudioEvents.TopicChanged({ position }));
    },
    ResetFilters: ($) => $.emit(BallotStudioEvents.ResetFilters()),
    OpenedFullscreen: ($) => $.emit(BallotStudioEvents.OpenFullscreen()),
    Voted: ($, { entryId, body }) => $.emit(BallotStudioEvents.Vote({ entryId, body })),
    Unvoted: ($, { entryId }) => $.emit(BallotStudioEvents.Unvote({ entryId })),
    ReorderedVotes: ($, { entryIds }) => $.emit(BallotStudioEvents.ReorderVotes({ entryIds })),
    SetStar: ($, { entryId, stars }) => $.emit(BallotStudioEvents.SetStar({ entryId, stars })),
    ToggledSaved: ($, { entryId }) => $.emit(BallotStudioEvents.ToggleSaved({ entryId })),
    RequestedSubmit: ($) => $.emit(BallotStudioEvents.RequestSubmit()),
    ClickedBackToSummary: ($) => $.emit(BallotStudioEvents.BackToSummary()),
  },
  view: (h, model) => {
    const { detail, entries, activeIndex, inspecting, savedIds: savedIdList, filter, topicPosition } = h.props;
    const { ballot, votes, stars } = detail;

    const state = {
      model,
      isJury: isJuryBallot(ballot),
      isSeries: ballot.target === "series",
      single: isSinglePick(ballot),
      progress: ballotProgress(detail),
      votesById: new Map(votes.map((vote) => [vote.entry_id, vote])),
      starsById: new Map(stars.map((item) => [item.entry_id, item.stars])),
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
