import * as Match from "effect/Match";
import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { Counter } from "@/components/Counter.ts";
import { FormError } from "@/components/FormError.ts";
import {
  IconAdjustmentsHorizontal,
  IconArrowRight,
  IconCheck,
  IconCircleCheck,
  IconCircleCheckFilled,
  IconClock,
  IconCopy,
  IconEyeOff,
  IconLock,
  IconLockOpen,
  IconPhoto,
  IconPlus,
  IconQrcode,
  type IconRenderer,
  IconTrophy,
  IconUpload,
} from "@/components/icons.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { UiButton, UiLinkButton, UiSegmentedControl, UiSwitch } from "@/components/ui/kit.ts";
import { toChildren, type UiChild } from "@/components/ui/types.ts";
import type { OverviewLayout } from "@/lib/eventProfile.ts";
import { plural, position } from "@/lib/format.ts";
import { AppRoute } from "@/routes/routes.ts";
import { EventQrDialog } from "@/components/EventQrDialog.ts";
import { EventScheduleDialog, RoomPhotoDialog } from "./OverviewDialogs.ts";
import type { ClockReadout, IslandClassRow, OverviewPhase, ReadinessCheck } from "./OverviewIslands.logic.ts";
import type { MockRoomPhoto } from "./overviewMock.ts";
import { pane, SegmentedBar } from "./OverviewShared.ts";
import type { MarathonOverviewModel, RoomOverviewModel } from "./OverviewSheets.logic.ts";
import type { WindowState } from "./PublishedOverview.logic.ts";
import { UploadPaceCanvas } from "./UploadPaceChart.ts";

export type StatsViewMode = "summary" | "pace";

