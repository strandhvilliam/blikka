import { formatDistanceToNow } from "date-fns";
import type * as Html from "effect/ui/html/Html";
import { Menu } from "effect/ui/kit";
import type { Competition } from "@/api/competitions.ts";
import {
  IconCheck,
  IconChevronRight,
  IconClock,
  IconDots,
  IconExternalLink,
  IconLock,
  IconLockOpen,
  IconPlayerPlay,
  IconSettings,
} from "@/components/icons.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toChildren, type UiChild } from "@/components/ui/types.ts";
import { duration } from "@/lib/format.ts";
import { clock, formatIn } from "@/lib/timeZone.ts";
import type { TopicOrder } from "@/lib/topicOrder.ts";
import { AppRoute } from "@/routes/routes.ts";
import { segmentFill, type WindowState } from "./PublishedOverview.logic.ts";

export const pane = "rounded-2xl bg-card shadow-(--pane-shadow) [corner-shape:squircle]";
export const grainPane = "grain-card rounded-2xl [corner-shape:squircle]";
export const quietPane = "rounded-2xl bg-muted/55 [corner-shape:squircle]";

const surfaceByTone: Readonly<Record<"default" | "quiet" | "alert" | "grain", string>> = {
  grain: grainPane,
  quiet: quietPane,
  alert: "rounded-2xl bg-card shadow-(--pane-shadow) ring-1 ring-burn/25 [corner-shape:squircle]",
  default: pane,
};

export const Pane = <M, C extends UiChild<M, any> = never>(
  h: Html.H<M>,
  opts: {
    readonly id: string;
    readonly title?: string | undefined;
    readonly subtitle?: UiChild<M> | undefined;
    readonly action?: UiChild<M> | undefined;
    readonly tone?: "default" | "quiet" | "alert" | "grain" | undefined;
    readonly className?: string | undefined;
    readonly children: C;
  },
) => {
  const tone = opts.tone ?? "default";
  const className = opts.className ?? "";
  const surface = surfaceByTone[tone];

  const hasHeader = Boolean(opts.title || opts.subtitle || opts.action);

  return h.section
    .attr("data-pane", opts.id)
    .class(`${surface} flex min-w-0 flex-col gap-4 p-5 ${className}`)
    .children(
      hasHeader
        ? h.div
            .class("flex min-h-6 flex-wrap items-center justify-between gap-x-3 gap-y-1.5")
            .children(
              opts.title || opts.subtitle
                ? h.div
                    .class("flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5")
                    .children(
                      opts.title
                        ? h.h2
                            .class("text-[13px] font-medium tracking-[-0.01em] text-muted-foreground")
                            .children(opts.title)
                        : null,
                      opts.subtitle ?? null,
                    )
                : h.span,
              opts.action ?? null,
            )
        : null,
      opts.children,
    );
};

export type SpineState = "done" | "now" | "later";

const spineMark: Readonly<Record<SpineState, string>> = {
  done: "bg-leaf text-white",
  now: "bg-blue-hour text-white",
  later: "border-[1.5px] border-dashed border-muted-foreground/50",
};

export function topicsSummaryLabel(topicsCount: number, order: TopicOrder, minutesPerTopic: number | null) {
  if (topicsCount <= 1) {
    return "1 topic";
  }

  if (order === "sequence") {
    return minutesPerTopic
      ? `${topicsCount} topics, one by one (${duration(minutesPerTopic)})`
      : `${topicsCount} topics, one by one`;
  }

  return order === "separately" ? `${topicsCount} topics, scheduled` : `${topicsCount} topics, all at once`;
}

export function closingCopy(iso: string | null, timeZone: string, now: Date) {
  if (!iso) {
    return { short: "No deadline", detail: null };
  }

  const target = new Date(iso);
  const diffMin = Math.max(1, Math.ceil((target.getTime() - now.getTime()) / 60_000));

  if (diffMin < 24 * 60) {
    return { short: `${duration(diffMin)} left`, detail: `closes ${clock(iso, timeZone)}` };
  }

  return {
    short: `Closes ${formatDistanceToNow(target, { addSuffix: true })}`,
    detail: formatIn(iso, timeZone),
  };
}

