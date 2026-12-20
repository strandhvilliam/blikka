import type * as Html from "effect/ui/html/Html";
import type { LiveEvent } from "@/api/live.ts";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { IconArrowRight, IconChevronRight, IconPhoto } from "@/components/icons.ts";
import { UiLinkButton } from "@/components/ui/kit.ts";
import { clockTime } from "@/lib/timeZone.ts";
import { windowDot, windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale, type Locale } from "@/paraglide/runtime.js";
import { AppRoute } from "@/routes/routes.ts";
import type { PortalUser } from "./PortalAccountPopover.ts";
import {
  eventMonthYear,
  openPortalBallots,
  type PortalBallot,
  type PortalSummary,
  portalSummary,
  splitPortalEvents,
} from "./PortalPage.logic.ts";

const groupedSurface = "overflow-hidden rounded-3xl bg-card [corner-shape:squircle]";

export const PortalHome = <M>(
  h: Html.H<M>,
  opts: {
    readonly user: PortalUser;
    readonly events: ReadonlyArray<LiveEvent>;
    readonly ballots: ReadonlyArray<PortalBallot["ballot"]>;
    readonly now: Date;
  },
) => {
  const { user, events, ballots, now } = opts;
  const locale = getLocale();
  const { active, past } = splitPortalEvents(events, now);
  const pendingBallots = openPortalBallots(ballots, events, now);
  const summary = portalSummary(events, locale);
  const showPastHeading = active.length > 0 || pendingBallots.length > 0;
  const trimmedName = user.name.trim();
  const hasName = trimmedName.length > 0 && trimmedName !== user.email;

  return h.section.class("flex flex-1 flex-col gap-6").children(
    h.div
      .class("flex flex-col gap-3.5")
      .children(
        h.header
          .class("mt-1 flex flex-col gap-0.5 px-1")
          .children(
            h.h1
              .class("text-[1.75rem] leading-[1.12] font-semibold tracking-[-0.025em] wrap-break-word text-foreground")
              .children(hasName ? trimmedName : m.portal_title()),
            h.p
              .class("truncate text-sm text-muted-foreground")
              .children(
                BreakableEmail(h, user.email),
                summary.sinceLabel ? ` · ${m.portal_member_since({ date: summary.sinceLabel })}` : "",
              ),
          ),
        events.length > 0 ? PortalSummaryCard(h, summary) : null,
      ),
    events.length === 0
      ? h.div.class(groupedSurface).children(
          EmptyState(h, {
            icon: IconPhoto,
            title: m.portal_empty_title(),
            description: m.portal_empty_body(),
          }),
        )
      : h.div
          .class("flex flex-col gap-6")
          .children(
            pendingBallots.length > 0 ? PortalVotingSection(h, { ballots: pendingBallots, now, locale }) : null,
            active.length > 0
              ? h.ul
                  .class(`${groupedSurface} divide-y divide-foreground/[0.06]`)
                  .children(
                    ...active.map((event) =>
                      h.li.key(event.participant_id).children(ActiveEventRow(h, { event, now, locale })),
                    ),
                  )
              : null,
            past.length > 0
              ? h.section
                  .class("flex flex-col gap-2")
                  .children(
                    showPastHeading
                      ? h.h2.class("px-4 text-sm font-medium text-muted-foreground").children(m.portal_group_past())
                      : null,
                    h.ul
                      .class(`${groupedSurface} divide-y divide-foreground/[0.06]`)
                      .children(
                        ...past.map((event) =>
                          h.li.key(event.participant_id).children(PastEventRow(h, { event, locale })),
                        ),
                      ),
                  )
              : null,
          ),
  );
};

