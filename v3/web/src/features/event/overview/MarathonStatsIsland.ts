import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { Counter } from "@/components/Counter.ts";
import { UiSegmentedControl } from "@/components/ui/kit.ts";
import { AppRoute } from "@/routes/routes.ts";
import type { OverviewPhase } from "../OverviewIslands.logic.ts";
import { pane } from "../OverviewShared.ts";
import type { MarathonOverviewModel } from "../OverviewSheets.logic.ts";
import { UploadPaceCanvas } from "../UploadPaceChart.ts";
import { formatInteger, IslandEmptyAdd, IslandLink, StatsTile, type StatsViewMode } from "./IslandChrome.ts";

export const MarathonStatsIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly phase: OverviewPhase;
    readonly canWrite: boolean;
    readonly marathon: MarathonOverviewModel;
    readonly statsView: StatsViewMode;
    readonly onStatsViewChange: (view: StatsViewMode) => M;
  },
) => {
  const { orgSlug, competition, phase, canWrite, marathon, statsView, onStatsViewChange } = props;
  const params = { orgSlug, eventSlug: competition.slug };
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
