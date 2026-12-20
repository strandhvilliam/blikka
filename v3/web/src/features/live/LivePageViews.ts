import type * as Html from "effect/ui/html/Html";
import { Popover } from "effect/ui/kit";
import type { Ballot } from "@/api/ballots.ts";
import { type ApiError, errorText } from "@/api/client.ts";
import type { LiveCompetition, LiveParticipant } from "@/api/live.ts";
import { FormError } from "@/components/FormError.ts";
import { IconArrowBackUp, IconPencil } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { OrgAvatar } from "@/components/OrgAvatar.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { fullName, userInitials } from "@/lib/names.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";

export const StartOverSheet = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly participant: LiveParticipant;
    readonly open: boolean;
    readonly pending: boolean;
    readonly error: ApiError | null;
    readonly onOpenChange: (open: boolean) => M;
    readonly onConfirm: M;
  },
) => {
  const { competition, participant, open, pending, error } = opts;
  const numbered = competition.reference_mode === "typed" || participant.added_in_advance;

  return SheetView(h, {
    key: "live-start-over-sheet",
    open,
    onOpenChange: opts.onOpenChange,
    title: m.live_start_over_title(),
    description: numbered
      ? m.live_start_over_body_number({ number: formatReference(competition, participant.reference) })
      : m.live_start_over_body(),
    children: h.div.class("flex flex-col gap-2").children(
      FormError(
        h,
        error
          ? errorText(
              error,
              {
                EntryLocked: m.live_start_over_refused_locked(),
                RegistrationClosed: m.live_entry_refused_closed(),
              },
              m.live_start_over_failed(),
            )
          : null,
      ),
      h.div.class("grid grid-cols-2 gap-3").children(
        h.button
          .attr("type", "button")
          .attr("data-slot", "drawer-close")
          .class("h-12 rounded-full bg-transparent text-base")
          .on("click", opts.onOpenChange(false))
          .children(m.live_start_over_keep()),
        UiButton(h, {
          variant: "destructive",
          class: "h-12 rounded-full text-base",
          pending,
          onClick: opts.onConfirm,
          children: pending ? m.live_start_over_removing() : m.live_start_over_remove(),
        }),
      ),
    ),
  });
};

