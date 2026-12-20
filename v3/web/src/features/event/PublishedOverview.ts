import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import {
  type Competition,
  type CompetitionOverview,
  PublishCompetition,
  UpdateCompetition,
} from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { ParticipantList, Submission } from "@/api/participants.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { UiSegmentedControl } from "@/components/ui/kit.ts";
import { CopyText, toastError, toastSuccess } from "@/components/ui/toast.ts";
import { deriveEventProfile, type OverviewLayout } from "@/lib/eventProfile.ts";
import { NowShared } from "@/lib/now.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { OverviewIslands, type StatsViewMode } from "./OverviewIslands.ts";
import {
  applyPhasePreviewToMarathon,
  applyPhasePreviewToRoom,
  buildReadinessChecks,
  deriveClockReadout,
  deriveOverviewPhase,
  enrichClassRows,
  type OverviewPhase,
  type OverviewPhaseOverride,
} from "./OverviewIslands.logic.ts";
import { type MockRoomPhoto, mockMarathonSnapshot } from "./overviewMock.ts";
import { topicsSummaryLabel } from "./OverviewShared.ts";
import { buildMarathonOverviewModel, buildRoomOverviewModel, type OverviewDataSource } from "./OverviewSheets.logic.ts";
import { summarizeOverview, type WindowState } from "./PublishedOverview.logic.ts";

const browserOrigin = () => globalThis.location?.origin ?? "";

const ResetSlugCopiedTimer = Command.make("event/ResetOverviewSlugCopied", { mode: "switch" }, () =>
  Effect.sleep("1500 millis"),
);

const ConfirmKindSchema = Schema.Literals(["open-early", "close-event", "reopen-event", "start-voting", "stop-voting"]);

type ConfirmKind = typeof ConfirmKindSchema.Type;

const OverviewLayoutSchema = Schema.Literals(["room", "operations"]);

const OverviewDataSourceSchema = Schema.Literals(["live", "sample"]);

const OverviewPhaseOverrideSchema = Schema.Literals(["auto", "draft", "upcoming", "live", "closed"]);

const StatsViewModeSchema = Schema.Literals(["summary", "pace"]);

const MockRoomPhotoSchema = Schema.Struct({
  id: Schema.String,
  participantName: Schema.String,
  reference: Schema.String,
  thumbUrl: Schema.String,
  fullUrl: Schema.String,
  camera: Schema.String,
  settings: Schema.String,
  timeAgo: Schema.String,
});

const PublishedOverviewMessage = UiSchema.TaggedEnum({
  SetLayoutOverride: { layout: OverviewLayoutSchema },
  SetDataSourceOverride: { source: OverviewDataSourceSchema },
  SetPhaseOverride: { phase: OverviewPhaseOverrideSchema },
  SetStatsView: { view: StatsViewModeSchema },
  SetQrOpen: { open: Schema.Boolean },
  SetScheduleOpen: { open: Schema.Boolean },
  SetHidePreviews: { hide: Schema.Boolean },
  SelectedPhoto: { photo: Schema.NullOr(MockRoomPhotoSchema) },
  ClickedCopySlug: {},
  FinishedCopySlug: { ok: Schema.Boolean },
  ResetCopiedSlug: {},
  ClickedPublish: {},
  SucceededPublish: {},
  FailedPublish: { message: Schema.String },
  ClickedOpenSubmissions: {},
  RequestedConfirm: { kind: ConfirmKindSchema },
  ClosedConfirm: {},
  ConfirmedAction: {},
  SucceededInlineUpdate: { toast: Schema.String },
  FailedInlineUpdate: { toast: Schema.String },
  SucceededConfirmUpdate: { toast: Schema.String },
  FailedConfirmUpdate: {},
});

function confirmTitle(confirm: ConfirmKind | null) {
  if (!confirm) {
    return "";
  }

  return Match.value(confirm).pipe(
    Match.when("open-early", () => "Open submissions now?"),
    Match.when("close-event", () => "Close submissions now?"),
    Match.when("reopen-event", () => "Reopen submissions?"),
    Match.when("start-voting", () => "Start voting now?"),
    Match.when("stop-voting", () => "Return to uploads?"),
    Match.exhaustive,
  );
}

