import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { trustedJson } from "@/api/client.ts";
import { type Competition, UpdateCompetition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { ParticipantList } from "@/api/participants.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { UiSegmentedControl } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { deriveEventProfile, type OverviewLayout } from "@/lib/eventProfile.ts";
import { NowShared } from "@/lib/now.ts";
import { formatIn } from "@/lib/timeZone.ts";
import type { MockRoomPhoto } from "./overviewMock.ts";
import { OverviewSheets } from "./OverviewSheets.ts";
import { buildMarathonOverviewModel, buildRoomOverviewModel, type OverviewDataSource } from "./OverviewSheets.logic.ts";
import { extendDeadline, summarizeOverview } from "./PublishedOverview.logic.ts";

const ConfirmKindSchema = Schema.Literals(["open-early", "close-event", "reopen-event"]);

type ConfirmKind = typeof ConfirmKindSchema.Type;

const OverviewLayoutSchema = Schema.Literals(["room", "operations"]);

const OverviewDataSourceSchema = Schema.Literals(["live", "sample"]);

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
  ToggledVotingLive: { next: Schema.Boolean },
  SetQrOpen: { open: Schema.Boolean },
  SetHidePreviews: { hide: Schema.Boolean },
  SelectedPhoto: { photo: Schema.NullOr(MockRoomPhotoSchema) },
  SetMenuOpen: { open: Schema.Boolean },
  ClickedOpenSubmissions: {},
  ClickedExtendBy15: {},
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

  if (confirm === "open-early") {
    return "Open submissions now?";
  }

  if (confirm === "close-event") {
    return "Close submissions now?";
  }

  return "Reopen submissions?";
}

function confirmDescription(confirm: ConfirmKind | null, competition: Competition) {
  if (!confirm) {
    return "";
  }

  if (confirm === "open-early") {
    return competition.opens_at
      ? `Scheduled for ${formatIn(competition.opens_at, competition.time_zone)}. Opening now lets participants start uploading right away and locks the topic structure.`
      : "Opening lets participants start uploading right away and locks the topic structure.";
  }

  if (confirm === "close-event") {
    return "Participants will no longer be able to upload or replace photos. You can reopen submissions later if needed.";
  }

  return "Removes the closing time so participants can upload again until you close submissions or set a new deadline.";
}

function confirmActionLabel(confirm: ConfirmKind | null) {
  if (!confirm) {
    return "Confirm";
  }

  if (confirm === "open-early") {
    return "Open submissions";
  }

  if (confirm === "close-event") {
    return "Close submissions";
  }

  return "Reopen submissions";
}

