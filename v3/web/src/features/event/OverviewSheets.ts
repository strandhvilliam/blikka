import * as Match from "effect/Match";
import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { Counter } from "@/components/Counter.ts";
import {
  IconArrowRight,
  IconCheck,
  IconClock,
  IconEyeOff,
  IconLock,
  IconPlayerPlay,
  IconQrcode,
  IconTrophy,
} from "@/components/icons.ts";
import { StatusPill, type StatusTone } from "@/components/StatusPill.ts";
import { UiButton, UiSwitch } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import type { OverviewLayout } from "@/lib/eventProfile.ts";
import { position } from "@/lib/format.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { AppRoute } from "@/routes/routes.ts";
import { EventQrDialog } from "@/components/EventQrDialog.ts";
import { RoomPhotoDialog } from "./OverviewDialogs.ts";
import type { MockRoomPhoto } from "./overviewMock.ts";
import { closingCopy, EventOverflowMenu, pane, SegmentedBar } from "./OverviewShared.ts";
import type { MarathonOverviewModel, RoomOverviewModel } from "./OverviewSheets.logic.ts";
import type { WindowState } from "./PublishedOverview.logic.ts";
import { UploadPaceCanvas } from "./UploadPaceChart.ts";

export type OverviewSheetsProps<M> = {
  readonly competition: Competition;
  readonly mode: OverviewLayout;
  readonly windowState: WindowState;
  readonly now: Date;
  readonly canWrite: boolean;
  readonly busy: boolean;
  readonly marathon: MarathonOverviewModel;
  readonly room: RoomOverviewModel;
  readonly votingLive: boolean;
  readonly qrOpen: boolean;
  readonly hidePreviews: boolean;
  readonly selectedPhoto: MockRoomPhoto | null;
  readonly menuOpen: boolean;
  readonly controlsExtra?: UiChild<M> | undefined;
  readonly onQrOpenChange: (open: boolean) => M;
  readonly onHidePreviewsChange: (hide: boolean) => M;
  readonly onSelectPhoto: (photo: MockRoomPhoto | null) => M;
  readonly onMenuOpenChange: (open: boolean) => M;
  readonly onToggleVotingLive: M;
  readonly onOpenSubmissions: M;
  readonly onExtendBy15: M;
  readonly onRequestClose: M;
  readonly onRequestReopen: M;
};

const linkClass =
  "inline-flex items-center gap-1 text-xs text-muted-foreground no-underline transition-colors hover:text-foreground";

const formatInteger = (value: number) => value.toLocaleString();

const windowPillTone: Readonly<Record<WindowState, StatusTone>> = {
  live: "live",
  before: "upcoming",
  closed: "closed",
};

const windowPillLabel: Readonly<Record<WindowState, string>> = {
  live: "Live",
  before: "Upcoming",
  closed: "Closed",
};

const roundBadgeClass: Readonly<Record<"Open" | "Draft" | "Closed", string>> = {
  Closed: "bg-leaf/15 text-leaf",
  Open: "bg-blue-hour/15 text-blue-hour",
  Draft: "bg-muted text-muted-foreground",
};