export const SegmentedBar = <M>(
  h: Html.H<M>,
  opts: { readonly done: number; readonly total: number; readonly maxSegments?: number | undefined },
) => {
  const { segments, filled } = segmentFill(opts.done, opts.total, opts.maxSegments ?? 24);
  const complete = opts.total > 0 && opts.done >= opts.total;

  return h.ol
    .attr("aria-hidden", "true")
    .class("flex gap-1")
    .children(
      ...Array.from({ length: segments }, (_, index) =>
        h.li
          .key(String(index))
          .class(
            `h-1 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-200 motion-safe:ease-out ${
              index < filled ? (complete ? "bg-leaf" : "bg-foreground") : "bg-foreground/10"
            }`,
          ),
      ),
    );
};

export const SpineStep = <M>(
  h: Html.H<M>,
  opts: {
    readonly title: string;
    readonly state: SpineState;
    readonly liveDot?: boolean | undefined;
    readonly last?: boolean | undefined;
    readonly children: UiChild<M>;
  },
) => {
  const liveDot = opts.liveDot ?? false;
  const last = opts.last ?? false;

  return h.li.class("relative flex gap-3 pb-4 last:pb-0").children(
    !last
      ? h.span
          .attr("aria-hidden", "true")
          .class(`absolute top-5 bottom-0 left-[9px] w-px ${opts.state === "done" ? "bg-leaf/40" : "bg-border"}`)
      : null,
    h.span
      .attr("aria-hidden", "true")
      .class(`relative z-10 mt-0.5 grid size-[19px] shrink-0 place-items-center rounded-full ${spineMark[opts.state]}`)
      .children(
        opts.state === "done" ? IconCheck(h, { size: 11, stroke: 3 }) : null,
        opts.state === "now"
          ? h.span
              .attrs(liveDot ? { "data-live": "" } : {})
              .class(`size-1.5 rounded-full ${liveDot ? "bg-white" : "bg-white/90"}`)
          : null,
      ),
    h.div
      .class("flex min-w-0 flex-1 flex-col gap-0.5")
      .children(
        h.span
          .class(
            `text-[13px] leading-5 font-medium ${opts.state === "later" ? "text-muted-foreground" : "text-foreground"}`,
          )
          .children(opts.title),
        h.div.class("text-xs leading-4 text-muted-foreground").children(...toChildren(opts.children)),
      ),
  );
};

