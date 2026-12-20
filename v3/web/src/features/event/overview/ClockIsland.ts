import * as Match from "effect/Match";
import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import {
  IconAdjustmentsHorizontal,
  IconCheck,
  IconClock,
  IconCopy,
  IconLock,
  IconLockOpen,
  IconQrcode,
  IconTrophy,
  IconUpload,
} from "@/components/icons.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import type { OverviewLayout } from "@/lib/eventProfile.ts";
import { AppRoute } from "@/routes/routes.ts";
import type { ClockReadout, OverviewPhase } from "../OverviewIslands.logic.ts";
import { pane } from "../OverviewShared.ts";

export const ClockIsland = <M>(
  h: Html.H<M>,
  props: {
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly mode: OverviewLayout;
    readonly phase: OverviewPhase;
    readonly clockReadout: ClockReadout;
    readonly canWrite: boolean;
    readonly busy: boolean;
    readonly hasTopics: boolean;
    readonly roomThemeName: string;
    readonly votingLive: boolean;
    readonly copiedSlug: boolean;
    readonly onCopySlug: M;
    readonly onQrOpenChange: (open: boolean) => M;
    readonly onScheduleOpenChange: (open: boolean) => M;
    readonly onToggleVotingLive: M;
    readonly onPublish: M;
    readonly onOpenSubmissions: M;
    readonly onRequestClose: M;
    readonly onRequestReopen: M;
  },
) => {
  const {
    orgSlug,
    competition,
    mode,
    phase,
    clockReadout,
    canWrite,
    busy,
    hasTopics,
    roomThemeName,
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

  const params = { orgSlug, eventSlug: competition.slug };
  const heading = mode === "room" && phase !== "draft" ? roomThemeName : competition.name;
  const blocked = phase === "draft" && !hasTopics;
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