export type OverviewIslandsProps<M> = {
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

const formatInteger = (value: number) => value.toLocaleString();

const roundBadgeClass: Readonly<Record<"Open" | "Draft" | "Closed", string>> = {
  Closed: "bg-leaf/15 text-leaf",
  Open: "bg-blue-hour/15 text-blue-hour",
  Draft: "bg-muted text-muted-foreground",
};

const Island = <M>(
  h: Html.H<M>,
  opts: {
    readonly id: string;
    readonly title: UiChild<M>;
    readonly badge?: UiChild<M> | undefined;
    readonly action?: UiChild<M> | undefined;
    readonly children: UiChild<M>;
  },
) =>
  h.section
    .attr("data-pane", opts.id)
    .class(`${pane} flex min-w-0 flex-col p-5 sm:p-6`)
    .children(
      h.div
        .class("flex min-h-7 items-center justify-between gap-3")
        .children(
          h.div
            .class("flex min-w-0 items-center gap-2")
            .children(
              h.h2
                .class("truncate text-[13.5px] font-medium tracking-[-0.01em] text-muted-foreground")
                .children(...toChildren(opts.title)),
              opts.badge ?? null,
            ),
          opts.action ?? null,
        ),
      h.div.class("mt-5 flex min-w-0 flex-1 flex-col").children(...toChildren(opts.children)),
    );

const IslandLink = <M>(
  h: Html.H<M>,
  opts: {
    readonly href: string;
    readonly label: string;
    readonly class?: string | undefined;
  },
) =>
  h.a
    .attr("data-slot", "island-link")
    .attr("href", opts.href)
    .class(`inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground no-underline ${opts.class ?? ""}`)
    .children(opts.label, IconArrowRight(h, { "aria-hidden": true, size: 12 }));

const IslandEmptyAdd = <M>(
  h: Html.H<M>,
  opts: {
    readonly label: string;
    readonly hint: string;
    readonly canWrite: boolean;
    readonly icon?: IconRenderer | undefined;
    readonly href?: string | undefined;
    readonly onClick?: M | undefined;
  },
) => {
  const icon = opts.icon ?? IconPlus;

  const inner = [
    h.span
      .attr("data-slot", "island-plus")
      .attr("aria-hidden", "true")
      .class("grid size-11 place-items-center rounded-full")
      .children(icon(h, { size: 20, stroke: 1.75 })),
    h.span.class("text-[13px] font-medium tracking-[-0.01em] text-foreground").children(opts.label),
    h.span.class("max-w-[28ch] text-xs leading-relaxed text-muted-foreground").children(opts.hint),
  ];

  const baseClass =
    "flex min-h-[10.5rem] w-full flex-1 flex-col items-center justify-center gap-2 rounded-xl px-4 py-6 text-center no-underline";

  if (!opts.canWrite) {
    return h.div
      .class(`${baseClass} border border-dashed border-foreground/12 bg-muted/25`)
      .children(
        h.span.class("text-[13px] font-medium text-muted-foreground").children(opts.label),
        h.span.class("max-w-[28ch] text-xs leading-relaxed text-muted-foreground/80").children(opts.hint),
      );
  }

  if (opts.href !== undefined) {
    return h.a
      .attr("data-slot", "island-empty")
      .attr("href", opts.href)
      .class(`${baseClass} cursor-pointer`)
      .children(...inner);
  }

  let button = h.button.attr("type", "button").attr("data-slot", "island-empty").class(`${baseClass} cursor-pointer`);

  if (opts.onClick !== undefined) {
    button = button.on("click", opts.onClick);
  }

  return button.children(...inner);
};

const renderClockIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const {
    competition,
    mode,
    phase,
    clockReadout,
    canWrite,
    busy,
    marathon,
    room,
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
  } = props;

  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const heading = mode === "room" && phase !== "draft" ? room.themeName : competition.name;
  const blocked = phase === "draft" && marathon.topics.length === 0;
  const hasSchedule = Boolean(competition.opens_at || competition.closes_at);

  const scheduleLabel = hasSchedule ? "Edit schedule" : "Set schedule";

  const scheduleButton = (variant: "outline" | undefined = "outline") =>
    canWrite
      ? UiButton(h, {
          variant,
          class: "h-8 gap-1.5 px-3 text-xs",
          disabled: busy,
          onClick: onScheduleOpenChange(true),
          children: [IconClock(h, { "aria-hidden": true, size: 14 }), scheduleLabel],
        })
      : null;

  const scheduleIconButton = canWrite
    ? UiButton(h, {
        variant: "outline",
        class: "size-8! p-0! text-muted-foreground hover:text-foreground",
        disabled: busy,
        title: scheduleLabel,
        "aria-label": scheduleLabel,
        onClick: onScheduleOpenChange(true),
        children: IconClock(h, { "aria-hidden": true, size: 15 }),
      })
    : null;

  const configIconButton = UiLinkButton(h, {
    variant: "outline",
    href: AppRoute.EventConfiguration.href({ params }),
    class: "size-8! p-0! text-muted-foreground hover:text-foreground no-underline",
    title: "Configuration",
    "aria-label": "Configuration",
    children: IconAdjustmentsHorizontal(h, { "aria-hidden": true, size: 15 }),
  });

  const qrIconButton = (label: string) =>
    UiButton(h, {
      variant: "outline",
      class: "size-8! p-0! text-muted-foreground hover:text-foreground",
      title: label,
      "aria-label": label,
      onClick: onQrOpenChange(true),
      children: IconQrcode(h, { "aria-hidden": true, size: 15 }),
    });

  const closeButton = canWrite
    ? UiButton(h, {
        variant: "outline",
        class: "h-8 gap-1.5 px-3 text-xs text-muted-foreground hover:border-burn/35 hover:bg-burn/8 hover:text-burn",
        disabled: busy,
        onClick: onRequestClose,
        children: [IconLock(h, { "aria-hidden": true, size: 13 }), "Close"],
      })
    : null;

  const actions: Array<UiChild<M>> = Match.value(phase).pipe(
    Match.when("draft", () => [
      canWrite
        ? UiButton(h, {
            variant: "solid",
            class: "h-8 px-3.5 text-xs",
            disabled: busy || blocked,
            title: blocked ? "Add at least one topic before publishing" : undefined,
            onClick: onPublish,
            children: "Publish event",
          })
        : null,
      scheduleButton("outline"),
      configIconButton,
    ]),
    Match.when("upcoming", () => [
      canWrite
        ? UiButton(h, {
            variant: "solid",
            class: "h-8 gap-1.5 px-3.5 text-xs",
            disabled: busy,
            onClick: onOpenSubmissions,
            children: [IconUpload(h, { "aria-hidden": true, size: 14 }), "Open submissions"],
          })
        : null,
      scheduleButton("outline"),
      qrIconButton("Show QR"),
      configIconButton,
    ]),
    Match.when("live", () =>
      mode === "room"
        ? [
            UiButton(h, {
              variant: "solid",
              class: "h-8 gap-1.5 px-3.5 text-xs",
              onClick: onQrOpenChange(true),
              children: [IconQrcode(h, { "aria-hidden": true, size: 14 }), votingLive ? "Voting QR" : "Show QR"],
            }),
            UiButton(h, {
              variant: votingLive ? "outline" : undefined,
              class: "h-8 gap-1.5 px-3 text-xs",
              onClick: onToggleVotingLive,
              children: [
                votingLive
                  ? IconUpload(h, { "aria-hidden": true, size: 14 })
                  : IconTrophy(h, { "aria-hidden": true, size: 14 }),
                votingLive ? "Back to uploads" : "Start voting",
              ],
            }),
            scheduleIconButton,
            closeButton,
          ]
        : [
            UiButton(h, {
              class: "h-8 gap-1.5 px-3 text-xs",
              onClick: onQrOpenChange(true),
              children: [IconQrcode(h, { "aria-hidden": true, size: 14 }), "Show QR"],
            }),
            scheduleButton("outline"),
            closeButton,
          ],
    ),
    Match.when("closed", () => [
      UiLinkButton(h, {
        variant: "solid",
        href: AppRoute.EventJudging.href({ params }),
        class: "h-8 gap-1.5 px-3.5 text-xs no-underline",
        children: [IconTrophy(h, { "aria-hidden": true, size: 14 }), "Open judging"],
      }),
      canWrite
        ? UiButton(h, {
            variant: "outline",
            class: "h-8 gap-1.5 px-3 text-xs",
            disabled: busy,
            onClick: onRequestReopen,
            children: [IconLockOpen(h, { "aria-hidden": true, size: 13 }), "Reopen submissions"],
          })
        : null,
      qrIconButton(mode === "room" ? "Voting QR" : "Show QR"),
    ]),
    Match.exhaustive,
  );

  let copyButton = h.button
    .attr("type", "button")
    .attr("data-slot", "island-copy")
    .attr("title", "Copy participant link")
    .on("click", onCopySlug)
    .class(
      `inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] ${
        copiedSlug ? "bg-leaf/14 text-leaf-ink" : "bg-foreground/[0.05] text-muted-foreground"
      }`,
    );

  if (copiedSlug) {
    copyButton = copyButton.attr("data-copied", "");
  }

  return h.section
    .attr("data-pane", "overview-clock")
    .class(`${pane} flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-4 sm:px-6 sm:py-5`)
    .children(
      h.div
        .class("flex min-w-0 flex-col gap-2")
        .children(
          h.div
            .class("flex min-h-6 min-w-0 items-center gap-2.5")
            .children(
              h.h1
                .class("truncate text-lg leading-6 font-semibold tracking-[-0.025em] text-foreground")
                .children(heading),
              StatusPill(h, { tone: clockReadout.statusTone, children: clockReadout.statusLabel }),
            ),
          h.div
            .class(
              "flex flex-wrap items-center gap-x-3.5 gap-y-1.5 font-mono text-[11.5px] text-muted-foreground tabular-nums",
            )
            .children(
              h.span(clockReadout.windowLine),
              copyButton.children(
                copiedSlug
                  ? IconCheck(h, { "aria-hidden": true, size: 12, stroke: 2.4 })
                  : IconCopy(h, { "aria-hidden": true, size: 12 }),
                copiedSlug ? "Copied" : `/e/${competition.slug}`,
              ),
            ),
        ),
      h.div
        .class("flex flex-wrap items-center gap-x-5 gap-y-3")
        .children(
          h.div
            .class("flex shrink-0 flex-col items-end gap-1")
            .children(
              clockReadout.parts
                ? h.p
                    .class(
                      "flex items-baseline font-mono text-2xl leading-none font-semibold tracking-[-0.04em] text-foreground tabular-nums",
                    )
                    .children(
                      clockReadout.parts.hours !== "00"
                        ? [
                            h.span(clockReadout.parts.hours),
                            h.span.attr("aria-hidden", "true").class("mx-px text-muted-foreground/40").children(":"),
                          ]
                        : null,
                      h.span(clockReadout.parts.minutes),
                      h.span.attr("aria-hidden", "true").class("mx-px text-muted-foreground/40").children(":"),
                      h.span(clockReadout.parts.seconds),
                    )
                : h.p
                    .class(
                      `leading-none font-semibold text-foreground tabular-nums ${
                        phase === "draft" && competition.opens_at
                          ? "font-mono text-2xl tracking-[-0.04em]"
                          : "text-[1.375rem] tracking-[-0.03em]"
                      }`,
                    )
                    .children(clockReadout.headline ?? ""),
              h.span
                .class("font-mono text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase")
                .children(clockReadout.label),
            ),
          h.span.attr("aria-hidden", "true").class("hidden h-7 w-px bg-foreground/8 sm:block"),
          h.div.class("flex flex-wrap items-center gap-2").children(...actions),
        ),
    );
};