const PortalSummaryCard = <M>(h: Html.H<M>, summary: PortalSummary) => {
  const hasAnyPhotos = summary.clubs.some((club) => club.photos > 0);

  return h.div.class(`${groupedSurface} divide-y divide-foreground/[0.06]`).children(
    h.dl
      .class("grid grid-cols-3 divide-x divide-foreground/[0.06] tabular-nums")
      .children(
        h.div
          .class("flex flex-col gap-0.5 px-4 py-3.5")
          .children(
            h.dt
              .class("order-2 text-xs text-muted-foreground")
              .children(m.portal_stat_photos({ count: summary.totalPhotos })),
            h.dd
              .class("order-1 text-[1.25rem] leading-tight font-semibold tracking-[-0.02em] text-foreground")
              .children(String(summary.totalPhotos)),
          ),
        h.div
          .class("flex flex-col gap-0.5 px-4 py-3.5")
          .children(
            h.dt
              .class("order-2 text-xs text-muted-foreground")
              .children(m.portal_stat_events({ count: summary.totalEvents })),
            h.dd
              .class("order-1 text-[1.25rem] leading-tight font-semibold tracking-[-0.02em] text-foreground")
              .children(String(summary.totalEvents)),
          ),
        h.div
          .class("flex flex-col gap-0.5 px-4 py-3.5")
          .children(
            h.dt
              .class("order-2 text-xs text-muted-foreground")
              .children(m.portal_stat_clubs({ count: summary.clubs.length })),
            h.dd
              .class("order-1 text-[1.25rem] leading-tight font-semibold tracking-[-0.02em] text-foreground")
              .children(String(summary.clubs.length)),
          ),
      ),
    summary.clubs.length > 0
      ? h.ul
          .class(
            `grid gap-x-4 gap-y-1.5 px-4 py-3 text-xs ${
              hasAnyPhotos ? "grid-cols-[minmax(0,1fr)_auto_auto]" : "grid-cols-[minmax(0,1fr)_auto]"
            }`,
          )
          .children(
            ...summary.clubs.map((club) =>
              h.li
                .key(club.name)
                .class("col-span-full grid grid-cols-subgrid items-baseline")
                .children(
                  h.span.class("truncate font-medium text-foreground").children(club.name),
                  h.span
                    .class("text-right text-muted-foreground tabular-nums")
                    .children(m.portal_event_count({ count: club.events })),
                  hasAnyPhotos
                    ? h.span
                        .class("text-right text-muted-foreground tabular-nums")
                        .children(club.photos > 0 ? m.portal_photo_count({ count: club.photos }) : "")
                    : null,
                ),
            ),
          )
      : null,
  );
};

// Open participant voting sits at the top in the same flat inset surface, title first, no eyebrow.
const PortalVotingSection = <M>(
  h: Html.H<M>,
  opts: {
    readonly ballots: ReadonlyArray<PortalBallot>;
    readonly now: Date;
    readonly locale: Locale;
  },
) => {
  const { ballots, now, locale } = opts;
  const single = ballots.length === 1 ? ballots[0] : null;
  const formatClose = (iso: string, zone: string) => clockTime(iso, { zone, locale, now });

  if (single) {
    return h.div
      .class(
        `${groupedSurface} flex flex-col gap-3.5 p-4 transition-[opacity,transform] duration-250 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5`,
      )
      .children(
        h.div
          .class("flex flex-col gap-1")
          .children(
            h.div
              .class("flex items-baseline justify-between gap-3")
              .children(
                h.h2
                  .class("truncate text-base leading-snug font-semibold tracking-[-0.015em]")
                  .children(single.ballot.competition_name),
                single.ballot.closes_at
                  ? h.span
                      .class("shrink-0 text-xs text-muted-foreground tabular-nums")
                      .children(m.live_until({ at: formatClose(single.ballot.closes_at, single.ballot.time_zone) }))
                  : null,
              ),
            h.p
              .class("flex items-center gap-1.5 text-sm text-muted-foreground")
              .children(
                h.span
                  .attr("aria-hidden", "true")
                  .attr("data-live", "")
                  .class("size-1.5 shrink-0 rounded-full bg-safelight"),
                h.span.class("truncate").children(`${single.ballot.name || m.vote_title()} · ${m.live_voting_open()}`),
              ),
          ),
        UiLinkButton(h, {
          href: AppRoute.EventVote.href({ params: { slug: single.slug, ballotId: single.ballot.id } }),
          class: "group h-11 w-full gap-2 text-sm font-medium no-underline",
          children: [
            m.live_vote_now(),
            IconArrowRight(h, {
              size: 16,
              class:
                "transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
            }),
          ],
        }),
      );
  }

  return h.ul
    .class(
      `${groupedSurface} divide-y divide-foreground/[0.06] transition-[opacity,transform] duration-250 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5`,
    )
    .children(
      ...ballots.map(({ ballot, slug }) =>
        h.li
          .key(ballot.id)
          .class("flex items-center justify-between gap-3 px-4 py-3.5")
          .children(
            h.div
              .class("flex min-w-0 flex-col gap-0.5")
              .children(
                h.span
                  .class("truncate text-[0.9375rem] leading-snug font-semibold tracking-[-0.01em] text-foreground")
                  .children(ballot.competition_name),
                h.span
                  .class("flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums")
                  .children(
                    h.span
                      .attr("aria-hidden", "true")
                      .attr("data-live", "")
                      .class("size-1.5 shrink-0 rounded-full bg-safelight"),
                    h.span
                      .class("truncate")
                      .children(
                        `${ballot.name || m.vote_title()}${
                          ballot.closes_at
                            ? ` · ${m.live_until({ at: formatClose(ballot.closes_at, ballot.time_zone) })}`
                            : ""
                        }`,
                      ),
                  ),
              ),
            UiLinkButton(h, {
              href: AppRoute.EventVote.href({ params: { slug, ballotId: ballot.id } }),
              class: "group h-9 shrink-0 gap-1 px-3.5 text-xs font-medium no-underline",
              children: [
                m.live_vote(),
                IconChevronRight(h, {
                  size: 14,
                  class:
                    "transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
                }),
              ],
            }),
          ),
      ),
    );
};