export const EventOverflowMenu = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly open: boolean;
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly windowState: WindowState;
    readonly canWrite: boolean;
    readonly showExtendInMenu?: boolean | undefined;
    readonly onOpenChange: (open: boolean) => M;
    readonly onExtendBy15?: M | undefined;
    readonly onRequestReopen: M;
  },
) => {
  const params = { orgSlug: opts.orgSlug, eventSlug: opts.competition.slug };
  const showExtend = Boolean(opts.canWrite && opts.showExtendInMenu && opts.onExtendBy15 !== undefined);
  const showReopen = Boolean(opts.canWrite && opts.windowState === "closed");

  const items: Array<{ readonly value: string; readonly label: string }> = [
    { value: "open-participant-page", label: "Open participant page" },
    { value: "configuration", label: "Configuration" },
  ];

  if (showExtend) {
    items.push({ value: "extend-15", label: "Extend deadline by 15 min" });
  }

  if (showReopen) {
    items.push({ value: "reopen", label: "Reopen submissions" });
  }

  return Menu(h, {
    key: opts.key,
    props: {
      open: opts.open,
      align: "end",
      sideOffset: 8,
      items,
    },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Picked: ({ value }) => {
        if (value === "extend-15" && opts.onExtendBy15 !== undefined) {
          return opts.onExtendBy15;
        }

        if (value === "reopen") {
          return opts.onRequestReopen;
        }

        return undefined;
      },
      Highlighted: () => undefined,
      RequestedQuery: () => undefined,
      Settled: () => undefined,
    },
    view: (menu) =>
      h.div.style({ display: "contents" }).children(
        menu
          .trigger({
            element: h.button
              .attr("data-slot", "menu-trigger")
              .attr("data-variant", "ghost")
              .attr("aria-label", "Event actions")
              .class("size-7 rounded-full p-0 text-muted-foreground hover:text-foreground"),
          })
          .children(IconDots(h, { "aria-hidden": true, size: 16 })),
        menu
          .positioner(
            h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
          )
          ?.children(
            menu.popup(h.div.attr("data-slot", "menu-content").class("min-w-52")).children(
              menu
                .linkItem({
                  element: h.a
                    .attr("data-slot", "menu-item")
                    .attr("href", `/e/${opts.competition.slug}`)
                    .attr("target", "_blank")
                    .attr("rel", "noreferrer"),
                  value: "open-participant-page",
                })
                .children(
                  h.span.attr("data-slot", "menu-item-icon").children(IconExternalLink(h, { size: 15 })),
                  "Open participant page",
                ),
              menu
                .linkItem({
                  element: h.a
                    .attr("data-slot", "menu-item")
                    .attr("href", AppRoute.EventConfiguration.href({ params })),
                  value: "configuration",
                })
                .children(
                  h.span.attr("data-slot", "menu-item-icon").children(IconSettings(h, { size: 15 })),
                  "Configuration",
                ),
              ...(showExtend
                ? [
                    menu.separator(h.div.attr("data-slot", "menu-separator")),
                    menu
                      .item({
                        element: h.div.attr("data-slot", "menu-item"),
                        value: "extend-15",
                      })
                      .children(
                        h.span.attr("data-slot", "menu-item-icon").children(IconClock(h, { size: 15 })),
                        "Extend deadline by 15 min",
                      ),
                  ]
                : []),
              ...(showReopen
                ? [
                    menu.separator(h.div.attr("data-slot", "menu-separator")),
                    menu
                      .item({
                        element: h.div.attr("data-slot", "menu-item"),
                        value: "reopen",
                      })
                      .children(
                        h.span.attr("data-slot", "menu-item-icon").children(IconLockOpen(h, { size: 15 })),
                        "Reopen submissions",
                      ),
                  ]
                : []),
            ),
          ),
      ),
  });
};

