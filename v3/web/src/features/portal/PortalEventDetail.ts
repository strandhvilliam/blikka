import type * as Html from "effect/ui/html/Html";
import type { Ballot } from "@/api/ballots.ts";
import { type ContactSheet, paperSizeLabel } from "@/api/contactSheets.ts";
import type { LiveCompetition, LiveParticipant, LiveTopic } from "@/api/live.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { IconArrowLeft, IconArrowRight, IconDownload, IconPhoto } from "@/components/icons.ts";
import { OrgAvatar } from "@/components/OrgAvatar.ts";
import { SponsorStrip } from "@/components/SponsorStrip.ts";
import { UiLinkButton } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { VotingCard } from "@/components/VotingCard.ts";
import { formatBytes, position } from "@/lib/format.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { clockTime } from "@/lib/timeZone.ts";
import { windowDot, windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { AppRoute } from "@/routes/routes.ts";
import {
  buildSubmittedItems,
  PortalEventMessage,
  type PortalEventModel,
  PortalEventPageDef,
} from "./PortalEvent.def.ts";
import { PhotoCarouselFragment } from "./PortalEventCarousel.ts";
import { PhotoLightboxFragment } from "./PortalEventLightbox.ts";

const LedgerRow = <M>(
  h: Html.H<M>,
  opts: {
    readonly label: string;
    readonly children: UiChild<M>;
  },
) =>
  h.div
    .class("flex items-center justify-between gap-4 py-3")
    .children(
      h.dt.class("shrink-0 text-sm font-medium text-foreground").children(opts.label),
      h.dd.class("min-w-0 text-end").children(opts.children),
    );

export const NotInEventFragment = PortalEventPageDef.fragment((h, competition: LiveCompetition) =>
  h.section.class("flex flex-1 flex-col gap-5").children(
    UiLinkButton(h, {
      href: AppRoute.PortalIndex.href({}),
      "aria-label": m.portal_title(),
      class: "shrink-0 self-start [--button-bg:var(--ui-card)]",
      children: IconArrowLeft(h, { size: 16 }),
    }),
    h.div.class("rounded-3xl bg-card [corner-shape:squircle]").children(
      EmptyState(h, {
        icon: IconPhoto,
        title: competition.name,
        description: m.portal_not_in_event(),
      }),
    ),
  ),
);

export const EventDetailFragment = PortalEventPageDef.fragment(
  (
    h,
    opts: {
      readonly competition: LiveCompetition;
      readonly participant: LiveParticipant;
      readonly topics: ReadonlyArray<LiveTopic>;
      readonly ballots: ReadonlyArray<Ballot>;
      readonly contactSheets: ReadonlyArray<ContactSheet>;
      readonly downloadingSheet: boolean;
      readonly now: Date;
      readonly model: PortalEventModel;
    },
  ) => {
    const { competition, participant, topics, ballots, contactSheets, downloadingSheet, now, model } = opts;
    const readySheets = contactSheets.filter((sheet) => sheet.status === "ready");
    const locale = getLocale();
    const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });
    const items = buildSubmittedItems(topics);
    const done = items.filter((item) => item.topic.status === "done").length;
    const total = items.length;
    const state = windowState(competition, now);
    const openBallots = ballots.filter((ballot) => roundState(ballot, now) === "Open");
    const closedBallots = ballots.filter((ballot) => roundState(ballot, now) === "Closed");

    const windowRow =
      state === "open" && competition.closes_at
        ? { label: m.portal_closes(), value: at(competition.closes_at) }
        : state === "not-open" && competition.opens_at
          ? { label: m.portal_opens(), value: at(competition.opens_at) }
          : null;

    const showNumber = competition.reference_mode === "typed" || participant.added_in_advance;
    const numberValue = showNumber ? formatReference(competition, participant.reference) : null;
    const className = competition.classes.find((group) => group.id === participant.class_id)?.name ?? null;
    const divisionName = competition.divisions.find((group) => group.id === participant.division_id)?.name ?? null;
    const canGoLive = state !== "closed" && (total === 0 || done < total);

    const hasLedgerRows =
      total > 0 || windowRow !== null || numberValue !== null || className !== null || divisionName !== null;

    let liveDot = h.span.attr("aria-hidden", "true").class(`size-1.5 shrink-0 rounded-full ${windowDot[state]}`);

    if (state === "open") {
      liveDot = liveDot.attr("data-live", "");
    }

    return h.section.class("flex flex-1 flex-col gap-5").children(
      h.header.class("flex items-center gap-2.5").children(
        UiLinkButton(h, {
          href: AppRoute.PortalIndex.href({}),
          "aria-label": m.portal_title(),
          class: "shrink-0 [--button-bg:var(--ui-card)]",
          children: IconArrowLeft(h, { size: 16 }),
        }),
        h.div.class("min-w-0 flex-1").children(
          h.h1.class("truncate text-lg leading-tight font-semibold tracking-[-0.02em]").children(competition.name),
          h.p.class("flex items-center gap-1.5 truncate text-xs text-muted-foreground").children(
            competition.organization.avatar_url
              ? OrgAvatar(h, {
                  name: competition.organization.name,
                  avatarUrl: competition.organization.avatar_url,
                  class: "size-4 rounded text-[9px]",
                })
              : null,
            h.span.class("truncate").children(competition.organization.name),
          ),
        ),
      ),
      hasLedgerRows || canGoLive || readySheets.length > 0
        ? h.div.class("overflow-hidden rounded-3xl bg-card [corner-shape:squircle]").children(
            hasLedgerRows
              ? h.dl.class("divide-y divide-foreground/[0.06] px-4").children(
                  total > 0
                    ? LedgerRow(h, {
                        label: m.portal_handed_in(),
                        children: h.span
                          .class("font-mono text-xs tracking-[0.04em] tabular-nums")
                          .children(
                            h.span.class("font-medium text-foreground").children(position(done)),
                            h.span.class("mx-1 text-muted-foreground/45").children("/"),
                            h.span.class("text-muted-foreground").children(position(total)),
                          ),
                      })
                    : null,
                  windowRow
                    ? LedgerRow(h, {
                        label: windowRow.label,
                        children: h.span
                          .class(
                            "font-mono text-xs font-medium tracking-[0.04em] text-foreground uppercase tabular-nums",
                          )
                          .children(windowRow.value),
                      })
                    : null,
                  numberValue
                    ? LedgerRow(h, {
                        label: m.live_your_number(),
                        children: h.span
                          .class(
                            "font-mono text-xs font-medium tracking-[0.06em] text-foreground uppercase tabular-nums",
                          )
                          .children(numberValue),
                      })
                    : null,
                  className
                    ? LedgerRow(h, {
                        label: m.live_entry_class(),
                        children: h.span.class("truncate text-sm text-muted-foreground").children(className),
                      })
                    : null,
                  divisionName
                    ? LedgerRow(h, {
                        label: m.live_entry_division(),
                        children: h.span.class("truncate text-sm text-muted-foreground").children(divisionName),
                      })
                    : null,
                )
              : null,
            canGoLive
              ? h.a
                  .attr("href", AppRoute.EventLive.href({ params: { slug: competition.slug } }))
                  .class(
                    `group flex items-center justify-between gap-3 px-4 py-3.5 text-sm font-medium text-foreground no-underline transition-colors duration-150 ease focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-muted/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/45 ${
                      hasLedgerRows ? "border-t border-foreground/[0.06]" : ""
                    }`,
                  )
                  .children(
                    h.span.class("flex items-center gap-2").children(liveDot, m.portal_go_to_live()),
                    IconArrowRight(h, {
                      size: 16,
                      class:
                        "shrink-0 text-muted-foreground transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
                    }),
                  )
              : null,
            ...readySheets.map((sheet, index) =>
              h.button
                .key(sheet.id)
                .attr("type", "button")
                .attr("disabled", downloadingSheet ? "" : undefined)
                .on("click", PortalEventMessage.ClickedDownloadContactSheet({ sheetId: sheet.id }))
                .class(
                  `flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-start text-sm font-medium text-foreground transition-colors duration-150 ease focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-muted/80 disabled:cursor-wait disabled:opacity-60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/45 ${
                    hasLedgerRows || canGoLive || index > 0 ? "border-t border-foreground/[0.06]" : ""
                  }`,
                )
                .children(
                  h.span
                    .class("flex min-w-0 items-center gap-2")
                    .children(
                      IconDownload(h, { size: 16, class: "shrink-0 text-muted-foreground" }),
                      h.span
                        .class("truncate")
                        .children(
                          downloadingSheet
                            ? m.portal_contact_sheet_downloading()
                            : m.portal_contact_sheet_download({ paper: paperSizeLabel(sheet.paper_size) }),
                        ),
                    ),
                  sheet.byte_size !== null
                    ? h.span
                        .class("shrink-0 font-mono text-xs text-muted-foreground tabular-nums")
                        .children(formatBytes(sheet.byte_size))
                    : null,
                ),
            ),
          )
        : null,
      openBallots.length > 0 ? VotingCard(h, { slug: competition.slug, ballots: openBallots, at }) : null,
      openBallots.length === 0 && closedBallots.length > 0
        ? h.div
            .class("flex flex-col gap-1 rounded-3xl bg-card px-4 py-4 [corner-shape:squircle]")
            .children(
              h.h2.class("text-sm font-semibold").children(m.live_voting_closed()),
              h.p.class("text-sm text-muted-foreground").children(m.live_voting_thanks()),
            )
        : null,
      items.length > 0
        ? PhotoCarouselFragment(h, {
            items,
            eventClosed: state === "closed",
            activeIndex: model.activeIndex,
            fit: model.fit,
          })
        : null,
      SponsorStrip(h, { sponsors: competition.sponsors, surface: "portal", class: "pb-4" }),
      PhotoLightboxFragment(h, { items, model }),
    );
  },
);
