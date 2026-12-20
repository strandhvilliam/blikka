import type * as Html from "effect/ui/html/Html";
import type { Ballot } from "@/api/ballots.ts";
import type { LiveCompetition, LiveParticipant } from "@/api/live.ts";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { IconArrowRight, IconCheck, IconClock } from "@/components/icons.ts";
import { SponsorStrip } from "@/components/SponsorStrip.ts";
import { UiLinkButton } from "@/components/ui/kit.ts";
import { VotingCard } from "@/components/VotingCard.ts";
import { roundState } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { AppRoute } from "@/routes/routes.ts";
import { CompletionSeal } from "./CompletionSeal.ts";
import { entryReceipt } from "./Finished.logic.ts";
import { clockTime, type LiveView } from "./LivePage.logic.ts";

const pad = (n: number) => String(n).padStart(2, "0");

export const Finished = <M>(
  h: Html.H<M>,
  opts: {
    readonly view: Extract<LiveView, { state: "finished" }>;
    readonly competition: LiveCompetition;
    readonly participant: LiveParticipant;
    readonly ballots: ReadonlyArray<Ballot>;
    readonly now: Date;
  },
) => {
  const { view, competition, participant, ballots, now } = opts;
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });

  const allDone = view.done === view.total && view.total > 0;
  const openBallots = ballots.filter((ballot) => roundState(ballot, now) === "Open");
  const closedBallots = ballots.filter((ballot) => roundState(ballot, now) === "Closed");

  const headline =
    view.done === 0
      ? m.live_closed()
      : allDone
        ? view.total === 1
          ? m.live_finished_one_title()
          : m.live_finished_all_title({ total: view.total })
        : m.live_finished_partial_title({ done: view.done, total: view.total });

  const subline =
    view.done === 0
      ? m.live_finished_none_body()
      : allDone
        ? view.total === 1
          ? m.live_finished_one_body({ event: competition.name })
          : m.live_finished_all_body({ event: competition.name })
        : m.live_closed();

  const stillClosing = competition.closes_at && new Date(competition.closes_at) > now ? competition.closes_at : null;

  return h.section
    .class("flex flex-1 flex-col justify-center gap-7 pb-6")
    .children(
      h.header
        .class("flex flex-col items-center gap-3.5 px-4 text-center")
        .children(
          allDone ? CompletionSeal(h) : null,
          h.div
            .class(
              "flex flex-col gap-1 transition-[opacity,transform] duration-220 delay-[40ms] ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5",
            )
            .children(
              h.h2.class("text-[1.75rem] leading-tight font-semibold tracking-tight text-balance").children(headline),
              h.p.class("text-[0.9375rem] text-balance text-muted-foreground").children(subline),
            ),
          stillClosing
            ? h.div
                .class(
                  "inline-flex items-center gap-1.5 rounded-full bg-foreground/[0.055] px-3 py-1 text-xs font-medium text-muted-foreground tabular-nums transition-[opacity,transform] duration-220 delay-[40ms] ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5",
                )
                .children(IconClock(h, { size: 13 }), m.live_closes({ at: at(stillClosing) }))
            : null,
        ),
      EntrySlip(h, { view, competition, participant, allDone }),
      openBallots.length > 0 ? VotingCard(h, { slug: competition.slug, ballots: openBallots, at }) : null,
      openBallots.length === 0 && closedBallots.length > 0
        ? h.div
            .class(
              "flex flex-col gap-1 rounded-2xl bg-card px-4 py-4 ring-1 ring-foreground/[0.06] [corner-shape:squircle]",
            )
            .children(
              h.h3.class("text-sm font-semibold").children(m.live_voting_closed()),
              h.p.class("text-sm text-muted-foreground").children(m.live_voting_thanks()),
            )
        : null,
      SponsorStrip(h, { sponsors: competition.sponsors, surface: "finished" }),
    );
};