export const OverviewSheets = <M>(h: Html.H<M>, props: OverviewSheetsProps<M>) => {
  const {
    competition,
    mode,
    windowState,
    now,
    canWrite,
    busy,
    marathon,
    room,
    votingLive,
    qrOpen,
    hidePreviews,
    selectedPhoto,
    menuOpen,
    controlsExtra,
    onQrOpenChange,
    onHidePreviewsChange,
    onSelectPhoto,
    onMenuOpenChange,
    onToggleVotingLive,
    onOpenSubmissions,
    onExtendBy15,
    onRequestClose,
    onRequestReopen,
  } = props;

  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const closeInfo = closingCopy(competition.closes_at, competition.time_zone, now);

  const closesSoon =
    competition.closes_at !== null && new Date(competition.closes_at).getTime() - now.getTime() < 24 * 60 * 60_000;

  const timingLine = Match.value(windowState).pipe(
    Match.when("live", () => (closeInfo.detail ? `${closeInfo.short} · ${closeInfo.detail}` : closeInfo.short)),
    Match.when("before", () =>
      competition.opens_at ? `Opens ${formatIn(competition.opens_at, competition.time_zone)}` : "Opens by hand",
    ),
    Match.when("closed", () => "Submissions closed"),
    Match.exhaustive,
  );

  const expectedPct =
    marathon.expectedPhotos > 0 ? Math.round((marathon.photosReceived / marathon.expectedPhotos) * 100) : 0;

  const hasMarathonProgressSheet =
    marathon.topics.length > 0 || marathon.classes.length > 0 || marathon.rounds.length > 0 || marathon.pace.length > 0;

  return h.div.class("mx-auto flex w-full max-w-4xl flex-col gap-5 py-2").children(
    // Sheet 1: Event controls, key figures, and what needs action right now
    h.section
      .attr("data-pane", "overview-control")
      .class(`${pane} divide-y divide-dashed divide-foreground/12 overflow-hidden`)
      .children(
        h.div.class("flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-4").children(
          h.div.class("flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1").children(
            StatusPill(h, {
              tone: windowPillTone[windowState],
              children: windowPillLabel[windowState],
            }),
            h.h1
              .class("truncate text-base font-semibold tracking-[-0.02em] text-foreground")
              .children(mode === "room" ? room.themeName : competition.name),
            h.span.class("font-mono text-xs text-muted-foreground tabular-nums").children(`· ${timingLine}`),
          ),
          h.div.class("flex flex-wrap items-center gap-1.5").children(
            controlsExtra ?? null,
            controlsExtra ? h.span.attr("aria-hidden", "true").class("mx-1 h-4 w-px bg-foreground/12") : null,
            UiButton(h, {
              variant: mode === "room" ? "solid" : undefined,
              class: "h-8 gap-1.5 px-3 text-xs",
              onClick: onQrOpenChange(true),
              children: [
                IconQrcode(h, { "aria-hidden": true, size: 14 }),
                mode === "room" ? (votingLive ? "Voting QR" : "Project QR") : "Show QR",
              ],
            }),
            mode === "room"
              ? UiButton(h, {
                  variant: votingLive ? undefined : "solid",
                  class: "h-8 px-3 text-xs",
                  onClick: onToggleVotingLive,
                  children: [
                    IconTrophy(h, { "aria-hidden": true, size: 14 }),
                    votingLive ? "Back to uploads" : "Start peer vote",
                  ],
                })
              : null,
            canWrite && windowState === "before"
              ? UiButton(h, {
                  variant: "solid",
                  class: "h-8 px-3 text-xs",
                  disabled: busy,
                  onClick: onOpenSubmissions,
                  children: [IconPlayerPlay(h, { "aria-hidden": true, size: 13 }), "Open submissions"],
                })
              : null,
            canWrite && windowState === "live" && closesSoon
              ? UiButton(h, {
                  variant: "ghost",
                  class: "h-8 px-2.5 text-xs",
                  disabled: busy,
                  onClick: onExtendBy15,
                  children: [IconClock(h, { "aria-hidden": true, size: 14 }), "+15m"],
                })
              : null,
            canWrite && windowState === "live"
              ? UiButton(h, {
                  variant: "ghost",
                  class: "h-8 px-2.5 text-xs text-muted-foreground hover:bg-burn/10 hover:text-burn",
                  disabled: busy,
                  onClick: onRequestClose,
                  children: [IconLock(h, { "aria-hidden": true, size: 14 }), "Close"],
                })
              : null,
            EventOverflowMenu(h, {
              key: "overview-overflow-menu",
              open: menuOpen,
              competition,
              windowState,
              canWrite,
              showExtendInMenu: Boolean(competition.closes_at) && windowState === "live" && !closesSoon,
              onOpenChange: onMenuOpenChange,
              onExtendBy15,
              onRequestReopen,
            }),
          ),
        ),
        mode === "room"
          ? h.dl
              .class(
                "grid grid-cols-2 divide-y divide-dashed divide-foreground/12 sm:grid-cols-4 sm:divide-x sm:divide-y-0",
              )
              .children(
                h.div
                  .class("flex flex-col gap-1 px-6 py-4")
                  .children(
                    h.dt.class("text-xs text-muted-foreground").children("In room"),
                    h.dd
                      .class("text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums")
                      .children(Counter(h, room.joined, formatInteger)),
                  ),
                h.div
                  .class("flex flex-col gap-1 px-6 py-4")
                  .children(
                    h.dt.class("text-xs text-muted-foreground").children("Uploaded"),
                    h.dd
                      .class("text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums")
                      .children(
                        Counter(h, room.uploaded, formatInteger),
                        h.span
                          .class("ms-1.5 font-mono text-xs font-normal text-muted-foreground")
                          .children(`${room.uploadPct}%`),
                      ),
                  ),
                h.div
                  .class("flex flex-col gap-1 px-6 py-4")
                  .children(
                    h.dt.class("text-xs text-muted-foreground").children("Still shooting"),
                    h.dd
                      .class("text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums")
                      .children(Counter(h, room.waiting, formatInteger)),
                  ),
                h.div
                  .class("flex flex-col gap-1 px-6 py-4")
                  .children(
                    h.dt.class("text-xs text-muted-foreground").children("Peer voting"),
                    h.dd
                      .class("text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums")
                      .children(votingLive ? `${room.voting.voted}/${room.voting.eligible}` : "Ready"),
                  ),
              )
          : h.dl
              .class(
                "grid grid-cols-2 divide-y divide-dashed divide-foreground/12 sm:grid-cols-4 sm:divide-x sm:divide-y-0",
              )
              .children(
                h.div
                  .class("flex flex-col gap-1 px-6 py-4")
                  .children(
                    h.dt.class("text-xs text-muted-foreground").children("Checked in"),
                    h.dd
                      .class("text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums")
                      .children(
                        Counter(h, marathon.checkedIn, formatInteger),
                        marathon.expectedParticipants > 0
                          ? h.span
                              .class("ms-1 font-mono text-xs font-normal text-muted-foreground")
                              .children(`/${marathon.expectedParticipants.toLocaleString()}`)
                          : null,
                      ),
                  ),
                h.div
                  .class("flex flex-col gap-1 px-6 py-4")
                  .children(
                    h.dt.class("text-xs text-muted-foreground").children("Photos"),
                    h.dd
                      .class("text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums")
                      .children(
                        Counter(h, marathon.photosReceived, formatInteger),
                        expectedPct > 0
                          ? h.span
                              .class("ms-1.5 font-mono text-xs font-normal text-muted-foreground")
                              .children(`${expectedPct}%`)
                          : null,
                      ),
                  ),
                h.div
                  .class("flex flex-col gap-1 px-6 py-4")
                  .children(
                    h.dt.class("text-xs text-muted-foreground").children("Completed series"),
                    h.dd
                      .class("text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums")
                      .children(Counter(h, marathon.finished, formatInteger)),
                  ),
                h.div
                  .class("flex flex-col gap-1 px-6 py-4")
                  .children(
                    h.dt.class("text-xs text-muted-foreground").children("Needs attention"),
                    h.dd
                      .class(
                        `text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums ${
                          marathon.attentionCount > 0 ? "text-burn" : "text-foreground"
                        }`,
                      )
                      .children(Counter(h, marathon.attentionCount, formatInteger)),
                  ),
              ),
        mode === "room"
          ? h.div.class("flex flex-col gap-3 px-6 py-5").children(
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
                        .children("Open Judging"),
                    )
                : null,
              h.div.class("flex items-center justify-between gap-3").children(
                h.h2
                  .class("text-[13px] font-medium text-muted-foreground")
                  .children(votingLive ? "Waiting for votes" : `Still shooting (${room.waiting})`),
                h.a
                  .attr("href", AppRoute.EventParticipants.href({ params, search: { status: "not_started" } }))
                  .class(linkClass)
                  .children("All participants ", IconArrowRight(h, { "aria-hidden": true, size: 12 })),
              ),
              votingLive
                ? room.voting.pendingVoters.length === 0
                  ? h.p
                      .class("text-xs text-muted-foreground")
                      .children(
                        room.voting.hasRound
                          ? `${room.voting.voted} of ${room.voting.eligible} votes cast.`
                          : "Create a participant voting round in Judging to track turnout.",
                      )
                  : h.ul.class("divide-y divide-foreground/[0.06]").children(
                      ...room.voting.pendingVoters.map((voter) =>
                        h.li
                          .key(voter.id)
                          .class("flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0")
                          .children(
                            h.span
                              .class("flex items-center gap-3")
                              .children(
                                h.span
                                  .class("w-[4ch] font-mono text-[11px] text-muted-foreground")
                                  .children(`#${voter.reference}`),
                                h.span.class("font-medium text-foreground").children(voter.name),
                              ),
                            h.span.class("text-[11px] text-muted-foreground").children("Pending"),
                          ),
                      ),
                    )
                : room.waitingList.length === 0
                  ? h.p
                      .class("text-xs text-leaf-ink")
                      .children(
                        room.joined > 0 ? "Everyone in the room has uploaded." : "No participants have joined yet.",
                      )
                  : h.ul.class("divide-y divide-foreground/[0.06]").children(
                      ...room.waitingList.map((person) =>
                        h.li
                          .key(person.id)
                          .class("flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0")
                          .children(
                            h.span
                              .class("flex items-center gap-3")
                              .children(
                                h.span
                                  .class("w-[4ch] font-mono text-[11px] text-muted-foreground")
                                  .children(`#${person.reference}`),
                                h.span.class("font-medium text-foreground").children(person.name),
                              ),
                            h.span
                              .class("font-mono text-[11px] text-muted-foreground tabular-nums")
                              .children(`joined ${person.joinedAgo}`),
                          ),
                      ),
                    ),
            )
          : h.div.class("flex flex-col gap-3 px-6 py-5").children(
              h.div.class("flex items-center justify-between gap-3").children(
                h.div
                  .class("flex items-baseline gap-2")
                  .children(
                    h.h2.class("text-[13px] font-medium text-muted-foreground").children("Needs attention"),
                    marathon.attentionCount > 0
                      ? h.span
                          .class("font-mono text-[11px] font-medium text-burn tabular-nums")
                          .children(String(marathon.attentionCount))
                      : null,
                  ),
                h.a
                  .attr("href", AppRoute.EventParticipants.href({ params }))
                  .class(linkClass)
                  .children("Review all ", IconArrowRight(h, { "aria-hidden": true, size: 12 })),
              ),
              marathon.attention.length === 0
                ? h.p
                    .class("text-xs text-leaf-ink")
                    .children("Everything looks healthy. No stuck or flagged participants.")
                : h.ul.class("divide-y divide-foreground/[0.06]").children(
                    ...marathon.attention.slice(0, 5).map((item) =>
                      h.li.key(item.id).children(
                        h.a
                          .attr("href", AppRoute.EventParticipants.href({ params, search: { query: item.reference } }))
                          .class(
                            "-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-xs no-underline transition-colors hover:bg-muted/55",
                          )
                          .children(
                            h.span
                              .attr("aria-hidden", "true")
                              .class(
                                `size-1.5 shrink-0 rounded-full ${
                                  item.severity === "critical" ? "bg-burn" : "bg-golden-hour"
                                }`,
                              ),
                            h.span
                              .class("w-[4.5ch] shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
                              .children(item.reference),
                            h.span.class("shrink-0 font-medium text-foreground").children(item.name),
                            h.span.class("shrink-0 text-muted-foreground").children(item.issue),
                            h.span
                              .class("min-w-0 flex-1 truncate text-muted-foreground/75 max-sm:hidden")
                              .children(item.detail),
                            h.span
                              .class("ms-auto shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
                              .children(item.timeAgo),
                          ),
                      ),
                    ),
                  ),
            ),
      ),

    // Sheet 2: Progress, photos, and upload pace
    mode === "room" || hasMarathonProgressSheet
      ? h.section
          .attr("data-pane", "overview-progress")
          .class(`${pane} divide-y divide-dashed divide-foreground/12 overflow-hidden`)
          .children(
            ...(mode === "room"
              ? [
                  h.div.class("flex flex-col gap-4 px-6 py-5").children(
                    h.div.class("flex flex-wrap items-center justify-between gap-3").children(
                      h.h2.class("text-[13px] font-medium text-muted-foreground").children("Incoming photos"),
                      h.label
                        .attr("data-slot", "label")
                        .class("inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground")
                        .children(
                          UiSwitch(h, {
                            checked: hidePreviews,
                            onToggle: onHidePreviewsChange,
                          }),
                          "Hide for projector",
                        ),
                    ),
                    room.photos.length === 0
                      ? h.p
                          .class("py-8 text-center text-xs text-muted-foreground")
                          .children("Photos will appear here as participants upload.")
                      : h.div.class("grid grid-cols-2 gap-2.5 sm:grid-cols-4").children(
                          ...room.photos.slice(0, 8).map((photo) => {
                            let btn = h.button
                              .key(photo.id)
                              .attr("type", "button")
                              .attr("aria-label", `View photo #${photo.reference}`)
                              .class(
                                "group relative aspect-[4/3] cursor-pointer overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/[0.06] transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.98] disabled:cursor-default",
                              );

                            if (hidePreviews) {
                              btn = btn.disabled(true);
                            } else {
                              btn = btn.on("click", onSelectPhoto(photo));
                            }

                            return btn.children(
                              h.img
                                .attr("src", photo.thumbUrl)
                                .attr("alt", `Submission #${photo.reference}`)
                                .attr("loading", "lazy")
                                .class(
                                  `size-full object-cover transition-[transform,filter] duration-200 ${
                                    hidePreviews ? "scale-110 blur-xl" : "group-hover:scale-[1.03]"
                                  }`,
                                ),
                              hidePreviews
                                ? h.span
                                    .attr("aria-hidden", "true")
                                    .class("absolute inset-0 grid place-items-center bg-black/25 text-white")
                                    .children(IconEyeOff(h, { size: 16 }))
                                : h.div
                                    .class(
                                      "pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 via-black/20 to-transparent px-2 pt-5 pb-1.5 font-mono text-[10px] text-white",
                                    )
                                    .children(
                                      h.span(`#${photo.reference}`),
                                      h.span.class("text-white/80").children(photo.timeAgo),
                                    ),
                            );
                          }),
                        ),
                  ),
                  room.recentUploads.length > 0
                    ? h.div.class("flex flex-col gap-3 px-6 py-5").children(
                        h.div.class("flex items-center justify-between").children(
                          h.h2.class("text-[13px] font-medium text-muted-foreground").children("Latest arrivals"),
                          h.a
                            .attr("href", AppRoute.EventJudging.href({ params }))
                            .class(linkClass)
                            .children("Open judging ", IconArrowRight(h, { "aria-hidden": true, size: 12 })),
                        ),
                        h.ul.class("divide-y divide-foreground/[0.06]").children(
                          ...room.recentUploads.slice(0, 5).map((entry) =>
                            h.li
                              .key(entry.id)
                              .class("flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0")
                              .children(
                                h.span
                                  .class("flex items-center gap-3")
                                  .children(
                                    h.span
                                      .class("w-[4ch] font-mono text-[11px] text-muted-foreground")
                                      .children(`#${entry.reference}`),
                                    h.span.class("font-medium text-foreground").children(entry.name),
                                  ),
                                h.span
                                  .class("font-mono text-[11px] text-muted-foreground tabular-nums")
                                  .children(entry.timeAgo),
                              ),
                          ),
                        ),
                      )
                    : null,
                ]
              : [
                  marathon.topics.length > 0
                    ? h.div.class("flex flex-col gap-3 px-6 py-5").children(
                        h.div.class("flex items-center justify-between gap-3").children(
                          h.h2.class("text-[13px] font-medium text-muted-foreground").children("Topics"),
                          h.a
                            .attr("href", AppRoute.EventTopics.href({ params }))
                            .class(linkClass)
                            .children("Manage topics ", IconArrowRight(h, { "aria-hidden": true, size: 12 })),
                        ),
                        h.ul.class("divide-y divide-foreground/[0.06]").children(
                          ...marathon.topics.slice(0, 8).map((topic) =>
                            h.li
                              .key(topic.id)
                              .class(
                                "grid grid-cols-[minmax(0,1fr)_9rem_4.5rem] items-center gap-4 py-2.5 text-xs first:pt-0 last:pb-0 max-sm:grid-cols-[minmax(0,1fr)_4.5rem]",
                              )
                              .children(
                                h.span
                                  .class("flex min-w-0 items-baseline gap-2.5")
                                  .children(
                                    h.span
                                      .class("font-mono text-[11px] text-muted-foreground")
                                      .children(position(topic.position)),
                                    h.span.class("truncate font-medium text-foreground").children(topic.name),
                                    h.span
                                      .class("hidden text-[11px] text-muted-foreground sm:inline")
                                      .children(`${topic.done.toLocaleString()} / ${topic.eligible.toLocaleString()}`),
                                  ),
                                h.div
                                  .class("max-sm:hidden")
                                  .children(
                                    SegmentedBar(h, { done: topic.done, total: topic.eligible, maxSegments: 14 }),
                                  ),
                                h.span
                                  .class("text-end font-mono text-xs text-foreground tabular-nums")
                                  .children(`${topic.pct}%`),
                              ),
                          ),
                        ),
                      )
                    : null,
                  marathon.classes.length > 0
                    ? h.div.class("flex flex-col gap-3 px-6 py-5").children(
                        h.div.class("flex items-center justify-between gap-3").children(
                          h.h2.class("text-[13px] font-medium text-muted-foreground").children("Classes"),
                          h.a
                            .attr("href", AppRoute.EventClasses.href({ params }))
                            .class(linkClass)
                            .children("Manage classes ", IconArrowRight(h, { "aria-hidden": true, size: 12 })),
                        ),
                        h.div.class("grid gap-4 sm:grid-cols-2 lg:grid-cols-4").children(
                          ...marathon.classes.map((entry) =>
                            h.div
                              .key(entry.id)
                              .class("flex flex-col gap-2")
                              .children(
                                h.div
                                  .class("flex items-baseline justify-between gap-2 text-xs")
                                  .children(
                                    h.span.class("font-medium text-foreground").children(entry.name),
                                    h.span
                                      .class("font-mono text-[11px] text-muted-foreground tabular-nums")
                                      .children(`${entry.pct}%`),
                                  ),
                                SegmentedBar(h, { done: entry.finished, total: entry.participants, maxSegments: 10 }),
                                h.span
                                  .class("font-mono text-[11px] text-muted-foreground tabular-nums")
                                  .children(
                                    `${entry.finished.toLocaleString()} / ${entry.participants.toLocaleString()} finished`,
                                  ),
                              ),
                          ),
                        ),
                      )
                    : null,
                  marathon.rounds.length > 0
                    ? h.div.class("flex flex-col gap-3 px-6 py-5").children(
                        h.div.class("flex items-center justify-between gap-3").children(
                          h.h2.class("text-[13px] font-medium text-muted-foreground").children("Judging rounds"),
                          h.a
                            .attr("href", AppRoute.EventJudging.href({ params }))
                            .class(linkClass)
                            .children("Open judging ", IconArrowRight(h, { "aria-hidden": true, size: 12 })),
                        ),
                        h.ul.class("divide-y divide-foreground/[0.06]").children(
                          ...marathon.rounds.slice(0, 5).map((round) =>
                            h.li
                              .key(round.id)
                              .class("flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0")
                              .children(
                                h.span.class("flex min-w-0 items-center gap-2.5").children(
                                  h.span
                                    .attr("aria-hidden", "true")
                                    .class(
                                      `grid size-4 shrink-0 place-items-center rounded-full ${roundBadgeClass[round.state]}`,
                                    )
                                    .children(
                                      round.state === "Closed"
                                        ? IconCheck(h, { size: 10, stroke: 3 })
                                        : h.span.class("size-1.5 rounded-full bg-current"),
                                    ),
                                  h.span.class("truncate font-medium text-foreground").children(round.name),
                                ),
                                h.span
                                  .class(
                                    "flex shrink-0 items-center gap-3 font-mono text-[11px] text-muted-foreground tabular-nums",
                                  )
                                  .children(
                                    h.span(round.note),
                                    h.span.class("text-foreground").children(`${round.voted}/${round.entries}`),
                                  ),
                              ),
                          ),
                        ),
                      )
                    : null,
                  marathon.pace.length > 0
                    ? h.div.class("flex flex-col gap-3 px-6 py-5").children(
                        h.div
                          .class("flex items-baseline justify-between gap-2")
                          .children(
                            h.h2.class("text-[13px] font-medium text-muted-foreground").children("Upload pace"),
                            h.span
                              .class("font-mono text-[11px] text-muted-foreground tabular-nums")
                              .children(`+${marathon.uploadRatePerMin}/min · 30m buckets`),
                          ),
                        UploadPaceCanvas(h, {
                          pace: marathon.pace,
                          expectedPhotos: marathon.expectedPhotos,
                          mode: "uploads",
                          height: 175,
                        }),
                      )
                    : null,
                ]),
          )
      : null,

    EventQrDialog(h, {
      key: "overview-qr-dialog",
      props: {
        open: qrOpen,
        title: mode === "room" && votingLive ? "Voting QR" : "Join & upload QR",
        eventName: competition.name,
        subtitle:
          mode === "room" && votingLive
            ? "Scan with your phone to vote for your favorite photo."
            : "Scan with your phone to check in and upload photos.",
        path: `/e/${competition.slug}`,
        statusText:
          mode === "room"
            ? votingLive
              ? `${room.voting.voted} of ${room.voting.eligible} voted`
              : `${room.uploaded} of ${room.joined} uploaded`
            : `${marathon.checkedIn.toLocaleString()} checked in · ${marathon.photosReceived.toLocaleString()} photos`,
      },
      onEmit: {
        OpenChanged: ({ open }) => onQrOpenChange(open),
      },
    }),

    RoomPhotoDialog(h, {
      key: "overview-room-photo-dialog",
      photo: selectedPhoto,
      onClose: onSelectPhoto(null),
    }),
  );
};