const StatsTile = <M>(
  h: Html.H<M>,
  opts: {
    readonly href: string;
    readonly label: string;
    readonly value: UiChild<M>;
    readonly sub: string;
    readonly meta?: string | undefined;
  },
) =>
  h.a
    .attr("data-slot", "island-tile")
    .attr("href", opts.href)
    .class("flex min-w-0 flex-col gap-2.5 rounded-xl bg-muted/55 px-4 py-4 text-start no-underline")
    .children(
      h.span.class("text-xs font-medium text-muted-foreground").children(opts.label),
      h.span
        .class("font-mono text-[1.75rem] leading-none font-semibold tracking-[-0.04em] text-foreground tabular-nums")
        .children(...toChildren(opts.value)),
      h.div
        .class(
          "flex min-w-0 items-baseline justify-between gap-2 font-mono text-[11px] text-muted-foreground tabular-nums",
        )
        .children(
          h.span.class("truncate").children(opts.sub),
          opts.meta ? h.span.class("shrink-0").children(opts.meta) : null,
        ),
    );

const renderMarathonStatsIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const { competition, phase, canWrite, marathon, statsView, onStatsViewChange } = props;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const hasPace = marathon.pace.length > 0;
  const showPace = hasPace && statsView === "pace";

  const expectedPct =
    marathon.expectedPhotos > 0 ? Math.round((marathon.photosReceived / marathon.expectedPhotos) * 100) : 0;

  const checkInPct =
    marathon.expectedParticipants > 0 ? Math.round((marathon.checkedIn / marathon.expectedParticipants) * 100) : 100;

  const finishPct = marathon.checkedIn > 0 ? Math.round((marathon.finished / marathon.checkedIn) * 100) : 0;

  const isCompletelyEmpty =
    (phase === "draft" || phase === "upcoming") && marathon.checkedIn === 0 && marathon.expectedParticipants === 0;

  const photosLine =
    marathon.expectedPhotos > 0
      ? `${marathon.photosReceived.toLocaleString()} of ${marathon.expectedPhotos.toLocaleString()} photos`
      : `${marathon.photosReceived.toLocaleString()} photos`;

  const subtitle = isCompletelyEmpty
    ? "No participants yet"
    : marathon.uploadRatePerMin > 0
      ? `${photosLine}, +${marathon.uploadRatePerMin}/min`
      : marathon.expectedPhotos > 0
        ? photosLine
        : "Uploads";

  const headerRight = hasPace
    ? UiSegmentedControl<M, StatsViewMode>(h, {
        "aria-label": "Participants and uploads view",
        value: statsView,
        class: "-mt-0.5 h-7 text-xs",
        itemClass: "px-2.5 text-xs",
        options: [
          { value: "summary", label: "Summary" },
          { value: "pace", label: "Pace" },
        ],
        onChange: onStatsViewChange,
      })
    : IslandLink(h, {
        href: AppRoute.EventParticipants.href({ params, search: {} }),
        label: "Participants",
        class: "h-6",
      });

  return h.section
    .attr("data-pane", "overview-stats")
    .class(`${pane} flex min-w-0 flex-col p-5 sm:p-6`)
    .children(
      h.div
        .class("flex items-start justify-between gap-4")
        .children(
          h.div
            .class("flex min-w-0 flex-col gap-1.5")
            .children(
              h.h2
                .class("truncate text-[17px] leading-6 font-semibold tracking-[-0.025em] text-foreground")
                .children("Participants & uploads"),
              h.span.class("font-mono text-[11.5px] leading-4 text-muted-foreground tabular-nums").children(subtitle),
            ),
          headerRight,
        ),
      isCompletelyEmpty
        ? h.div.class("mt-5 flex flex-1 flex-col").children(
            IslandEmptyAdd(h, {
              label: "Add participants",
              hint: `Import participants or share /e/${competition.slug} so they can join.`,
              canWrite,
              href: AppRoute.EventParticipants.href({ params, search: {} }),
            }),
          )
        : showPace
          ? h.div.class("mt-5 flex flex-1 flex-col justify-between gap-2").children(
              h.div
                .class(
                  "flex items-baseline justify-between gap-2 font-mono text-[11.5px] text-muted-foreground tabular-nums",
                )
                .children(
                  h.span(`${marathon.photosReceived.toLocaleString()} photos received`),
                  h.span(`+${marathon.uploadRatePerMin}/min (30-min intervals)`),
                ),
              UploadPaceCanvas(h, {
                pace: marathon.pace,
                expectedPhotos: marathon.expectedPhotos,
                mode: "uploads",
                height: 164,
              }),
            )
          : [
              h.div.class("mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-3").children(
                StatsTile(h, {
                  href: AppRoute.EventParticipants.href({ params, search: {} }),
                  label: "Checked in",
                  value: Counter(h, marathon.checkedIn, formatInteger),
                  sub:
                    marathon.expectedParticipants > 0
                      ? `of ${marathon.expectedParticipants.toLocaleString()}`
                      : "registered",
                  meta: marathon.expectedParticipants > 0 ? `${checkInPct}%` : undefined,
                }),
                StatsTile(h, {
                  href: AppRoute.EventParticipants.href({ params, search: {} }),
                  label: "Photos",
                  value: Counter(h, marathon.photosReceived, formatInteger),
                  sub: marathon.expectedPhotos > 0 ? `of ${marathon.expectedPhotos.toLocaleString()}` : "0 expected",
                  meta:
                    marathon.uploadRatePerMin > 0
                      ? `+${marathon.uploadRatePerMin}/m`
                      : marathon.expectedPhotos > 0
                        ? `${expectedPct}%`
                        : undefined,
                }),
                StatsTile(h, {
                  href: AppRoute.EventParticipants.href({ params, search: { status: "finished" } }),
                  label: "Completed",
                  value: Counter(h, marathon.finished, formatInteger),
                  sub: "finished",
                  meta: `${finishPct}%`,
                }),
              ),
              h.div.class("mt-5 flex flex-wrap items-center justify-between gap-2").children(
                phase === "upcoming"
                  ? h.span
                      .class("font-mono text-[11.5px] text-muted-foreground tabular-nums")
                      .children(`${marathon.checkedIn.toLocaleString()} registered`)
                  : h.div
                      .class(
                        "flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[11.5px] text-muted-foreground tabular-nums",
                      )
                      .children(
                        h.span(`${marathon.finished.toLocaleString()} finished`),
                        h.span(`${marathon.working.toLocaleString()} shooting`),
                        h.span(`${marathon.notStarted.toLocaleString()} not started`),
                      ),
                hasPace
                  ? IslandLink(h, {
                      href: AppRoute.EventParticipants.href({ params, search: {} }),
                      label: "Participants",
                    })
                  : null,
              ),
            ],
    );
};

const renderRoomStatsIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const { competition, phase, canWrite, room, votingLive, onQrOpenChange } = props;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const isEmpty = phase === "draft" && room.joined === 0;
  const remainingPct = room.joined > 0 ? Math.round((room.waiting / room.joined) * 100) : 0;

  const subtitle = isEmpty
    ? "No participants yet"
    : votingLive
      ? `${room.voting.pct}% voted, ${room.voting.closesIn}`
      : `${room.uploaded} of ${room.joined} uploaded`;

  return h.section
    .attr("data-pane", "overview-room-stats")
    .class(`${pane} flex min-w-0 flex-col p-5 sm:p-6`)
    .children(
      h.div.class("flex items-start justify-between gap-4").children(
        h.div
          .class("flex min-w-0 flex-col gap-1.5")
          .children(
            h.h2
              .class("truncate text-[17px] leading-6 font-semibold tracking-[-0.025em] text-foreground")
              .children("Participants & uploads"),
            h.span.class("font-mono text-[11.5px] leading-4 text-muted-foreground tabular-nums").children(subtitle),
          ),
        IslandLink(h, {
          href: AppRoute.EventParticipants.href({ params, search: {} }),
          label: "Participants",
          class: "h-6",
        }),
      ),
      isEmpty
        ? h.div.class("mt-5 flex flex-1 flex-col").children(
            IslandEmptyAdd(h, {
              label: "Show join QR",
              hint: "Show the QR code so participants can join and upload from their phone.",
              canWrite,
              icon: IconQrcode,
              onClick: onQrOpenChange(true),
            }),
          )
        : [
            h.div.class("mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-3").children(
              StatsTile(h, {
                href: AppRoute.EventParticipants.href({ params, search: {} }),
                label: "Joined",
                value: Counter(h, room.joined, formatInteger),
                sub: "participants",
              }),
              StatsTile(h, {
                href: AppRoute.EventParticipants.href({ params, search: { status: "finished" } }),
                label: "Uploaded",
                value: Counter(h, room.uploaded, formatInteger),
                sub: `of ${room.joined.toLocaleString()}`,
                meta: `${room.uploadPct}%`,
              }),
              StatsTile(h, {
                href: AppRoute.EventParticipants.href({
                  params,
                  search: votingLive ? {} : { status: "not_started" },
                }),
                label: votingLive ? "Votes" : "Still shooting",
                value: votingLive
                  ? `${room.voting.voted}/${room.voting.eligible}`
                  : Counter(h, room.waiting, formatInteger),
                sub: votingLive ? "voted" : "remaining",
                meta: votingLive ? `${room.voting.pct}%` : `${remainingPct}%`,
              }),
            ),
            h.div
              .class(
                "mt-5 flex items-center justify-between gap-2 font-mono text-[11.5px] text-muted-foreground tabular-nums",
              )
              .children(
                votingLive
                  ? h.span("Voting")
                  : h.div
                      .class("flex flex-wrap items-center gap-x-5 gap-y-1")
                      .children(h.span(`${room.uploaded} uploaded`), h.span(`${room.waiting} remaining`)),
                h.span(votingLive ? room.voting.closesIn : `${room.uploadPct}%`),
              ),
          ],
    );
};

const renderReadinessIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const { competition, readiness, canWrite, onPublish, onScheduleOpenChange } = props;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const doneCount = readiness.filter((check) => check.done).length;
  const allRequiredDone = readiness.filter((check) => check.required).every((check) => check.done);

  const hrefFor = (target: ReadinessCheck["target"]): string | undefined =>
    Match.value(target).pipe(
      Match.when("topics", () => AppRoute.EventTopics.href({ params })),
      Match.when("classes", () => AppRoute.EventClasses.href({ params })),
      Match.when("window", () => undefined),
      Match.when("participants", () => AppRoute.EventParticipants.href({ params, search: {} })),
      Match.when("publish", () => undefined),
      Match.exhaustive,
    );

  return Island(h, {
    id: "overview-readiness",
    title: "Readiness",
    badge: h.span
      .class(`font-mono text-[11px] tabular-nums ${allRequiredDone ? "text-leaf-ink" : "text-muted-foreground"}`)
      .children(`${doneCount}/${readiness.length}`),
    children: h.ul.class("-my-3 divide-y divide-foreground/[0.06]").children(
      ...readiness.map((item) => {
        const href = hrefFor(item.target);

        const content = [
          h.span
            .attr("aria-hidden", "true")
            .class("grid size-4 shrink-0 place-items-center")
            .children(
              item.done
                ? IconCircleCheckFilled(h, { size: 15, class: "text-leaf-ink" })
                : item.required
                  ? h.span.class("size-2 rounded-full bg-golden-hour")
                  : h.span.class("size-2.5 rounded-full border border-dashed border-muted-foreground/55"),
            ),
          h.div
            .class("flex min-w-0 flex-1 flex-col gap-0.5")
            .children(
              h.span
                .class(`text-[13px] font-medium ${item.done ? "text-muted-foreground" : "text-foreground"}`)
                .children(item.label),
              h.span.class("truncate text-[11.5px] text-muted-foreground").children(item.detail),
            ),
          !item.done && canWrite
            ? IconArrowRight(h, { "aria-hidden": true, size: 13, class: "shrink-0 text-muted-foreground" })
            : null,
        ];

        const rowClass =
          "-mx-2.5 flex w-[calc(100%+1.25rem)] items-center gap-3 rounded-lg px-2.5 py-3 text-start no-underline";

        if (href) {
          return h.li.key(item.id).children(
            h.a
              .attr("data-slot", "island-row")
              .attr("href", href)
              .class(rowClass)
              .children(...content),
          );
        }

        if (item.target === "window" && canWrite) {
          return h.li.key(item.id).children(
            h.button
              .attr("type", "button")
              .attr("data-slot", "island-row")
              .on("click", onScheduleOpenChange(true))
              .class(`${rowClass} cursor-pointer`)
              .children(...content),
          );
        }

        if (item.target === "publish" && !item.done && canWrite) {
          return h.li.key(item.id).children(
            h.button
              .attr("type", "button")
              .attr("data-slot", "island-row")
              .on("click", onPublish)
              .class(`${rowClass} cursor-pointer`)
              .children(...content),
          );
        }

        return h.li
          .key(item.id)
          .class(rowClass)
          .children(...content);
      }),
    ),
  });
};

const renderMarathonAttentionIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const { competition, phase, marathon } = props;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  if (phase === "draft" || (phase === "upcoming" && marathon.attention.length === 0)) {
    return renderReadinessIsland(h, props);
  }

  return Island(h, {
    id: "overview-attention",
    title: "Needs attention",
    badge:
      marathon.attentionCount > 0
        ? h.span
            .class("rounded-full bg-burn/12 px-2 py-0.5 font-mono text-[11px] font-medium text-burn tabular-nums")
            .children(String(marathon.attentionCount))
        : null,
    action: IslandLink(h, {
      href: AppRoute.EventParticipants.href({ params, search: {} }),
      label: "Review all",
    }),
    children:
      marathon.attention.length === 0
        ? h.div
            .class(
              "flex min-h-[10.5rem] flex-1 flex-col items-center justify-center gap-2 rounded-xl bg-muted/30 px-4 py-6 text-center",
            )
            .children(
              IconCircleCheck(h, { size: 22, class: "text-leaf-ink" }),
              h.span.class("text-[13px] font-medium text-foreground").children("All clear"),
              h.span.class("max-w-[26ch] text-xs text-muted-foreground").children("No issues or expiring timers."),
            )
        : h.ul.class("-my-3 divide-y divide-foreground/[0.06]").children(
            ...marathon.attention.slice(0, 5).map((item) =>
              h.li.key(item.id).children(
                h.a
                  .attr("data-slot", "island-row")
                  .attr("href", AppRoute.EventParticipants.href({ params, search: { query: item.reference } }))
                  .class("-mx-2.5 flex items-center gap-2.5 rounded-lg px-2.5 py-3 text-[12.5px] no-underline")
                  .children(
                    h.span
                      .attr("aria-hidden", "true")
                      .class(
                        `size-1.5 shrink-0 rounded-full ${item.severity === "critical" ? "bg-burn" : "bg-golden-hour"}`,
                      ),
                    h.span
                      .class("w-[4.5ch] shrink-0 font-mono text-[11.5px] text-muted-foreground tabular-nums")
                      .children(item.reference),
                    h.span.class("min-w-0 flex-1 truncate font-medium text-foreground").children(item.name),
                    h.span
                      .class("flex shrink-0 items-baseline gap-3.5")
                      .children(
                        h.span.class("text-muted-foreground").children(item.issue),
                        h.span
                          .class("min-w-[5ch] text-end font-mono text-[11.5px] text-muted-foreground tabular-nums")
                          .children(item.timeAgo),
                      ),
                  ),
              ),
            ),
          ),
  });
};

const renderMarathonClassesIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const { competition, phase, canWrite, classRows } = props;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const isPreStart = phase === "draft" || phase === "upcoming";

  return Island(h, {
    id: "overview-classes",
    title: "Classes",
    action: IslandLink(h, {
      href: AppRoute.EventClasses.href({ params }),
      label: "Manage",
    }),
    children:
      classRows.length === 0
        ? isPreStart
          ? IslandEmptyAdd(h, {
              label: "Add classes",
              hint: "Group participants by duration or category, like 24h, 12h, or Youth.",
              canWrite,
              href: AppRoute.EventClasses.href({ params }),
            })
          : h.div
              .class(
                "flex min-h-[10.5rem] flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-muted/30 px-4 py-6 text-center",
              )
              .children(
                h.span.class("text-[13px] font-medium text-foreground").children("No classes"),
                h.span
                  .class("max-w-[28ch] text-xs text-muted-foreground")
                  .children("All participants compete together across all topics."),
              )
        : h.ul.class("-my-3 divide-y divide-foreground/[0.06]").children(
            ...classRows.slice(0, 5).map((entry) =>
              h.li.key(entry.id).children(
                h.a
                  .attr("data-slot", "island-row")
                  .attr(
                    "href",
                    entry.id.includes("-mock-")
                      ? AppRoute.EventClasses.href({ params })
                      : AppRoute.EventParticipants.href({ params, search: { class_id: entry.id } }),
                  )
                  .class("-mx-2.5 flex flex-col gap-2.5 rounded-lg px-2.5 py-3 no-underline")
                  .children(
                    h.div
                      .class("flex items-baseline justify-between gap-3 text-[13px]")
                      .children(
                        h.span
                          .class("flex min-w-0 items-baseline gap-2.5")
                          .children(
                            h.span.class("truncate font-medium text-foreground").children(entry.name),
                            !isPreStart && entry.errors > 0
                              ? h.span
                                  .class("shrink-0 font-mono text-[11.5px] text-burn tabular-nums")
                                  .children(plural(entry.errors, "flag"))
                              : null,
                          ),
                        isPreStart
                          ? h.span
                              .class(
                                "flex shrink-0 items-baseline gap-3 font-mono text-[11.5px] text-muted-foreground tabular-nums",
                              )
                              .children(
                                entry.topicCount !== null ? h.span(plural(entry.topicCount, "topic")) : null,
                                h.span.class("text-foreground").children(plural(entry.participants, "participant")),
                              )
                          : h.span
                              .class("flex shrink-0 items-baseline gap-3 font-mono tabular-nums")
                              .children(
                                h.span
                                  .class("text-[11.5px] text-muted-foreground")
                                  .children(
                                    `${entry.finished.toLocaleString()} / ${entry.participants.toLocaleString()}`,
                                  ),
                                h.span
                                  .class("w-[3.5ch] text-end text-[12.5px] font-medium text-foreground")
                                  .children(`${entry.pct}%`),
                              ),
                      ),
                    !isPreStart
                      ? SegmentedBar(h, { done: entry.finished, total: entry.participants, maxSegments: 18 })
                      : null,
                  ),
              ),
            ),
          ),
  });
};

const renderMarathonTopicsIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const { competition, phase, canWrite, marathon, topicsSummary } = props;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const isPreStart = phase === "draft" || phase === "upcoming";

  return Island(h, {
    id: "overview-topics",
    title: "Topics",
    badge:
      marathon.topics.length > 0
        ? h.span.class("font-mono text-[11.5px] text-muted-foreground").children(topicsSummary)
        : null,
    action: IslandLink(h, {
      href: AppRoute.EventTopics.href({ params }),
      label: "Manage",
    }),
    children:
      marathon.topics.length === 0
        ? IslandEmptyAdd(h, {
            label: "Add topics",
            hint: "Add the topics participants will photograph. At least one is required to publish.",
            canWrite,
            href: AppRoute.EventTopics.href({ params }),
          })
        : isPreStart
          ? h.ol
              .class(
                "-my-2.5 grid grid-cols-1 gap-x-6 divide-y divide-foreground/[0.06] sm:grid-cols-2 sm:divide-y-0 sm:gap-y-1",
              )
              .children(
                ...marathon.topics.slice(0, 8).map((topic) =>
                  h.li
                    .key(topic.id)
                    .class("flex items-baseline gap-2.5 py-2.5 text-[13px]")
                    .children(
                      h.span
                        .class("w-[2.5ch] shrink-0 font-mono text-[11.5px] text-muted-foreground tabular-nums")
                        .children(position(topic.position)),
                      h.span.class("truncate font-medium text-foreground").children(topic.name),
                    ),
                ),
              )
          : h.ul.class("divide-y divide-foreground/[0.06]").children(
              ...marathon.topics.slice(0, 8).map((topic) =>
                h.li
                  .key(topic.id)
                  .class(
                    "grid grid-cols-[minmax(0,1fr)_auto_11rem_2.75rem] items-center gap-4 py-3 text-[13px] first:pt-0 last:pb-0 max-sm:grid-cols-[minmax(0,1fr)_auto_2.75rem]",
                  )
                  .children(
                    h.span
                      .class("flex min-w-0 items-baseline gap-2.5")
                      .children(
                        h.span
                          .class("w-[2.5ch] shrink-0 font-mono text-[11.5px] text-muted-foreground tabular-nums")
                          .children(position(topic.position)),
                        h.span.class("truncate font-medium text-foreground").children(topic.name),
                      ),
                    h.span
                      .class("text-end font-mono text-[11.5px] text-muted-foreground tabular-nums")
                      .children(`${topic.done.toLocaleString()}/${topic.eligible.toLocaleString()}`),
                    h.div
                      .class("max-sm:hidden")
                      .children(SegmentedBar(h, { done: topic.done, total: topic.eligible, maxSegments: 18 })),
                    h.span
                      .class("text-end font-mono text-[12.5px] text-foreground tabular-nums")
                      .children(`${topic.pct}%`),
                  ),
              ),
            ),
  });
};

const renderMarathonJudgingIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const { competition, canWrite, marathon } = props;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  return Island(h, {
    id: "overview-judging",
    title: "Judging",
    action: IslandLink(h, {
      href: AppRoute.EventJudging.href({ params }),
      label: "Open judging",
    }),
    children:
      marathon.rounds.length === 0
        ? IslandEmptyAdd(h, {
            label: "Add judging round",
            hint: "Create a voting round for jurors or participants.",
            canWrite,
            href: AppRoute.EventJudging.href({ params }),
          })
        : h.ul.class("-my-3 divide-y divide-foreground/[0.06]").children(
            ...marathon.rounds.slice(0, 5).map((round) =>
              h.li.key(round.id).children(
                h.a
                  .attr("data-slot", "island-row")
                  .attr("href", AppRoute.EventJudging.href({ params }))
                  .class(
                    "-mx-2.5 flex items-center justify-between gap-3 rounded-lg px-2.5 py-3 text-[12.5px] no-underline",
                  )
                  .children(
                    h.span.class("flex min-w-0 items-center gap-2.5").children(
                      h.span
                        .attr("aria-hidden", "true")
                        .class(`grid size-4 shrink-0 place-items-center rounded-full ${roundBadgeClass[round.state]}`)
                        .children(
                          round.state === "Closed"
                            ? IconCheck(h, { size: 10, stroke: 3 })
                            : h.span.class("size-1.5 rounded-full bg-current"),
                        ),
                      h.span.class("truncate font-medium text-foreground").children(round.name),
                    ),
                    h.span
                      .class(
                        "flex shrink-0 items-center gap-3.5 font-mono text-[11.5px] text-muted-foreground tabular-nums",
                      )
                      .children(
                        h.span(round.note),
                        h.span
                          .class("min-w-[4.5ch] text-end text-foreground")
                          .children(`${round.voted}/${round.entries}`),
                      ),
                  ),
              ),
            ),
          ),
  });
};

const renderRoomQueueIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const { competition, phase, room, votingLive } = props;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  if (phase === "draft") {
    return renderReadinessIsland(h, props);
  }

  return Island(h, {
    id: "overview-room-queue",
    title: votingLive ? "Waiting for votes" : "Still shooting",
    badge:
      !votingLive && room.waiting > 0
        ? h.span.class("font-mono text-[11px] text-muted-foreground tabular-nums").children(String(room.waiting))
        : null,
    action: IslandLink(h, {
      href: AppRoute.EventParticipants.href({ params, search: { status: "not_started" } }),
      label: "Participants",
    }),
    children: h.div.class("flex flex-1 flex-col gap-3").children(
      votingLive && room.voting.tiedAtTop
        ? h.div
            .class(
              "flex flex-wrap items-center justify-between gap-2 rounded-xl bg-golden-hour/10 px-3.5 py-2.5 text-xs text-golden-hour-ink",
            )
            .children(
              h.span(`Top 2 photos are tied at ${room.voting.topScore} votes.`),
              h.a
                .attr("href", AppRoute.EventJudging.href({ params }))
                .class("font-medium text-golden-hour-ink underline")
                .children("Open judging"),
            )
        : null,
      votingLive
        ? room.voting.pendingVoters.length === 0
          ? h.div
              .class(
                "flex min-h-[10rem] flex-1 flex-col items-center justify-center gap-2 rounded-xl bg-muted/30 px-4 py-6 text-center",
              )
              .children(
                IconCircleCheck(h, { size: 22, class: "text-leaf-ink" }),
                h.span
                  .class("text-xs text-muted-foreground")
                  .children(
                    room.voting.hasRound
                      ? `${room.voting.voted} of ${room.voting.eligible} votes cast.`
                      : "Create a voting round in Judging to track turnout.",
                  ),
              )
          : h.ul.class("divide-y divide-foreground/[0.06]").children(
              ...room.voting.pendingVoters.slice(0, 6).map((voter) =>
                h.li
                  .key(voter.id)
                  .class("flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0")
                  .children(
                    h.span
                      .class("flex min-w-0 items-center gap-2.5")
                      .children(
                        h.span
                          .class("w-[4.5ch] shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
                          .children(`#${voter.reference}`),
                        h.span.class("truncate font-medium text-foreground").children(voter.name),
                      ),
                    h.span.class("text-[11px] text-muted-foreground").children("Pending"),
                  ),
              ),
            )
        : room.waitingList.length === 0
          ? h.div
              .class(
                "flex min-h-[10rem] flex-1 flex-col items-center justify-center gap-2 rounded-xl bg-muted/30 px-4 py-6 text-center",
              )
              .children(
                IconCircleCheck(h, { size: 22, class: "text-leaf-ink" }),
                h.span
                  .class("text-xs text-muted-foreground")
                  .children(room.joined > 0 ? "Everyone has uploaded." : "No participants have joined yet."),
              )
          : h.ul.class("divide-y divide-foreground/[0.06]").children(
              ...room.waitingList.slice(0, 6).map((person) =>
                h.li
                  .key(person.id)
                  .class("flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0")
                  .children(
                    h.span
                      .class("flex min-w-0 items-center gap-2.5")
                      .children(
                        h.span
                          .class("w-[4.5ch] shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
                          .children(`#${person.reference}`),
                        h.span.class("truncate font-medium text-foreground").children(person.name),
                      ),
                    h.span
                      .class("shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
                      .children(person.joinedAgo),
                  ),
              ),
            ),
    ),
  });
};

const renderRoomPhotosIsland = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const { competition, phase, canWrite, marathon, room, hidePreviews, onHidePreviewsChange, onSelectPhoto } = props;
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  const headerAction =
    room.photos.length > 0
      ? h.label
          .attr("data-slot", "label")
          .class("inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground")
          .children(
            UiSwitch(h, {
              checked: hidePreviews,
              onToggle: onHidePreviewsChange,
            }),
            "Hide previews",
          )
      : IslandLink(h, {
          href: AppRoute.EventTopics.href({ params }),
          label: "Topics",
        });

  return Island(h, {
    id: "overview-room-photos",
    title: "Latest photos",
    action: headerAction,
    children:
      phase === "draft" && marathon.topics.length === 0
        ? IslandEmptyAdd(h, {
            label: "Add a topic",
            hint: "Add the topic participants will photograph.",
            canWrite,
            href: AppRoute.EventTopics.href({ params }),
          })
        : room.photos.length > 0
          ? h.div.class("grid grid-cols-2 gap-2.5 sm:grid-cols-4").children(
              ...room.photos.slice(0, 8).map((photo) => {
                let button = h.button
                  .key(photo.id)
                  .attr("type", "button")
                  .attr("data-slot", "island-photo")
                  .attr("aria-label", `View photo #${photo.reference}`)
                  .class(
                    "relative aspect-[4/3] cursor-pointer overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default",
                  );

                if (hidePreviews) {
                  button = button.disabled(true);
                } else {
                  button = button.on("click", onSelectPhoto(photo));
                }

                return button.children(
                  h.img
                    .attr("src", photo.thumbUrl)
                    .attr("alt", `Submission #${photo.reference}`)
                    .attr("loading", "lazy")
                    .class(`size-full object-cover ${hidePreviews ? "scale-110 blur-lg" : ""}`),
                  hidePreviews
                    ? h.span
                        .attr("aria-hidden", "true")
                        .class("absolute inset-0 grid place-items-center bg-black/25 text-white")
                        .children(IconEyeOff(h, { size: 16 }))
                    : h.div
                        .class(
                          "pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 via-black/20 to-transparent px-2 pt-5 pb-1.5 font-mono text-[10px] text-white",
                        )
                        .children(h.span(`#${photo.reference}`), h.span.class("text-white/80").children(photo.timeAgo)),
                );
              }),
            )
          : room.recentUploads.length > 0
            ? h.ul.class("divide-y divide-foreground/[0.06]").children(
                ...room.recentUploads.slice(0, 6).map((entry) =>
                  h.li
                    .key(entry.id)
                    .class("flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0")
                    .children(
                      h.span
                        .class("flex min-w-0 items-center gap-2.5")
                        .children(
                          h.span
                            .class("w-[4.5ch] shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
                            .children(`#${entry.reference}`),
                          h.span.class("truncate font-medium text-foreground").children(entry.name),
                        ),
                      h.span
                        .class("shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
                        .children(entry.timeAgo),
                    ),
                ),
              )
            : h.div
                .class(
                  "flex min-h-[11rem] flex-1 flex-col items-center justify-center gap-3 rounded-xl bg-muted/30 px-4 py-6 text-center",
                )
                .children(
                  h.span
                    .attr("data-slot", "viewfinder")
                    .attr("aria-hidden", "true")
                    .children(IconPhoto(h, { size: 20, stroke: 1.5 })),
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children("Photos will appear here as participants upload."),
                ),
  });
};

export const OverviewIslands = <M>(h: Html.H<M>, props: OverviewIslandsProps<M>) => {
  const {
    competition,
    mode,
    publishError,
    marathon,
    room,
    votingLive,
    qrOpen,
    scheduleOpen,
    selectedPhoto,
    onQrOpenChange,
    onScheduleOpenChange,
    onSelectPhoto,
  } = props;

  return h.div.class("mx-auto flex w-full max-w-[92rem] flex-col gap-6 px-1 pb-16 md:px-5").children(
    FormError(h, publishError),
    renderClockIsland(h, props),
    h.div
      .class("grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-7")
      .children(
        h.div
          .class("flex min-w-0 flex-col gap-6 lg:col-span-7")
          .children(
            mode === "room" ? renderRoomStatsIsland(h, props) : renderMarathonStatsIsland(h, props),
            mode === "room" ? renderRoomPhotosIsland(h, props) : renderMarathonTopicsIsland(h, props),
          ),
        h.div
          .class("flex min-w-0 flex-col gap-6 lg:col-span-5")
          .children(
            mode === "room" ? renderRoomQueueIsland(h, props) : renderMarathonAttentionIsland(h, props),
            mode === "operations" ? renderMarathonClassesIsland(h, props) : null,
            mode === "operations" ? renderMarathonJudgingIsland(h, props) : null,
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
