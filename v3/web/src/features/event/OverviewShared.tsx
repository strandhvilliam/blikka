import { IconCheck, IconChevronRight, IconClock, IconDots, IconLock, IconPlayerPlay } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import type { ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import type { Competition } from "@/api/competitions.ts";
import { StatusPill } from "@/components/StatusPill.tsx";
import { duration } from "@/lib/format.ts";
import { clock, formatIn } from "@/lib/timeZone.ts";
import type { TopicOrder } from "@/lib/topicOrder.ts";
import { segmentFill, type WindowState } from "./PublishedOverview.logic.ts";

export const pane = "rounded-2xl bg-card shadow-(--pane-shadow) [corner-shape:squircle]";
export const grainPane = "grain-card rounded-2xl [corner-shape:squircle]";
export const quietPane = "rounded-2xl bg-muted/55 [corner-shape:squircle]";

export function Pane({
  id,
  title,
  subtitle,
  action,
  tone = "default",
  className = "",
  children,
}: {
  id: string;
  title?: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  tone?: "default" | "quiet" | "alert" | "grain";
  className?: string;
  children: ReactNode;
}) {
  const surface =
    tone === "grain"
      ? grainPane
      : tone === "quiet"
        ? quietPane
        : tone === "alert"
          ? "rounded-2xl bg-card shadow-(--pane-shadow) ring-1 ring-burn/25 [corner-shape:squircle]"
          : pane;

  return (
    <section data-pane={id} className={`${surface} flex min-w-0 flex-col gap-4 p-5 ${className}`}>
      {(title || subtitle || action) && (
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          {title || subtitle ? (
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
              {title && <h2 className="text-[13px] font-medium tracking-[-0.01em] text-muted-foreground">{title}</h2>}
              {subtitle}
            </div>
          ) : (
            <span />
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export type SpineState = "done" | "now" | "later";

const spineMark: Record<SpineState, string> = {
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
      ? `${topicsCount} · One by one (${duration(minutesPerTopic)})`
      : `${topicsCount} · One by one`;
  }

  return order === "separately" ? `${topicsCount} · Scheduled` : `${topicsCount} · All at once`;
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

export function SegmentedBar({ done, total, maxSegments = 24 }: { done: number; total: number; maxSegments?: number }) {
  const { segments, filled } = segmentFill(done, total, maxSegments);
  const complete = total > 0 && done >= total;

  return (
    <ol aria-hidden className="flex gap-1">
      {Array.from({ length: segments }, (_, index) => (
        <li
          key={index}
          className={`h-1 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-200 motion-safe:ease-out ${
            index < filled ? (complete ? "bg-leaf" : "bg-foreground") : "bg-foreground/10"
          }`}
        />
      ))}
    </ol>
  );
}

export function SpineStep({
  title,
  state,
  liveDot = false,
  last = false,
  children,
}: {
  title: string;
  state: SpineState;
  liveDot?: boolean;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      {!last && (
        <span
          aria-hidden
          className={`absolute top-5 bottom-0 left-[9px] w-px ${state === "done" ? "bg-leaf/40" : "bg-border"}`}
        />
      )}
      <span
        aria-hidden
        className={`relative z-10 mt-0.5 grid size-[19px] shrink-0 place-items-center rounded-full ${spineMark[state]}`}
      >
        {state === "done" && <IconCheck size={11} stroke={3} />}
        {state === "now" && (
          <span
            data-live={liveDot ? "" : undefined}
            className={`size-1.5 rounded-full ${liveDot ? "bg-white" : "bg-white/90"}`}
          />
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={`text-[13px] leading-5 font-medium ${state === "later" ? "text-muted-foreground" : "text-foreground"}`}
        >
          {title}
        </span>
        <div className="text-xs leading-4 text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

export function EventOverflowMenu({
  competition,
  windowState,
  canWrite,
  showExtendInMenu = false,
  onExtendBy15,
  onRequestReopen,
}: {
  competition: Competition;
  windowState: WindowState;
  canWrite: boolean;
  showExtendInMenu?: boolean;
  onExtendBy15?: () => void;
  onRequestReopen: () => void;
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  return (
    <Menu>
      <MenuTrigger
        data-variant="ghost"
        aria-label="Event actions"
        className="size-7 rounded-full p-0 text-muted-foreground hover:text-foreground"
      >
        <IconDots aria-hidden size={16} />
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem render={<a href={`/e/${competition.slug}`} target="_blank" rel="noreferrer" />}>
          Open participant page
        </MenuItem>
        <MenuItem render={<Link to="/dashboard/$organizationId/events/$competitionId/configuration" params={params} />}>
          Configuration
        </MenuItem>
        {canWrite && showExtendInMenu && onExtendBy15 && (
          <>
            <MenuSeparator />
            <MenuItem onSelect={onExtendBy15}>Extend deadline by 15 min</MenuItem>
          </>
        )}
        {canWrite && windowState === "closed" && (
          <>
            <MenuSeparator />
            <MenuItem onSelect={onRequestReopen}>Reopen submissions</MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}

export function EventWindowStrip({
  competition,
  windowState,
  now,
  canWrite,
  busy,
  closedMeta,
  extra,
  children,
  onOpenSubmissions,
  onExtendBy15,
  onRequestClose,
  onRequestReopen,
}: {
  competition: Competition;
  windowState: WindowState;
  now: Date;
  canWrite: boolean;
  busy: boolean;
  closedMeta: string;
  extra?: ReactNode;
  children?: ReactNode;
  onOpenSubmissions: () => void;
  onExtendBy15: () => void;
  onRequestClose: () => void;
  onRequestReopen: () => void;
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const closeInfo = closingCopy(competition.closes_at, competition.time_zone, now);
  const stripClass = "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5";

  let bar: ReactNode;

  if (windowState === "live") {
    const timing = closeInfo.detail ? `${closeInfo.short} · ${closeInfo.detail}` : closeInfo.short;

    const closesSoon =
      competition.closes_at !== null && new Date(competition.closes_at).getTime() - now.getTime() < 24 * 60 * 60_000;

    bar = (
      <div className={stripClass}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <StatusPill tone="live">Live</StatusPill>
          <span className="text-xs text-muted-foreground tabular-nums">{timing}</span>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {extra}
          {extra && canWrite && <span aria-hidden className="mx-1 h-4 w-px bg-foreground/12" />}
          {canWrite && closesSoon && (
            <Button
              data-variant="ghost"
              className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              disabled={busy}
              onClick={onExtendBy15}
            >
              <IconClock aria-hidden size={14} />
              +15 min
            </Button>
          )}
          {canWrite && (
            <Button
              data-variant="ghost"
              className="h-7 px-2.5 text-xs text-muted-foreground hover:bg-burn/10 hover:text-burn"
              disabled={busy}
              onClick={onRequestClose}
            >
              <IconLock aria-hidden size={14} />
              Close submissions
            </Button>
          )}
          <EventOverflowMenu
            competition={competition}
            windowState={windowState}
            canWrite={canWrite}
            showExtendInMenu={Boolean(competition.closes_at) && !closesSoon}
            onExtendBy15={onExtendBy15}
            onRequestReopen={onRequestReopen}
          />
        </div>
      </div>
    );
  } else if (windowState === "before") {
    bar = (
      <div className={stripClass}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <StatusPill tone="upcoming">Upcoming</StatusPill>
          <span className="text-xs text-muted-foreground tabular-nums">
            {competition.opens_at ? formatIn(competition.opens_at, competition.time_zone) : "Opens by hand"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {extra}
          {extra && canWrite && <span aria-hidden className="mx-1 h-4 w-px bg-foreground/12" />}
          {canWrite && (
            <Button data-variant="solid" className="h-7 px-3 text-xs" disabled={busy} onClick={onOpenSubmissions}>
              <IconPlayerPlay aria-hidden size={13} />
              Open submissions
            </Button>
          )}
          <EventOverflowMenu
            competition={competition}
            windowState={windowState}
            canWrite={canWrite}
            onRequestReopen={onRequestReopen}
          />
        </div>
      </div>
    );
  } else {
    bar = (
      <div className={stripClass}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <StatusPill tone="closed">Submissions closed</StatusPill>
          <span className="text-xs text-muted-foreground tabular-nums">{closedMeta}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {extra}
          {extra && <span aria-hidden className="mx-1 h-4 w-px bg-foreground/12" />}
          <Link
            to="/dashboard/$organizationId/events/$competitionId/participants"
            params={params}
            className="group inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs text-muted-foreground no-underline transition-colors duration-150 hover:bg-muted hover:text-foreground"
          >
            Participants{" "}
            <IconChevronRight
              aria-hidden
              size={13}
              className="transition-transform duration-150 ease-out group-hover:translate-x-0.5"
            />
          </Link>
          <EventOverflowMenu
            competition={competition}
            windowState={windowState}
            canWrite={canWrite}
            onRequestReopen={onRequestReopen}
          />
        </div>
      </div>
    );
  }

  return (
    <section data-pane="event-slip" className={`${pane} divide-y divide-dashed divide-foreground/12`}>
      {bar}
      {children}
    </section>
  );
}
