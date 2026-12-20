import type * as Html from "effect/ui/html/Html";
import type { Ballot } from "@/api/ballots.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";
import { IconArrowRight, IconChevronRight, IconClock } from "./icons.ts";
import { UiLinkButton } from "./ui/kit.ts";

export const VotingCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly slug: string;
    readonly ballots: ReadonlyArray<Ballot>;
    readonly at: (iso: string) => string;
  },
) => {
  const { slug, ballots, at } = opts;
  const closesAt = ballots[0]?.closes_at ?? null;
  const single = ballots.length === 1 ? ballots[0] : null;

  return h.div.class("grain-card flex flex-col gap-3.5 rounded-3xl p-4 [corner-shape:squircle]").children(
    h.div
      .class("flex items-center justify-between gap-3")
      .children(
        h.h2
          .class("flex items-center gap-2 text-base font-semibold tracking-tight")
          .children(h.span.attr("aria-hidden", "true").class("size-2 rounded-full bg-safelight"), m.live_voting_open()),
        closesAt
          ? h.span
              .class("flex items-center gap-1 font-mono text-xs text-muted-foreground tabular-nums")
              .children(IconClock(h, { size: 14 }), m.live_until({ at: at(closesAt) }))
          : null,
      ),
    single
      ? h.div.class("flex flex-col gap-3").children(
          h.p
            .class("text-sm text-muted-foreground")
            .children(
              single.ineligible_reason === "finalist"
                ? m.vote_finalist_sitout_body()
                : single.submitted_at
                  ? m.live_voting_round_voted({ round: single.name || m.vote_title() })
                  : m.live_voting_round_open({ round: single.name || m.vote_title() }),
            ),
          single.ineligible_reason === "finalist"
            ? null
            : UiLinkButton(h, {
                href: AppRoute.EventVote.href({ params: { slug, ballotId: single.id } }),
                class: `h-12 w-full gap-2 border-0 text-base font-medium no-underline shadow-none ${
                  single.submitted_at
                    ? "[--button-bg:var(--ui-muted)] [--button-bg-hover:color-mix(in_oklab,var(--ui-muted)_80%,transparent)] [--button-fg:var(--ui-foreground)]"
                    : "[--button-bg:var(--ui-foreground)] [--button-bg-hover:color-mix(in_oklab,var(--ui-foreground)_90%,transparent)] [--button-fg:var(--ui-background)]"
                }`,
                children: [
                  single.submitted_at ? m.live_see_votes() : m.live_vote_now(),
                  IconArrowRight(h, { size: 18 }),
                ],
              }),
        )
      : h.div.class("flex flex-col gap-2").children(
          ...ballots.map((ballot) => {
            const finalist = ballot.ineligible_reason === "finalist";

            return h.div
              .key(ballot.id)
              .class("flex items-center justify-between gap-3 rounded-xl bg-muted/70 px-3.5 py-2.5")
              .children(
                h.div
                  .class("flex min-w-0 flex-col")
                  .children(
                    h.span.class("truncate text-sm font-medium").children(ballot.name || m.vote_title()),
                    h.span
                      .class("text-xs text-muted-foreground")
                      .children(
                        finalist
                          ? m.vote_finalist_sitout_title()
                          : ballot.submitted_at
                            ? m.live_voted()
                            : m.live_open(),
                      ),
                  ),
                finalist
                  ? null
                  : UiLinkButton(h, {
                      href: AppRoute.EventVote.href({ params: { slug, ballotId: ballot.id } }),
                      class: `h-9 shrink-0 gap-1 border-0 px-3.5 text-xs font-medium no-underline shadow-none ${
                        ballot.submitted_at
                          ? "ring-1 ring-foreground/10 [--button-bg:var(--ui-card)] [--button-bg-hover:color-mix(in_oklab,var(--ui-card)_80%,transparent)] [--button-fg:var(--ui-foreground)]"
                          : "[--button-bg:var(--ui-foreground)] [--button-bg-hover:color-mix(in_oklab,var(--ui-foreground)_90%,transparent)] [--button-fg:var(--ui-background)]"
                      }`,
                      children: [
                        ballot.submitted_at ? m.live_view() : m.live_vote(),
                        IconChevronRight(h, { size: 14 }),
                      ],
                    }),
              );
          }),
        ),
  );
};
