import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { EventQrDialog } from "@/components/EventQrDialog.ts";
import { FormError } from "@/components/FormError.ts";
import type { OverviewLayout } from "@/lib/eventProfile.ts";
import { EventScheduleDialog, RoomPhotoDialog } from "./OverviewDialogs.ts";
import type { ClockReadout, IslandClassRow, OverviewPhase, ReadinessCheck } from "./OverviewIslands.logic.ts";
import type { MockRoomPhoto } from "./overviewMock.ts";
import type { MarathonOverviewModel, RoomOverviewModel } from "./OverviewSheets.logic.ts";
import type { WindowState } from "./PublishedOverview.logic.ts";
import { ClockIsland } from "./overview/ClockIsland.ts";
import type { StatsViewMode } from "./overview/IslandChrome.ts";
import {
  MarathonAttentionIsland,
  MarathonClassesIsland,
  MarathonJudgingIsland,
  MarathonTopicsIsland,
} from "./overview/MarathonDetailIslands.ts";
import { MarathonStatsIsland } from "./overview/MarathonStatsIsland.ts";
import { RoomPhotosIsland, RoomQueueIsland, RoomStatsIsland } from "./overview/RoomIslands.ts";

export type { StatsViewMode } from "./overview/IslandChrome.ts";

export type OverviewIslandsProps<M> = {
  readonly orgSlug: string;
  readonly competition: Competition;
  readonly mode: OverviewLayout;
  readonly phase: OverviewPhase;
  readonly windowState: WindowState;
  readonly clockReadout: ClockReadout;
  readonly readiness: ReadonlyArray<ReadinessCheck>;
  readonly classRows: ReadonlyArray<IslandClassRow>;
  readonly topicsSummary: string;
  readonly canWrite: boolean;
  readonly busy: boolean;
  readonly publishError: string | null;
  readonly marathon: MarathonOverviewModel;
  readonly room: RoomOverviewModel;
  readonly votingLive: boolean;
  readonly statsView: StatsViewMode;
  readonly qrOpen: boolean;
  readonly scheduleOpen: boolean;
  readonly hidePreviews: boolean;
  readonly selectedPhoto: MockRoomPhoto | null;
  readonly copiedSlug: boolean;
  readonly onStatsViewChange: (view: StatsViewMode) => M;
  readonly onCopySlug: M;
  readonly onQrOpenChange: (open: boolean) => M;
  readonly onScheduleOpenChange: (open: boolean) => M;
  readonly onHidePreviewsChange: (hide: boolean) => M;
  readonly onSelectPhoto: (photo: MockRoomPhoto | null) => M;
  readonly onToggleVotingLive: M;
  readonly onPublish: M;
  readonly onOpenSubmissions: M;
  readonly onRequestClose: M;
  readonly onRequestReopen: M;
};

export const OverviewIslands = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const {
    orgSlug,
    competition,
    mode,
    phase,
    clockReadout,
    readiness,
    classRows,
    topicsSummary,
    canWrite,
    busy,
    publishError,
    marathon,
    room,
    votingLive,
    statsView,
    qrOpen,
    scheduleOpen,
    hidePreviews,
    selectedPhoto,
    copiedSlug,
    onStatsViewChange,
    onCopySlug,
    onQrOpenChange,
    onScheduleOpenChange,
    onHidePreviewsChange,
    onSelectPhoto,
    onToggleVotingLive,
    onPublish,
    onOpenSubmissions,
    onRequestClose,
    onRequestReopen,
  } = props;

  const hasTopics = marathon.topics.length > 0;

  return h.div.class("mx-auto flex w-full max-w-[92rem] flex-col gap-6 px-1 pb-16 md:px-5").children(
    FormError(h, publishError),
    ClockIsland(h, {
      orgSlug,
      competition,
      mode,
      phase,
      clockReadout,
      canWrite,
      busy,
      hasTopics,
      roomThemeName: room.themeName,
      votingLive,
      copiedSlug,
      onCopySlug,
      onQrOpenChange,
      onScheduleOpenChange,
      onToggleVotingLive,
      onPublish,
      onOpenSubmissions,
      onRequestClose,
      onRequestReopen,
    }),
    h.div.class("grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-7").children(
      h.div.class("flex min-w-0 flex-col gap-6 lg:col-span-7").children(
        mode === "room"
          ? RoomStatsIsland(h, { orgSlug, competition, phase, canWrite, room, votingLive, onQrOpenChange })
          : MarathonStatsIsland(h, { orgSlug, competition, phase, canWrite, marathon, statsView, onStatsViewChange }),
        mode === "room"
          ? RoomPhotosIsland(h, {
              orgSlug,
              competition,
              phase,
              canWrite,
              hasTopics,
              room,
              hidePreviews,
              onHidePreviewsChange,
              onSelectPhoto,
            })
          : MarathonTopicsIsland(h, { orgSlug, competition, phase, canWrite, marathon, topicsSummary }),
      ),
      h.div.class("flex min-w-0 flex-col gap-6 lg:col-span-5").children(
        mode === "room"
          ? RoomQueueIsland(h, {
              orgSlug,
              competition,
              phase,
              room,
              votingLive,
              readiness,
              canWrite,
              onPublish,
              onScheduleOpenChange,
            })
          : MarathonAttentionIsland(h, {
              orgSlug,
              competition,
              phase,
              marathon,
              readiness,
              canWrite,
              onPublish,
              onScheduleOpenChange,
            }),
        mode === "operations" ? MarathonClassesIsland(h, { orgSlug, competition, phase, canWrite, classRows }) : null,
        mode === "operations" ? MarathonJudgingIsland(h, { orgSlug, competition, canWrite, marathon }) : null,
      ),
    ),
    EventQrDialog(h, {
      key: "overview-qr-dialog",
      props: {
        open: qrOpen,
        title: mode === "room" && votingLive ? "Voting QR" : "Join & upload QR",
        eventName: competition.name,
        subtitle:
          mode === "room" && votingLive ? "Scan to vote for your favorite photo." : "Scan to join and upload photos.",
        path: `/e/${competition.slug}`,
        statusText:
          mode === "room"
            ? votingLive
              ? `${room.voting.voted} of ${room.voting.eligible} voted`
              : `${room.uploaded} of ${room.joined} uploaded`
            : `${marathon.checkedIn.toLocaleString()} checked in, ${marathon.photosReceived.toLocaleString()} photos`,
      },
      onEmit: {
        OpenChanged: ({ open }) => onQrOpenChange(open),
      },
    }),
    EventScheduleDialog(h, {
      key: "overview-schedule-dialog",
      props: {
        open: scheduleOpen,
        competition,
      },
      onEmit: {
        OpenChanged: ({ open }) => onScheduleOpenChange(open),
      },
    }),
    RoomPhotoDialog(h, {
      key: "overview-room-photo-dialog",
      photo: selectedPhoto,
      onClose: onSelectPhoto(null),
    }),
  );
};