export const PublishedOverview = Html.component({
  name: "PublishedOverview",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    participants: trustedJson<ParticipantList>(),
    classes: trustedJson<ReadonlyArray<Class>>(),
    divisions: trustedJson<ReadonlyArray<Division>>(),
    rounds: trustedJson<ReadonlyArray<Round>>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    confirm: Schema.NullOr(ConfirmKindSchema),
    confirmError: Schema.NullOr(Schema.String),
    layoutOverride: Schema.NullOr(OverviewLayoutSchema),
    dataSourceOverride: Schema.NullOr(OverviewDataSourceSchema),
    votingLiveOverride: Schema.NullOr(Schema.Boolean),
    qrOpen: Schema.Boolean,
    hidePreviews: Schema.Boolean,
    selectedPhoto: Schema.NullOr(MockRoomPhotoSchema),
    menuOpen: Schema.Boolean,
  }),
  message: PublishedOverviewMessage,
  reads: {
    now: NowShared,
  },
}).make({
  init: () => ({
    confirm: null,
    confirmError: null,
    layoutOverride: null,
    dataSourceOverride: null,
    votingLiveOverride: null,
    qrOpen: false,
    hidePreviews: false,
    selectedPhoto: null,
    menuOpen: false,
  }),
  update: {
    SetLayoutOverride: ($, { layout }) => $.evolve({ layoutOverride: layout }),
    SetDataSourceOverride: ($, { source }) => $.evolve({ dataSourceOverride: source }),
    ToggledVotingLive: ($, { next }) =>
      $.evolve({ votingLiveOverride: next }).run(
        toastSuccess(next ? "Room switched to peer voting" : "Switched back to upload phase"),
      ),
    SetQrOpen: ($, { open }) => $.evolve({ qrOpen: open }),
    SetHidePreviews: ($, { hide }) => $.evolve({ hidePreviews: hide }),
    SelectedPhoto: ($, { photo }) => $.evolve({ selectedPhoto: photo }),
    SetMenuOpen: ($, { open }) => $.evolve({ menuOpen: open }),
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
    ClickedExtendBy15: ($) => {
      const { competition } = $.props;

      if (!competition.closes_at) {
        return $.model;
      }

      return $.evolve({ menuOpen: false }).run(
        UpdateCompetition.make({
          id: competition.id,
          body: { closes_at: extendDeadline(competition.closes_at, 15, new Date()) },
        }).pipe(
          Command.match({
            onSuccess: () =>
              PublishedOverviewMessage.SucceededInlineUpdate({ toast: "Deadline extended by 15 minutes" }),
            onFailure: () =>
              PublishedOverviewMessage.FailedInlineUpdate({ toast: "Couldn't extend the deadline. Try again." }),
          }),
        ),
      );
    },
    RequestedConfirm: ($, { kind }) => $.evolve({ confirm: kind, confirmError: null, menuOpen: false }),
    ClosedConfirm: ($) => $.evolve({ confirm: null, confirmError: null }),
    ConfirmedAction: ($) => {
      const kind = $.model.confirm;

      if (!kind) {
        return $.model;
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
    const { competition, topics, participants, classes, divisions, rounds, canWrite } = h.props;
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

    const busy = h.isRunning(UpdateCompetition);

    const activeLayout: OverviewLayout = import.meta.env.DEV
      ? (model.layoutOverride ?? profile.layout)
      : profile.layout;

    const defaultSource: OverviewDataSource = import.meta.env.DEV && summary.registered === 0 ? "sample" : "live";

    const activeSource: OverviewDataSource = import.meta.env.DEV ? (model.dataSourceOverride ?? defaultSource) : "live";

    const votingLive = model.votingLiveOverride ?? (summary.stage === "judging" || summary.windowState === "closed");

    const marathon = buildMarathonOverviewModel({
      source: activeSource,
      competition,
      topics,
      classes,
      participants,
      rounds,
      summary,
      now,
    });

    const room = buildRoomOverviewModel({
      source: activeSource,
      competition,
      topics,
      participants,
      rounds,
      summary,
      now,
    });

    const devControls = import.meta.env.DEV
      ? h.div.class("flex flex-wrap items-center gap-1.5").children(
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
          UiSegmentedControl<typeof PublishedOverviewMessage.Type, OverviewDataSource>(h, {
            "aria-label": "Preview overview data source",
            value: activeSource,
            class: "h-7 text-xs",
            itemClass: "px-2 text-xs",
            options: [
              { value: "live", label: "Live" },
              { value: "sample", label: "Sample" },
            ],
            onChange: (source) => PublishedOverviewMessage.SetDataSourceOverride({ source }),
          }),
        )
      : undefined;

    return h.div.style({ display: "contents" }).children(
      OverviewSheets(h, {
        competition,
        mode: activeLayout,
        windowState: summary.windowState,
        now,
        canWrite,
        busy,
        marathon,
        room,
        votingLive,
        qrOpen: model.qrOpen,
        hidePreviews: model.hidePreviews,
        selectedPhoto: model.selectedPhoto,
        menuOpen: model.menuOpen,
        controlsExtra: devControls,
        onQrOpenChange: (open) => PublishedOverviewMessage.SetQrOpen({ open }),
        onHidePreviewsChange: (hide) => PublishedOverviewMessage.SetHidePreviews({ hide }),
        onSelectPhoto: (photo: MockRoomPhoto | null) => PublishedOverviewMessage.SelectedPhoto({ photo }),
        onMenuOpenChange: (open) => PublishedOverviewMessage.SetMenuOpen({ open }),
        onToggleVotingLive: PublishedOverviewMessage.ToggledVotingLive({ next: !votingLive }),
        onOpenSubmissions: PublishedOverviewMessage.ClickedOpenSubmissions(),
        onExtendBy15: PublishedOverviewMessage.ClickedExtendBy15(),
        onRequestClose: PublishedOverviewMessage.RequestedConfirm({ kind: "close-event" }),
        onRequestReopen: PublishedOverviewMessage.RequestedConfirm({ kind: "reopen-event" }),
      }),
      ConfirmDialogView(h, {
        key: "published-overview-confirm",
        open: model.confirm !== null,
        title: confirmTitle(model.confirm),
        description: confirmDescription(model.confirm, competition),
        action: confirmActionLabel(model.confirm),
        variant: model.confirm === "open-early" || model.confirm === "reopen-event" ? "solid" : "destructive",
        pending: busy,
        error: model.confirmError,
        onOpenChange: (open) =>
          open ? PublishedOverviewMessage.ClosedConfirm() : PublishedOverviewMessage.ClosedConfirm(),
        onConfirm: PublishedOverviewMessage.ConfirmedAction(),
      }),
    );
  },
});