const EntrySlip = <M>(
  h: Html.H<M>,
  opts: {
    readonly view: Extract<LiveView, { state: "finished" }>;
    readonly competition: LiveCompetition;
    readonly participant: LiveParticipant;
    readonly allDone: boolean;
  },
) => {
  const { view, competition, participant, allDone } = opts;
  const receipt = entryReceipt(competition, participant, view.topics);
  const signedIn = participant.signed_in;
  const singlePhoto = view.done === 1;

  const href = AppRoute.PortalEvent.href({
    params: { slug: competition.slug },
    search: signedIn ? {} : { email: participant.email },
  });

  const ctaLabel = signedIn
    ? singlePhoto
      ? m.live_portal_view_one()
      : m.live_portal_view()
    : singlePhoto
      ? m.live_portal_access_one()
      : m.live_portal_access();

  const ctaHint = signedIn
    ? singlePhoto
      ? m.live_portal_body_signed_in_one()
      : m.live_portal_body_signed_in()
    : singlePhoto
      ? m.live_portal_body_guest_one()
      : m.live_portal_body_guest();

  const facts: Array<{ readonly label: string; readonly value: string; readonly mono: boolean }> = [];

  if (receipt.number) {
    facts.push({ label: m.live_entry_number_label(), value: receipt.number, mono: true });
  }

  if (receipt.className) {
    facts.push({ label: m.live_entry_class(), value: receipt.className, mono: false });
  }

  if (receipt.division) {
    facts.push({ label: m.live_entry_division(), value: receipt.division, mono: false });
  }

  return h.section
    .class(
      "grain-card divide-y divide-dashed divide-foreground/15 overflow-hidden rounded-3xl transition-[opacity,transform] duration-220 delay-[90ms] ease-(--ease-snappy) [corner-shape:squircle] starting:opacity-0 motion-safe:starting:translate-y-1.5",
    )
    .children(
      h.div
        .class("flex items-start justify-between gap-4 px-5 py-4")
        .children(
          h.div
            .class("flex min-w-0 flex-col gap-0.5")
            .children(
              h.h3.class("text-xs font-medium text-muted-foreground").children(m.live_entered_as()),
              h.p
                .class("text-base leading-snug font-semibold text-balance")
                .children(receipt.email ? receipt.title : BreakableEmail(h, receipt.title)),
              receipt.email
                ? h.p.class("text-[0.8125rem] text-muted-foreground").children(BreakableEmail(h, receipt.email))
                : null,
            ),
          allDone
            ? h.span
                .class(
                  "mt-0.5 flex shrink-0 items-center gap-1 text-[0.8125rem] font-medium text-leaf-ink tabular-nums",
                )
                .children(
                  IconCheck(h, { size: 14, stroke: 2.5 }),
                  view.total > 1 ? `${view.done}/${view.total}` : m.live_handed_in(),
                )
            : view.done > 0
              ? h.span
                  .class("mt-0.5 shrink-0 font-mono text-xs font-medium text-muted-foreground tabular-nums")
                  .children(`${view.done}/${view.total}`)
              : null,
        ),
      facts.length > 0
        ? h.dl.class("px-5 py-3").children(
            ...facts.map((fact) =>
              h.div
                .key(fact.label)
                .class("flex items-baseline justify-between gap-4 py-1 text-sm")
                .children(
                  h.dt.class("shrink-0 text-muted-foreground").children(fact.label),
                  h.dd
                    .class(`min-w-0 text-end font-medium text-pretty ${fact.mono ? "font-mono tabular-nums" : ""}`)
                    .children(fact.value),
                ),
            ),
          )
        : null,
      receipt.lines.length > 0
        ? h.ul.class("px-5 py-3").children(
            ...receipt.lines.map((line) =>
              h.li
                .key(line.id)
                .class("flex items-baseline justify-between gap-4 py-1 text-sm")
                .children(
                  h.span
                    .class("min-w-0 font-medium text-pretty")
                    .children(line.name ?? m.live_topic({ n: line.number })),
                  line.status === "done"
                    ? h.span
                        .class("shrink-0 font-mono text-xs font-medium text-leaf-ink tabular-nums")
                        .children(
                          h.span
                            .class("sr-only")
                            .children(m.live_topic_of({ n: line.number, total: view.topics.length })),
                          h.span.attr("aria-hidden", "true").children(`${pad(line.number)}/${pad(view.topics.length)}`),
                        )
                    : h.span.class("shrink-0 text-muted-foreground").children(m.live_missed()),
                ),
            ),
          )
        : null,
      h.div.class("flex flex-col gap-3 px-5 pt-4.5 pb-5").children(
        UiLinkButton(h, {
          variant: "raised",
          href,
          class: "h-12 w-full gap-2 text-base no-underline",
          children: [ctaLabel, IconArrowRight(h, { size: 17 })],
        }),
        h.p.class("text-center text-xs text-balance text-muted-foreground").children(ctaHint),
      ),
    );
};