export const EventWindowStrip = <M>(
  h: Html.H<M>,
  opts: {
    readonly menuKey: string;
    readonly menuOpen: boolean;
    readonly orgSlug: string;
    readonly competition: Competition;
    readonly windowState: WindowState;
    readonly now: Date;
    readonly canWrite: boolean;
    readonly busy: boolean;
    readonly closedMeta: string;
    readonly extra?: UiChild<M> | undefined;
    readonly children?: UiChild<M> | ReadonlyArray<UiChild<M>> | undefined;
    readonly onMenuOpenChange: (open: boolean) => M;
    readonly onOpenSubmissions: M;
    readonly onExtendBy15: M;
    readonly onRequestClose: M;
    readonly onRequestReopen: M;
  },
) => {
  const params = { orgSlug: opts.orgSlug, eventSlug: opts.competition.slug };
  const closeInfo = closingCopy(opts.competition.closes_at, opts.competition.time_zone, opts.now);
  const stripClass = "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5";

  let bar: UiChild<M>;

  if (opts.windowState === "live") {
    const timing = closeInfo.detail ? `${closeInfo.short} · ${closeInfo.detail}` : closeInfo.short;

    const closesSoon =
      opts.competition.closes_at !== null &&
      new Date(opts.competition.closes_at).getTime() - opts.now.getTime() < 24 * 60 * 60_000;

    bar = h.div.class(stripClass).children(
      h.div
        .class("flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1")
        .children(
          StatusPill(h, { tone: "live", children: "Live" }),
          h.span.class("text-xs text-muted-foreground tabular-nums").children(timing),
        ),
      h.div.class("flex shrink-0 flex-wrap items-center gap-1.5").children(
        opts.extra ?? null,
        opts.extra && opts.canWrite ? h.span.attr("aria-hidden", "true").class("mx-1 h-4 w-px bg-foreground/12") : null,
        opts.canWrite && closesSoon
          ? UiButton(h, {
              variant: "ghost",
              class: "h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground",
              disabled: opts.busy,
              onClick: opts.onExtendBy15,
              children: [IconClock(h, { "aria-hidden": true, size: 14 }), "+15 min"],
            })
          : null,
        opts.canWrite
          ? UiButton(h, {
              variant: "ghost",
              class: "h-7 px-2.5 text-xs text-muted-foreground hover:bg-burn/10 hover:text-burn",
              disabled: opts.busy,
              onClick: opts.onRequestClose,
              children: [IconLock(h, { "aria-hidden": true, size: 14 }), "Close submissions"],
            })
          : null,
        EventOverflowMenu(h, {
          key: opts.menuKey,
          open: opts.menuOpen,
          orgSlug: opts.orgSlug,
          competition: opts.competition,
          windowState: opts.windowState,
          canWrite: opts.canWrite,
          showExtendInMenu: Boolean(opts.competition.closes_at) && !closesSoon,
          onOpenChange: opts.onMenuOpenChange,
          onExtendBy15: opts.onExtendBy15,
          onRequestReopen: opts.onRequestReopen,
        }),
      ),
    );
  } else if (opts.windowState === "before") {
    bar = h.div.class(stripClass).children(
      h.div
        .class("flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1")
        .children(
          StatusPill(h, { tone: "upcoming", children: "Upcoming" }),
          h.span
            .class("text-xs text-muted-foreground tabular-nums")
            .children(
              opts.competition.opens_at
                ? formatIn(opts.competition.opens_at, opts.competition.time_zone)
                : "Opens by hand",
            ),
        ),
      h.div.class("flex shrink-0 items-center gap-1.5").children(
        opts.extra ?? null,
        opts.extra && opts.canWrite ? h.span.attr("aria-hidden", "true").class("mx-1 h-4 w-px bg-foreground/12") : null,
        opts.canWrite
          ? UiButton(h, {
              variant: "solid",
              class: "h-7 px-3 text-xs",
              disabled: opts.busy,
              onClick: opts.onOpenSubmissions,
              children: [IconPlayerPlay(h, { "aria-hidden": true, size: 13 }), "Open submissions"],
            })
          : null,
        EventOverflowMenu(h, {
          key: opts.menuKey,
          open: opts.menuOpen,
          orgSlug: opts.orgSlug,
          competition: opts.competition,
          windowState: opts.windowState,
          canWrite: opts.canWrite,
          onOpenChange: opts.onMenuOpenChange,
          onRequestReopen: opts.onRequestReopen,
        }),
      ),
    );
  } else {
    bar = h.div.class(stripClass).children(
      h.div
        .class("flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1")
        .children(
          StatusPill(h, { tone: "closed", children: "Submissions closed" }),
          h.span.class("text-xs text-muted-foreground tabular-nums").children(opts.closedMeta),
        ),
      h.div.class("flex shrink-0 items-center gap-1.5").children(
        opts.extra ?? null,
        opts.extra ? h.span.attr("aria-hidden", "true").class("mx-1 h-4 w-px bg-foreground/12") : null,
        h.a
          .attr("href", AppRoute.EventParticipants.href({ params }))
          .class(
            "group inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs text-muted-foreground no-underline transition-colors duration-150 hover:bg-muted hover:text-foreground",
          )
          .children(
            "Participants ",
            IconChevronRight(h, {
              "aria-hidden": true,
              size: 13,
              class: "transition-transform duration-150 ease-out group-hover:translate-x-0.5",
            }),
          ),
        EventOverflowMenu(h, {
          key: opts.menuKey,
          open: opts.menuOpen,
          orgSlug: opts.orgSlug,
          competition: opts.competition,
          windowState: opts.windowState,
          canWrite: opts.canWrite,
          onOpenChange: opts.onMenuOpenChange,
          onRequestReopen: opts.onRequestReopen,
        }),
      ),
    );
  }

  return h.section
    .attr("data-pane", "event-slip")
    .class(`${pane} divide-y divide-dashed divide-foreground/12`)
    .children(bar, ...(opts.children !== undefined ? toChildren(opts.children) : []));
};