const ActiveEventRow = <M>(
  h: Html.H<M>,
  opts: {
    readonly event: LiveEvent;
    readonly now: Date;
    readonly locale: Locale;
  },
) => {
  const { event, now, locale } = opts;
  const state = windowState(event, now);
  const when = whenLabel(event, now, locale);
  let dot = h.span.attr("aria-hidden", "true").class(`size-1.5 shrink-0 rounded-full ${windowDot[state]}`);

  if (state === "open") {
    dot = dot.attr("data-live", "");
  }

  return h.a
    .attr("href", AppRoute.PortalEvent.href({ params: { slug: event.slug } }))
    .class(
      "group flex items-center justify-between gap-3 px-4 py-3.5 no-underline transition-colors duration-150 ease-out focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-muted/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/45",
    )
    .children(
      h.span
        .class("flex min-w-0 flex-col gap-0.5")
        .children(
          h.span
            .class("truncate text-[0.9375rem] leading-snug font-semibold tracking-[-0.01em] text-foreground")
            .children(event.name),
          h.span
            .class("flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums")
            .children(dot, h.span.class("truncate").children(`${event.organization_name} · ${when}`)),
        ),
      h.span.class("flex shrink-0 items-center gap-1.5 text-muted-foreground").children(
        event.submission_count > 0
          ? h.span.class("text-sm tabular-nums").children(m.portal_photo_count({ count: event.submission_count }))
          : null,
        IconChevronRight(h, {
          size: 16,
          class:
            "text-muted-foreground/50 transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
        }),
      ),
    );
};

const PastEventRow = <M>(
  h: Html.H<M>,
  opts: {
    readonly event: LiveEvent;
    readonly locale: Locale;
  },
) => {
  const { event, locale } = opts;
  const date = eventMonthYear(event, locale);
  const subtitle = date ? `${event.organization_name} · ${date}` : event.organization_name;

  return h.a
    .attr("href", AppRoute.PortalEvent.href({ params: { slug: event.slug } }))
    .class(
      "group flex items-center justify-between gap-3 px-4 py-3.5 no-underline transition-colors duration-150 ease-out focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-muted/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/45",
    )
    .children(
      h.span
        .class("flex min-w-0 flex-col gap-0.5")
        .children(
          h.span
            .class("truncate text-[0.9375rem] leading-snug font-semibold tracking-[-0.01em] text-foreground")
            .children(event.name),
          h.span.class("truncate text-sm text-muted-foreground tabular-nums").children(subtitle),
        ),
      h.span.class("flex shrink-0 items-center gap-1.5 text-muted-foreground").children(
        event.submission_count > 0
          ? h.span.class("text-sm tabular-nums").children(m.portal_photo_count({ count: event.submission_count }))
          : null,
        IconChevronRight(h, {
          size: 16,
          class:
            "text-muted-foreground/50 transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
        }),
      ),
    );
};

const whenLabel = (event: LiveEvent, now: Date, locale: Locale) => {
  const state = windowState(event, now);
  const at = (iso: string) => clockTime(iso, { zone: event.time_zone, locale, now });

  if (state === "open") {
    return event.closes_at ? m.portal_open_until({ at: at(event.closes_at) }) : m.portal_open_now();
  }

  return event.opens_at ? m.portal_starts({ at: at(event.opens_at) }) : m.portal_not_started();
};
