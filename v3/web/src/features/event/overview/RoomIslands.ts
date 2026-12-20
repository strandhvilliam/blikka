import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { Counter } from "@/components/Counter.ts";
import { IconCircleCheck, IconEyeOff, IconPhoto, IconQrcode } from "@/components/icons.ts";
import { UiSwitch } from "@/components/ui/kit.ts";
import { AppRoute } from "@/routes/routes.ts";
import type { OverviewPhase, ReadinessCheck } from "../OverviewIslands.logic.ts";
import type { MockRoomPhoto } from "../overviewMock.ts";
import { pane } from "../OverviewShared.ts";
import type { RoomOverviewModel } from "../OverviewSheets.logic.ts";
import { formatInteger, Island, IslandEmptyAdd, IslandLink, StatsTile } from "./IslandChrome.ts";
import { ReadinessIsland } from "./ReadinessIsland.ts";

export const RoomStatsIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly phase: OverviewPhase;
    readonly canWrite: boolean;
    readonly room: RoomOverviewModel;
    readonly votingLive: boolean;
    readonly onQrOpenChange: (open: boolean) => M;
  },
) => {
  const { orgSlug, competition, phase, canWrite, room, votingLive, onQrOpenChange } = props;
  const params = { orgSlug, eventSlug: competition.slug };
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

export const RoomQueueIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly phase: OverviewPhase;
    readonly room: RoomOverviewModel;
    readonly votingLive: boolean;
    readonly readiness: ReadonlyArray<ReadinessCheck>;
    readonly canWrite: boolean;
    readonly onPublish: M;
    readonly onScheduleOpenChange: (open: boolean) => M;
  },
) => {
  const { orgSlug, competition, phase, room, votingLive, readiness, canWrite, onPublish, onScheduleOpenChange } = props;
  const params = { orgSlug, eventSlug: competition.slug };

  if (phase === "draft") {
    return ReadinessIsland(h, { orgSlug, competition, readiness, canWrite, onPublish, onScheduleOpenChange });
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

export const RoomPhotosIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly phase: OverviewPhase;
    readonly canWrite: boolean;
    readonly hasTopics: boolean;
    readonly room: RoomOverviewModel;
    readonly hidePreviews: boolean;
    readonly onHidePreviewsChange: (hide: boolean) => M;
    readonly onSelectPhoto: (photo: MockRoomPhoto | null) => M;
  },
) => {
  const { orgSlug, competition, phase, canWrite, hasTopics, room, hidePreviews, onHidePreviewsChange, onSelectPhoto } =
    props;

  const params = { orgSlug, eventSlug: competition.slug };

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
      phase === "draft" && !hasTopics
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
