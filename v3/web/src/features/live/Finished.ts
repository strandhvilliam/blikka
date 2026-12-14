import type * as Html from "effect/ui/html/Html";
import type { Ballot } from "@/api/ballots.ts";
import type { LiveCompetition, LiveParticipant } from "@/api/live.ts";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { IconArrowRight } from "@/components/icons.ts";
import { VotingCard } from "@/components/VotingCard.ts";
import { roundState } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { AppRoute } from "@/routes/routes.ts";
import { CompletionSeal } from "./CompletionSeal.ts";
import { entryReceipt } from "./Finished.logic.ts";
import { clockTime, type LiveView, type NumberedTopic } from "./LivePage.logic.ts";

const pad = (n: number) => String(n).padStart(2, "0");

const viewfinder = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
] as const;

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
          : m.live_finished_all_title()
        : m.live_finished_partial_title({ done: view.done, total: view.total });

  const subline =
    view.done === 0
      ? m.live_finished_none_body()
      : allDone
        ? view.total === 1
          ? m.live_finished_one_body()
          : m.live_finished_all_body({ total: view.total })
        : m.live_closed();

  const stillClosing = competition.closes_at && new Date(competition.closes_at) > now ? competition.closes_at : null;
  const showTally = allDone && view.total > 1;
  const showFooterPill = showTally || stillClosing !== null;

  return h.section.class("flex flex-1 flex-col gap-6").children(
    h.header.class("relative mt-2 flex flex-col items-center gap-3.5 px-6 py-7 text-center").children(
      ...viewfinder.map((corner) =>
        h.span.key(corner).attr("aria-hidden", "true").class(`absolute size-3.5 border-foreground/20 ${corner}`),
      ),
      h.p.class("text-xs font-medium text-balance text-muted-foreground").children(competition.name),
      allDone ? CompletionSeal(h) : null,
      h.div
        .class(
          "flex flex-col gap-1 transition-[opacity,transform] duration-300 delay-75 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5",
        )
        .children(
          h.h2.class("text-[1.75rem] leading-tight font-semibold tracking-tight text-balance").children(headline),
          h.p.class("text-sm text-balance text-muted-foreground").children(subline),
        ),
      showFooterPill
        ? h.div
            .class(
              "flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full bg-card px-3 py-1 text-xs text-muted-foreground tabular-nums ring-1 ring-foreground/[0.06]",
            )
            .children(
              showTally
                ? h.span
                    .attr("aria-label", m.live_finished_partial_title({ done: view.done, total: view.total }))
                    .class("font-mono font-medium text-foreground")
                    .children(pad(view.done), h.span.class("text-muted-foreground/60").children(`/${pad(view.total)}`))
                : null,
              showTally && stillClosing
                ? h.span.attr("aria-hidden", "true").class("text-muted-foreground/45").children("·")
                : null,
              stillClosing ? h.span(m.live_closes({ at: at(stillClosing) })) : null,
            )
        : null,
    ),
    EntryReceipt(h, { competition, participant, topics: view.topics }),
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
    PortalCard(h, { slug: competition.slug, participant }),
  );
};

const EntryReceipt = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly participant: LiveParticipant;
    readonly topics: ReadonlyArray<NumberedTopic>;
  },
) => {
  const { competition, participant, topics } = opts;
  const receipt = entryReceipt(competition, participant, topics);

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
      "grain-card divide-y divide-dashed divide-foreground/15 rounded-3xl transition-[opacity,transform] duration-300 delay-150 ease-(--ease-snappy) [corner-shape:squircle] starting:opacity-0 motion-safe:starting:translate-y-1.5",
    )
    .children(
      h.div
        .class("flex flex-col gap-0.5 px-4 py-3.5")
        .children(
          h.h3.class("text-xs font-medium text-muted-foreground").children(m.live_entry_yours()),
          h.p
            .class("text-lg leading-snug font-semibold text-balance")
            .children(receipt.email ? receipt.title : BreakableEmail(h, receipt.title)),
          receipt.email ? h.p.class("text-sm text-muted-foreground").children(BreakableEmail(h, receipt.email)) : null,
        ),
      facts.length > 0
        ? h.dl.class("px-4 py-2.5").children(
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
        ? h.ul.class("px-4 py-2.5").children(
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
                        .class("shrink-0 font-mono font-medium tabular-nums")
                        .children(
                          h.span.class("sr-only").children(m.live_topic_of({ n: line.number, total: topics.length })),
                          h.span
                            .attr("aria-hidden", "true")
                            .children(
                              pad(line.number),
                              h.span.class("text-muted-foreground/60").children(`/${pad(topics.length)}`),
                            ),
                        )
                    : h.span.class("shrink-0 text-muted-foreground").children(m.live_missed()),
                ),
            ),
          )
        : null,
    );
};

const PortalCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly slug: string;
    readonly participant: LiveParticipant;
  },
) => {
  const { slug, participant } = opts;
  const signedIn = participant.signed_in;

  const href = AppRoute.PortalEvent.href({
    params: { slug },
    search: signedIn ? {} : { email: participant.email },
  });

  return h.div.class("flex flex-col gap-3 px-1").children(
    h.p
      .class("text-center text-sm text-balance text-muted-foreground")
      .children(signedIn ? m.live_portal_body_signed_in() : m.live_portal_body_guest()),
    h.a
      .attr("href", href)
      .class(
        "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[light-dark(#d4d4d4,#3a3935)] bg-[linear-gradient(light-dark(#ffffff,#2c2b28),light-dark(#f3f3f3,#1c1b19))] px-4 text-base font-medium text-foreground no-underline shadow-[inset_0_0_1px_1px_light-dark(rgb(255_255_255/0.95),rgb(255_255_255/0.08)),0_1px_2px_rgb(0_0_0/0.06),0_2px_2px_rgb(0_0_0/0.04)] transition-[scale,background-image,box-shadow,filter] duration-150 ease-(--ease-snappy) active:scale-[0.97] active:bg-[linear-gradient(light-dark(#f7f7f7,#262522),light-dark(#ececec,#171614))] active:shadow-[inset_0_0_1px_1px_light-dark(rgb(255_255_255/0.7),rgb(255_255_255/0.04)),inset_0_1px_2px_rgb(0_0_0/0.12)] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-[1.03] active:brightness-100",
      )
      .children(signedIn ? m.live_portal_view() : m.live_portal_access(), IconArrowRight(h, { size: 18 })),
  );
};