function confirmDescription(confirm: ConfirmKind | null, competition: Competition) {
  if (!confirm) {
    return "";
  }

  return Match.value(confirm).pipe(
    Match.when("open-early", () =>
      competition.opens_at
        ? `Scheduled for ${formatIn(competition.opens_at, competition.time_zone)}. Opening now lets participants start uploading right away and locks the topic structure.`
        : "Opening lets participants start uploading right away and locks the topic structure.",
    ),
    Match.when(
      "close-event",
      () =>
        "Participants will no longer be able to upload or replace photos. You can reopen submissions later if needed.",
    ),
    Match.when(
      "reopen-event",
      () =>
        "Removes the closing time so participants can upload again until you close submissions or set a new deadline.",
    ),
    Match.when(
      "start-voting",
      () => "Participants will be able to vote on submitted photos. You can return to uploads if needed.",
    ),
    Match.when("stop-voting", () => "Pauses voting and lets participants upload again."),
    Match.exhaustive,
  );
}

function confirmActionLabel(confirm: ConfirmKind | null) {
  if (!confirm) {
    return "Confirm";
  }

  return Match.value(confirm).pipe(
    Match.when("open-early", () => "Open submissions"),
    Match.when("close-event", () => "Close submissions"),
    Match.when("reopen-event", () => "Reopen submissions"),
    Match.when("start-voting", () => "Start voting"),
    Match.when("stop-voting", () => "Return to uploads"),
    Match.exhaustive,
  );
}

function windowStateForPhase(phase: OverviewPhase): WindowState {
  if (phase === "live") {
    return "live";
  }

  if (phase === "closed") {
    return "closed";
  }

  return "before";
}

