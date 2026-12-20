import type * as Html from "effect/ui/html/Html";
import type { LiveEvent } from "@/api/live.ts";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { IconArrowRight, IconChevronRight, IconPhoto } from "@/components/icons.ts";
import { OrgAvatar } from "@/components/OrgAvatar.ts";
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
  portalSummary,
  splitPortalEvents,
} from "./PortalPage.logic.ts";

const elevatedSurface = "grain-card overflow-hidden rounded-3xl [corner-shape:squircle]";

const quietSurface =
  "overflow-hidden rounded-[1.25rem] bg-card/65 shadow-[0_0_0_1px_light-dark(rgb(0_0_0/0.055),rgb(255_255_255/0.06))] [corner-shape:squircle]";

const sectionKickerClass =
  "flex items-center justify-between gap-3 px-1 font-mono text-[0.6875rem] tracking-wider text-muted-foreground uppercase tabular-nums";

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
  const trimmedName = user.name.trim();
  const hasName = trimmedName.length > 0 && trimmedName !== user.email;

  const statParts: Array<string> = [];

  if (summary.totalPhotos > 0) {
    statParts.push(m.portal_photo_count({ count: summary.totalPhotos }));
  }

  if (summary.totalEvents > 0) {
    statParts.push(m.portal_event_count({ count: summary.totalEvents }));
  }

  if (summary.clubs.length > 0) {
    statParts.push(m.portal_club_count({ count: summary.clubs.length }));
  }

  return h.section.class("flex flex-1 flex-col gap-6").children(
    h.header
      .class("mt-1 flex flex-col gap-1.5 px-1")
      .children(
        h.h1
          .class("text-[1.75rem] leading-[1.12] font-semibold tracking-[-0.025em] wrap-break-word text-foreground")
          .children(hasName ? trimmedName : m.portal_title()),
        statParts.length > 0
          ? h.p.class("font-mono text-xs text-muted-foreground tabular-nums").children(statParts.join(" · "))
          : h.p.class("truncate text-sm text-muted-foreground").children(BreakableEmail(h, user.email)),
      ),
    events.length === 0
      ? h.div.class(quietSurface).children(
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
              ? h.section
                  .class("flex flex-col gap-2")
                  .children(
                    h.h2
                      .class(sectionKickerClass)
                      .children(h.span.children(m.portal_group_active()), h.span.children(String(active.length))),
                    h.ul
                      .class(`${elevatedSurface} divide-y divide-dashed divide-foreground/12`)
                      .children(
                        ...active.map((event) =>
                          h.li.key(event.participant_id).children(ActiveEventRow(h, { event, now, locale })),
                        ),
                      ),
                  )
              : null,
            past.length > 0
              ? h.section
                  .class("flex flex-col gap-2")
                  .children(
                    h.h2
                      .class(sectionKickerClass)
                      .children(h.span.children(m.portal_group_past()), h.span.children(String(past.length))),
                    h.ul
                      .class(`${quietSurface} divide-y divide-foreground/[0.06]`)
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

// Open participant voting takes priority in a tactile grain card with a primary CTA.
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
    return h.section
      .class(
        `${elevatedSurface} flex flex-col gap-4 px-5 pt-4.5 pb-5 transition-[opacity,transform] duration-250 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5`,
      )
      .children(
        h.div
          .class("flex flex-col gap-1")
          .children(
            h.div
              .class(
                "flex items-center justify-between gap-3 font-mono text-[0.6875rem] tracking-wider text-muted-foreground uppercase tabular-nums",
              )
              .children(
                h.span
                  .class("inline-flex items-center gap-1.5 text-safelight-ink")
                  .children(
                    h.span
                      .attr("aria-hidden", "true")
                      .attr("data-live", "")
                      .class("size-1.5 shrink-0 rounded-full bg-safelight"),
                    m.live_voting_open(),
                  ),
                single.ballot.closes_at
                  ? h.span.class("shrink-0").children(formatClose(single.ballot.closes_at, single.ballot.time_zone))
                  : null,
              ),
            h.h2
              .class("mt-0.5 text-lg leading-snug font-semibold tracking-[-0.015em] text-foreground")
              .children(single.ballot.competition_name),
            h.p
              .class("text-sm text-muted-foreground")
              .children(`${single.ballot.name || m.vote_title()} · ${single.organizationName}`),
          ),
        UiLinkButton(h, {
          variant: "solid",
          href: AppRoute.EventVote.href({ params: { slug: single.slug, ballotId: single.ballot.id } }),
          class: "group h-11.5 w-full gap-2 text-[0.9375rem] no-underline",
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

  return h.section.class("flex flex-col gap-2").children(
    h.h2
      .class(sectionKickerClass)
      .children(
        h.span
          .class("inline-flex items-center gap-1.5 text-safelight-ink")
          .children(
            h.span
              .attr("aria-hidden", "true")
              .attr("data-live", "")
              .class("size-1.5 shrink-0 rounded-full bg-safelight"),
            m.live_voting_open(),
          ),
        h.span.children(String(ballots.length)),
      ),
    h.ul
      .class(
        `${elevatedSurface} divide-y divide-dashed divide-foreground/12 transition-[opacity,transform] duration-250 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5`,
      )
      .children(
        ...ballots.map(({ ballot, slug, organizationName }) =>
          h.li
            .key(ballot.id)
            .class("flex items-center justify-between gap-3 px-4.5 py-4")
            .children(
              h.div
                .class("flex min-w-0 flex-col gap-0.5")
                .children(
                  h.span
                    .class("truncate text-[0.9375rem] leading-snug font-semibold tracking-[-0.01em] text-foreground")
                    .children(ballot.competition_name),
                  h.span
                    .class("truncate text-[0.8125rem] text-muted-foreground")
                    .children(`${ballot.name || m.vote_title()} · ${organizationName}`),
                  ballot.closes_at
                    ? h.span
                        .class("mt-0.5 font-mono text-[0.6875rem] text-muted-foreground tabular-nums")
                        .children(m.live_until({ at: formatClose(ballot.closes_at, ballot.time_zone) }))
                    : null,
                ),
              UiLinkButton(h, {
                variant: "solid",
                href: AppRoute.EventVote.href({ params: { slug, ballotId: ballot.id } }),
                class: "group h-9 shrink-0 gap-1 px-3.5 text-xs no-underline",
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
      "group flex items-center justify-between gap-3.5 px-4.5 py-4 no-underline transition-colors duration-150 ease-out focus-visible:bg-foreground/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-foreground/[0.06] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-foreground/[0.03]",
    )
    .children(
      h.span.class("flex min-w-0 items-center gap-3").children(
        OrgAvatar(h, {
          name: event.organization.name,
          avatarUrl: event.organization.avatar_url,
          class: "size-9 rounded-xl text-sm [corner-shape:squircle]",
        }),
        h.span
          .class("flex min-w-0 flex-col gap-0.5")
          .children(
            h.span
              .class("text-[0.9375rem] leading-snug font-semibold tracking-[-0.01em] text-foreground")
              .children(event.name),
            h.span.class("text-[0.8125rem] text-muted-foreground").children(event.organization.name),
            h.span
              .class("mt-1 flex items-center gap-1.5 font-mono text-[0.6875rem] text-muted-foreground tabular-nums")
              .children(dot, when),
          ),
      ),
      h.span.class("flex shrink-0 items-center gap-1.5 text-muted-foreground").children(
        event.submission_count > 0
          ? h.span
              .class("font-mono text-xs tabular-nums")
              .children(m.portal_photo_count({ count: event.submission_count }))
          : null,
        IconChevronRight(h, {
          size: 16,
          class:
            "text-muted-foreground/45 transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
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
  const subtitle = date ? `${event.organization.name} · ${date}` : event.organization.name;

  return h.a
    .attr("href", AppRoute.PortalEvent.href({ params: { slug: event.slug } }))
    .class(
      "group flex items-center justify-between gap-3.5 px-4.5 py-3.5 no-underline transition-colors duration-150 ease-out focus-visible:bg-foreground/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-foreground/[0.06] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-foreground/[0.03]",
    )
    .children(
      h.span.class("flex min-w-0 items-center gap-3").children(
        OrgAvatar(h, {
          name: event.organization.name,
          avatarUrl: event.organization.avatar_url,
          class: "size-8 rounded-lg text-xs [corner-shape:squircle]",
        }),
        h.span
          .class("flex min-w-0 flex-col gap-0.5")
          .children(
            h.span
              .class("truncate text-[0.9375rem] leading-snug font-medium tracking-[-0.01em] text-foreground")
              .children(event.name),
            h.span.class("truncate text-[0.8125rem] text-muted-foreground tabular-nums").children(subtitle),
          ),
      ),
      h.span.class("flex shrink-0 items-center gap-1.5 text-muted-foreground").children(
        event.submission_count > 0
          ? h.span
              .class("font-mono text-xs tabular-nums")
              .children(m.portal_photo_count({ count: event.submission_count }))
          : null,
        IconChevronRight(h, {
          size: 16,
          class:
            "text-muted-foreground/45 transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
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