export const EventMenu = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly participant: LiveParticipant;
    readonly groups: string;
    readonly open: boolean;
    readonly startOver: "open" | "ask-crew" | "hidden";
    readonly onOpenChange: (open: boolean) => M;
    readonly onEdit: M;
    readonly onStartOver: M;
  },
) => {
  const { competition, participant, groups, open, startOver } = opts;
  const displayName = fullName(participant);
  const initials = userInitials({ name: displayName, email: participant.email });

  return Popover(h, {
    key: "live-event-menu",
    props: { open, align: "end", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.style({ display: "contents" }).children(
        popover
          .trigger({
            element: h.button
              .attr("data-slot", "popover-trigger")
              .attr("data-variant", "raised")
              .attr("aria-label", `${displayName || participant.email}, ${m.live_entry_yours()}`)
              // Tactile raised dial with a 44px invisible touch target around the 36px circle.
              .class(
                "grid size-9 shrink-0 place-items-center p-0 font-mono text-[0.6875rem] leading-none font-semibold tracking-[0.02em] [--button-press-scale:0.95] before:absolute before:-inset-1 before:content-['']",
              ),
          })
          .children(h.span.attr("aria-hidden", "true").children(initials)),
        popover.portal(h.div)?.children(
          popover
            .positioner(
              h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
            )
            .children(
              popover
                .popup(
                  h.div
                    .attr("data-slot", "popover-content")
                    .class("flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4"),
                )
                .children(
                  h.div.class("flex items-center gap-3").children(
                    competition.organization.avatar_url
                      ? OrgAvatar(h, {
                          name: competition.organization.name,
                          avatarUrl: competition.organization.avatar_url,
                          class: "size-9 rounded-xl text-sm [corner-shape:squircle]",
                        })
                      : null,
                    h.div
                      .class("flex min-w-0 flex-1 flex-col gap-0.5")
                      .children(
                        popover
                          .title(
                            h.h2
                              .attr("data-slot", "popover-title")
                              .class("leading-tight font-semibold text-balance wrap-anywhere"),
                          )
                          .children(competition.name),
                        h.span
                          .class("text-sm text-muted-foreground wrap-anywhere")
                          .children(competition.organization.name),
                      ),
                  ),
                  h.div
                    .class("flex flex-col gap-0.5 border-t border-border pt-3 text-sm")
                    .children(
                      h.span.class("text-xs text-muted-foreground").children(m.live_entered_as()),
                      h.span.class("truncate font-medium").children(displayName || participant.email),
                      displayName ? h.span.class("truncate text-muted-foreground").children(participant.email) : null,
                      groups ? h.span.class("truncate text-muted-foreground").children(groups) : null,
                      h.div
                        .class(`mt-2 grid gap-2 ${startOver === "open" ? "grid-cols-2" : ""}`)
                        .children(
                          popover
                            .close(
                              h.button
                                .attr("data-slot", "popover-close")
                                .attr("aria-haspopup", "dialog")
                                .class(
                                  "relative flex h-8 items-center justify-center gap-1.5 rounded-full px-2 font-medium whitespace-nowrap transition-[scale,background-color] duration-160 ease-(--ease-snappy) before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] active:scale-[0.97] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                                )
                                .on("click", opts.onEdit),
                            )
                            .children(IconPencil(h, { size: 15 }), m.live_entry_edit()),
                          startOver === "open"
                            ? popover
                                .close(
                                  h.button
                                    .attr("data-slot", "popover-close")
                                    .attr("aria-haspopup", "dialog")
                                    .class(
                                      "relative flex h-8 items-center justify-center gap-1.5 rounded-full px-2 whitespace-nowrap text-muted-foreground transition-[scale,background-color] duration-160 ease-(--ease-snappy) before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] active:scale-[0.97] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                                    )
                                    .on("click", opts.onStartOver),
                                )
                                .children(IconArrowBackUp(h, { size: 15 }), m.live_start_over())
                            : null,
                        ),
                      startOver === "ask-crew"
                        ? h.span.class("pt-1 text-muted-foreground").children(m.live_start_over_ask_crew())
                        : null,
                    ),
                  h.div
                    .class("flex items-center justify-between gap-3 border-t border-border pt-3")
                    .children(
                      h.span.class("text-sm font-medium").children(m.live_language()),
                      LanguageSelect(h, { key: "live-menu-language", props: {} }),
                    ),
                ),
            ),
        ),
      ),
  });
};

export const LiveBallots = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly ballots: ReadonlyArray<Ballot>;
    readonly now: Date;
  },
) => {
  const open = opts.ballots.filter((ballot) => roundState(ballot, opts.now) === "Open");

  if (open.length === 0) {
    return null;
  }

  return h.section.class("flex flex-col gap-1 pt-2").children(
    h.h2.class("px-1 text-sm font-medium text-muted-foreground").children(m.live_voting_open()),
    h.ul.class("flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card").children(
      ...open.map((ballot) =>
        h.li
          .key(ballot.id)
          .class("flex min-h-15 items-center gap-3 px-4 py-2.5")
          .children(
            h.span.class("min-w-0 flex-1 font-medium wrap-anywhere").children(ballot.name || m.vote_title()),
            ballot.ineligible_reason === "finalist"
              ? h.span.class("text-xs text-muted-foreground").children(m.vote_finalist_sitout_title())
              : h.a
                  .attr(
                    "href",
                    AppRoute.EventVote.href({ params: { slug: opts.competition.slug, ballotId: ballot.id } }),
                  )
                  .class("flex h-10 items-center rounded-full border border-border px-4 text-sm font-medium")
                  .children(ballot.submitted_at ? m.live_see_votes() : m.live_vote()),
          ),
      ),
    ),
  );
};