export const PublishedOverview = Html.component({
  name: "PublishedOverview",
  props: Schema.Struct({
    orgSlug: Schema.String,
    competition: trustedJson<Competition>(),
    overview: trustedJson<CompetitionOverview>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    participants: trustedJson<ParticipantList>(),
    submissions: trustedJson<ReadonlyArray<Submission>>(),
    classes: trustedJson<ReadonlyArray<Class>>(),
    divisions: trustedJson<ReadonlyArray<Division>>(),
    rounds: trustedJson<ReadonlyArray<Round>>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    confirm: Schema.NullOr(ConfirmKindSchema),
    confirmError: Schema.NullOr(Schema.String),
    publishError: Schema.NullOr(Schema.String),
    layoutOverride: Schema.NullOr(OverviewLayoutSchema),
    dataSourceOverride: Schema.NullOr(OverviewDataSourceSchema),
    phaseOverride: OverviewPhaseOverrideSchema,
    statsView: StatsViewModeSchema,
    votingLiveOverride: Schema.NullOr(Schema.Boolean),
    qrOpen: Schema.Boolean,
    scheduleOpen: Schema.Boolean,
    hidePreviews: Schema.Boolean,
    selectedPhoto: Schema.NullOr(MockRoomPhotoSchema),
    copiedSlug: Schema.Boolean,
  }),
  message: PublishedOverviewMessage,
  reads: {
    now: NowShared,
  },
}).make({
  init: () => ({
    confirm: null,
    confirmError: null,
    publishError: null,
    layoutOverride: null,
    dataSourceOverride: null,
    phaseOverride: "auto",
    statsView: "summary",
    votingLiveOverride: null,
    qrOpen: false,
    scheduleOpen: false,
    hidePreviews: false,
    selectedPhoto: null,
    copiedSlug: false,
  }),
  update: {
    SetLayoutOverride: ($, { layout }) => $.evolve({ layoutOverride: layout }),
    SetDataSourceOverride: ($, { source }) => $.evolve({ dataSourceOverride: source }),
    SetPhaseOverride: ($, { phase }) =>
      $.evolve({
        phaseOverride: phase,
        votingLiveOverride: null,
        statsView: phase === "draft" || phase === "upcoming" ? "summary" : $.model.statsView,
      }),
    SetStatsView: ($, { view }) => $.evolve({ statsView: view }),
    SetQrOpen: ($, { open }) => $.evolve({ qrOpen: open }),
    SetScheduleOpen: ($, { open }) => $.evolve({ scheduleOpen: open }),
    SetHidePreviews: ($, { hide }) => $.evolve({ hidePreviews: hide }),
    SelectedPhoto: ($, { photo }) => $.evolve({ selectedPhoto: photo }),
    ClickedCopySlug: ($) => {
      const origin = browserOrigin();
      const path = `/e/${$.props.competition.slug}`;
      const fullUrl = origin ? `${origin}${path}` : path;

      return $.run(
        CopyText.make({
          text: fullUrl,
          toastTitle: "Event link copied",
          errorTitle: "Couldn't copy the event link.",
        }).pipe(Command.map((ok) => PublishedOverviewMessage.FinishedCopySlug({ ok }))),
      );
    },
    FinishedCopySlug: ($, { ok }) =>
      ok
        ? $.evolve({ copiedSlug: true }).run(
            ResetSlugCopiedTimer.make().pipe(Command.map(() => PublishedOverviewMessage.ResetCopiedSlug())),
          )
        : $.model,
    ResetCopiedSlug: ($) => $.evolve({ copiedSlug: false }),
    ClickedPublish: ($) =>
      $.evolve({ publishError: null }).run(
        PublishCompetition.make({ id: $.props.competition.id }).pipe(
          Command.match({
            onSuccess: () => PublishedOverviewMessage.SucceededPublish(),
            onFailure: (error) =>
              PublishedOverviewMessage.FailedPublish({
                message: errorText(
                  error,
                  { CompetitionHasNoTopics: "Add a topic before publishing." },
                  "Couldn't publish the event. Try again.",
                ),
              }),
          }),
        ),
      ),
    SucceededPublish: ($) => $.evolve({ publishError: null }).run(toastSuccess("Event published")),
    FailedPublish: ($, { message }) => $.evolve({ publishError: message }),
    ClickedOpenSubmissions: ($) => {
      const { competition } = $.props;
      const now = new Date($.reads.now);

      if (competition.opens_at && new Date(competition.opens_at) > now) {
        return $.evolve({ confirm: "open-early", confirmError: null });
      }

      return $.run(
        UpdateCompetition.make({ id: competition.id, body: { opens_at: new Date().toISOString() } }).pipe(
          Command.match({
            onSuccess: () => PublishedOverviewMessage.SucceededInlineUpdate({ toast: "Submissions opened" }),
            onFailure: () =>
              PublishedOverviewMessage.FailedInlineUpdate({ toast: "Couldn't open submissions. Try again." }),
          }),
        ),
      );
    },
    RequestedConfirm: ($, { kind }) => $.evolve({ confirm: kind, confirmError: null }),
    ClosedConfirm: ($) => $.evolve({ confirm: null, confirmError: null }),
    ConfirmedAction: ($) => {
      const kind = $.model.confirm;

      if (!kind) {
        return $.model;
      }

      if (kind === "start-voting" || kind === "stop-voting") {
        const next = kind === "start-voting";

        return $.evolve({
          votingLiveOverride: next,
          confirm: null,
          confirmError: null,
        }).run(toastSuccess(next ? "Voting started" : "Returned to uploads"));
      }

      const id = $.props.competition.id;

      const body = Match.value(kind).pipe(
        Match.when("open-early", () => ({ opens_at: new Date().toISOString() })),
        Match.when("close-event", () => ({ closes_at: new Date().toISOString() })),
        Match.when("reopen-event", () => ({ closes_at: null })),
        Match.exhaustive,
      );

      const successToast = Match.value(kind).pipe(
        Match.when("open-early", () => "Submissions opened"),
        Match.when("close-event", () => "Submissions closed"),
        Match.when("reopen-event", () => "Submissions reopened"),
        Match.exhaustive,
      );

      return $.evolve({ confirmError: null }).run(
        UpdateCompetition.make({ id, body }).pipe(
          Command.match({
            onSuccess: () => PublishedOverviewMessage.SucceededConfirmUpdate({ toast: successToast }),
            onFailure: () => PublishedOverviewMessage.FailedConfirmUpdate(),
          }),
        ),
      );
    },
    SucceededInlineUpdate: ($, { toast }) => $.run(toastSuccess(toast)),
    FailedInlineUpdate: ($, { toast }) => $.run(toastError(toast)),
    SucceededConfirmUpdate: ($, { toast }) => $.evolve({ confirm: null, confirmError: null }).run(toastSuccess(toast)),
    FailedConfirmUpdate: ($) => $.evolve({ confirmError: "Couldn't update the event. Try again." }),
  },
  view: (h, model) => {
    const { orgSlug, competition, overview, topics, participants, submissions, classes, divisions, rounds, canWrite } =
      h.props;

    const now = new Date(h.reads.now);
    const summary = summarizeOverview({ competition, topics, classes, participants, rounds, now });

    const profile = deriveEventProfile({
      competition,
      topics,
      classes,
      divisions,
      rounds,
      registered: summary.registered,
      notRegistered: summary.notRegistered,
    });

    const busy = h.isRunning(UpdateCompetition) || h.isRunning(PublishCompetition);

    const activeLayout: OverviewLayout = import.meta.env.DEV
      ? (model.layoutOverride ?? profile.layout)
      : profile.layout;

    const defaultSource: OverviewDataSource = import.meta.env.DEV && summary.registered === 0 ? "sample" : "live";

    const activeSource: OverviewDataSource = import.meta.env.DEV ? (model.dataSourceOverride ?? defaultSource) : "live";

    const realPhase = deriveOverviewPhase(competition, now);
    const overrideActive = import.meta.env.DEV && model.phaseOverride !== "auto";
    const activePhase: OverviewPhase = overrideActive ? model.phaseOverride : realPhase;
    const activeWindowState = windowStateForPhase(activePhase);

    const votingLive =
      model.votingLiveOverride ?? (activePhase === "closed" || (activePhase === "live" && summary.stage === "judging"));

    const rawMarathon = buildMarathonOverviewModel({
      source: activeSource,
      competition,
      overview,
      topics,
      classes,
      participants,
      rounds,
      summary,
      now,
    });

    const rawRoom = buildRoomOverviewModel({
      source: activeSource,
      competition,
      overview,
      topics,
      participants,
      submissions,
      rounds,
      summary,
      now,
    });

    const marathon = applyPhasePreviewToMarathon(rawMarathon, activePhase, overrideActive, topics, classes);
    const room = applyPhasePreviewToRoom(rawRoom, activePhase, overrideActive);

    const sampleClassErrors =
      activeSource === "sample" && (activePhase === "live" || activePhase === "closed")
        ? mockMarathonSnapshot({ competitionId: competition.id, topics, classes }).classes.map((entry) => entry.errors)
        : [];

    const classRows = enrichClassRows(marathon.classes, classes, sampleClassErrors);

    const hasOpenRounds = marathon.rounds.some((round) => round.state === "Open");

    const clockReadout = deriveClockReadout({
      competition,
      phase: activePhase,
      now,
      mode: activeLayout,
      sample: activeSource === "sample" || overrideActive,
      hasOpenRounds,
    });

    const readiness = buildReadinessChecks({
      phase: activePhase,
      mode: activeLayout,
      topicsCount: marathon.topics.length,
      classesCount: classRows.length,
      hasSchedule: Boolean(competition.opens_at) && !(overrideActive && activePhase === "draft"),
      published: activePhase !== "draft",
    });

    const topicsSummary = topicsSummaryLabel(marathon.topics.length, summary.order, competition.minutes_per_topic);

    const devDock = import.meta.env.DEV
      ? h.div
          .class("pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-3 md:ps-[16.75rem]")
          .children(
            h.div
              .attr("role", "region")
              .attr("aria-label", "Overview preview controls")
              .class(
                "pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-full bg-card/85 px-2 py-1.5 shadow-(--grain-panel-shadow) ring-1 ring-foreground/[0.08] backdrop-blur-xl",
              )
              .children(
                UiSegmentedControl<typeof PublishedOverviewMessage.Type, OverviewLayout>(h, {
                  "aria-label": "Preview overview layout",
                  value: activeLayout,
                  class: "h-7 text-xs",
                  itemClass: "px-2.5 text-xs",
                  options: [
                    { value: "operations", label: "Marathon" },
                    { value: "room", label: "By-camera" },
                  ],
                  onChange: (layout) => PublishedOverviewMessage.SetLayoutOverride({ layout }),
                }),
                h.span.attr("aria-hidden", "true").class("mx-0.5 h-3.5 w-px bg-foreground/12 max-sm:hidden"),
                UiSegmentedControl<typeof PublishedOverviewMessage.Type, OverviewPhaseOverride>(h, {
                  "aria-label": "Preview competition state",
                  value: model.phaseOverride,
                  class: "h-7 text-xs",
                  itemClass: "px-2 text-xs",
                  options: [
                    { value: "auto", label: "Auto" },
                    { value: "draft", label: "Empty" },
                    { value: "upcoming", label: "Upcoming" },
                    { value: "live", label: "Live" },
                    { value: "closed", label: "Closed" },
                  ],
                  onChange: (phase) => PublishedOverviewMessage.SetPhaseOverride({ phase }),
                }),
                h.span.attr("aria-hidden", "true").class("mx-0.5 h-3.5 w-px bg-foreground/12 max-sm:hidden"),
                UiSegmentedControl<typeof PublishedOverviewMessage.Type, OverviewDataSource>(h, {
                  "aria-label": "Preview overview data source",
                  value: activeSource,
                  class: "h-7 text-xs",
                  itemClass: "px-2.5 text-xs",
                  options: [
                    { value: "live", label: "Live data" },
                    { value: "sample", label: "Sample" },
                  ],
                  onChange: (source) => PublishedOverviewMessage.SetDataSourceOverride({ source }),
                }),
              ),
          )
      : undefined;

    return h.div.style({ display: "contents" }).children(
      OverviewIslands(h, {
        orgSlug,
        competition,
        mode: activeLayout,
        phase: activePhase,
        windowState: activeWindowState,
        clockReadout,
        readiness,
        classRows,
        topicsSummary,
        canWrite,
        busy,
        publishError: model.publishError,
        marathon,
        room,
        votingLive,
        statsView: model.statsView,
        qrOpen: model.qrOpen,
        scheduleOpen: model.scheduleOpen,
        hidePreviews: model.hidePreviews,
        selectedPhoto: model.selectedPhoto,
        copiedSlug: model.copiedSlug,
        onStatsViewChange: (view: StatsViewMode) => PublishedOverviewMessage.SetStatsView({ view }),
        onCopySlug: PublishedOverviewMessage.ClickedCopySlug(),
        onQrOpenChange: (open) => PublishedOverviewMessage.SetQrOpen({ open }),
        onScheduleOpenChange: (open) => PublishedOverviewMessage.SetScheduleOpen({ open }),
        onHidePreviewsChange: (hide) => PublishedOverviewMessage.SetHidePreviews({ hide }),
        onSelectPhoto: (photo: MockRoomPhoto | null) => PublishedOverviewMessage.SelectedPhoto({ photo }),
        onToggleVotingLive: PublishedOverviewMessage.RequestedConfirm({
          kind: votingLive ? "stop-voting" : "start-voting",
        }),
        onPublish: PublishedOverviewMessage.ClickedPublish(),
        onOpenSubmissions: PublishedOverviewMessage.ClickedOpenSubmissions(),
        onRequestClose: PublishedOverviewMessage.RequestedConfirm({ kind: "close-event" }),
        onRequestReopen: PublishedOverviewMessage.RequestedConfirm({ kind: "reopen-event" }),
      }),
      devDock ?? null,
      ConfirmDialogView(h, {
        key: "published-overview-confirm",
        open: model.confirm !== null,
        title: confirmTitle(model.confirm),
        description: confirmDescription(model.confirm, competition),
        action: confirmActionLabel(model.confirm),
        variant: model.confirm === "close-event" ? "destructive" : "solid",
        pending: busy,
        error: model.confirmError,
        onOpenChange: (open) =>
          open ? PublishedOverviewMessage.ClosedConfirm() : PublishedOverviewMessage.ClosedConfirm(),
        onConfirm: PublishedOverviewMessage.ConfirmedAction(),
      }),
    );
  },
});
