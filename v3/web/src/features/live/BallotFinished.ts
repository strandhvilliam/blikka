import type * as Html from "effect/ui/html/Html";
import type { Ballot, BallotDetail } from "@/api/ballots.ts";
import { IconArrowLeft, IconArrowRight, IconCheck, IconCrownFilled, IconStarFilled } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { dateLocales } from "@/lib/locale.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { entryLabelText, entryMetaText } from "./BallotControls.ts";
import { ballotReceipt } from "./BallotFinished.logic.ts";
import { entryImageUrl, padEntry } from "./BallotView.logic.ts";
import { CompletionSeal } from "./CompletionSeal.ts";

const VIEWFINDER_CORNERS = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
] as const;

const MAX_PICK_THUMBS = 8;

const formatTimestamp = (iso: string, timeZone: string, locale: string) =>
  new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));

export const BallotFinished = <M>(
  h: Html.H<M>,
  opts: {
    readonly detail: BallotDetail;
    readonly deadlineText: string | null;
    readonly nextBallot?: Ballot | null | undefined;
    readonly onNextBallot?: ((ballot: Ballot) => M) | undefined;
    readonly onOpenPortal?: M | undefined;
    readonly onReview?: M | undefined;
  },
) => {
  const { detail, deadlineText, nextBallot, onNextBallot, onOpenPortal, onReview } = opts;
  const { ballot } = detail;
  const isSeries = ballot.target === "series";
  const receipt = ballotReceipt(detail);
  const locale = dateLocales[getLocale()];
  const submittedText = ballot.submitted_at ? formatTimestamp(ballot.submitted_at, ballot.time_zone, locale) : null;
  const headline = receipt.kind === "single" ? m.vote_finished_single_title() : m.vote_finished_title();

  const subline =
    nextBallot || onOpenPortal !== undefined
      ? m.vote_finished_round_thanks({ round: ballot.round_name })
      : receipt.kind === "single"
        ? m.vote_finished_single_body()
        : m.vote_finished_body();

  const facts: Array<{ readonly label: string; readonly value: string; readonly mono: boolean }> = [
    { label: m.vote_receipt_round(), value: ballot.round_name, mono: false },
  ];

  if (receipt.kind === "multi") {
    facts.push({
      label: m.vote_receipt_picked(),
      value: `${padEntry(receipt.voted)}/${padEntry(receipt.maxVotes)}`,
      mono: true,
    });

    if (receipt.favoriteEntry) {
      facts.push({
        label: m.vote_favorite(),
        value: m.vote_entry({ n: receipt.favoriteEntry.number }),
        mono: false,
      });
    }
  } else if (receipt.kind === "rating") {
    facts.push({
      label: m.vote_receipt_rated(),
      value: `${padEntry(receipt.voted)}/${padEntry(receipt.total)}`,
      mono: true,
    });

    if (receipt.average !== null) {
      const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(receipt.average);

      facts.push({
        label: m.vote_receipt_average(),
        value: `${formatted} / ${receipt.scale}`,
        mono: true,
      });
    }

    if (receipt.favoriteEntry) {
      facts.push({
        label: m.vote_favorite(),
        value: m.vote_entry({ n: receipt.favoriteEntry.number }),
        mono: false,
      });
    }
  }

  if (submittedText) {
    facts.push({ label: m.vote_receipt_submitted(), value: submittedText, mono: false });
  }

  if (deadlineText) {
    facts.push({ label: m.vote_info_closes(), value: deadlineText, mono: false });
  }

  const extraPickCount = receipt.kind === "multi" ? Math.max(0, receipt.picked.length - MAX_PICK_THUMBS) : 0;

  const visiblePicks =
    receipt.kind === "multi" ? receipt.picked.slice(0, extraPickCount > 0 ? MAX_PICK_THUMBS - 1 : MAX_PICK_THUMBS) : [];

  return h.div.class("min-h-0 flex-1 overflow-y-auto").children(
    h.section.class("mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-6 py-2").children(
      h.header
        .class("relative flex flex-col items-center gap-3.5 px-6 py-7 text-center")
        .children(
          ...VIEWFINDER_CORNERS.map((corner) =>
            h.span.key(corner).attr("aria-hidden", "true").class(`absolute size-3.5 border-foreground/20 ${corner}`),
          ),
          h.p.class("text-xs font-medium text-balance text-muted-foreground").children(ballot.competition_name),
          CompletionSeal(h),
          h.div
            .class(
              "flex flex-col gap-1 transition-[opacity,transform] duration-300 delay-75 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5",
            )
            .children(
              h.h1.class("text-[1.75rem] leading-tight font-semibold tracking-tight text-balance").children(headline),
              h.p.class("text-sm text-balance text-muted-foreground").children(subline),
            ),
        ),
      h.section
        .class(
          "grain-card divide-y divide-dashed divide-foreground/15 rounded-3xl transition-[opacity,transform] duration-300 delay-150 ease-(--ease-snappy) [corner-shape:squircle] starting:opacity-0 motion-safe:starting:translate-y-1.5",
        )
        .children(
          receipt.kind === "single" && receipt.chosen
            ? h.div.class("flex flex-col gap-3 p-3.5").children(
                h.div.class("overflow-hidden rounded-2xl bg-muted ring-1 ring-foreground/[0.06]").children(
                  h.img
                    .attrs({
                      src: entryImageUrl(receipt.chosen, isSeries, "full"),
                      alt: entryLabelText(receipt.chosen, isSeries),
                    })
                    .class("aspect-[4/3] w-full object-contain"),
                ),
                h.div
                  .class("flex items-center justify-between gap-3 px-0.5")
                  .children(
                    h.div
                      .class("min-w-0")
                      .children(
                        h.p.class("text-sm font-semibold").children(m.vote_entry({ n: receipt.chosen.number })),
                        h.p
                          .class("truncate text-xs text-muted-foreground")
                          .children(entryMetaText(receipt.chosen, isSeries)),
                      ),
                    h.span
                      .class(
                        "inline-flex shrink-0 items-center gap-1 rounded-full bg-leaf/12 px-2.5 py-1 text-xs font-medium text-leaf-ink",
                      )
                      .children(
                        IconCheck(h, { size: 13, stroke: 2.5 }),
                        isSeries ? m.vote_chosen_series() : m.vote_chosen_photo(),
                      ),
                  ),
              )
            : null,
          receipt.kind === "multi" && visiblePicks.length > 0
            ? h.div.class("flex flex-col gap-2.5 p-3.5").children(
                h.div
                  .class("flex items-baseline justify-between gap-2 px-0.5")
                  .children(
                    h.h2.class("text-xs font-medium text-muted-foreground").children(m.vote_picks_label()),
                    h.span
                      .class("font-mono text-xs font-medium text-foreground tabular-nums")
                      .children(
                        padEntry(receipt.voted),
                        h.span.class("text-muted-foreground/60").children(`/${padEntry(receipt.maxVotes)}`),
                      ),
                  ),
                h.div.class(`grid gap-1.5 ${visiblePicks.length <= 3 ? "grid-cols-3" : "grid-cols-4"}`).children(
                  ...visiblePicks.map(({ entry, favorite }) =>
                    h.div
                      .key(entry.id)
                      .class(
                        `relative aspect-[4/3] overflow-hidden rounded-xl bg-muted ring-1 ${
                          favorite ? "ring-golden-hour/70" : "ring-foreground/[0.06]"
                        }`,
                      )
                      .children(
                        h.img
                          .attrs({
                            src: entryImageUrl(entry, isSeries, "thumb"),
                            alt: entryLabelText(entry, isSeries),
                          })
                          .class("size-full object-cover"),
                        h.span
                          .class(
                            "absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded-full bg-black/65 px-1.5 py-0.5 font-mono text-[0.625rem] font-medium text-white tabular-nums backdrop-blur-xs",
                          )
                          .children(
                            favorite ? IconStarFilled(h, { size: 9, class: "text-golden-hour" }) : null,
                            `#${padEntry(entry.number)}`,
                          ),
                      ),
                  ),
                  extraPickCount > 0
                    ? h.div
                        .class(
                          "flex aspect-[4/3] items-center justify-center rounded-xl bg-muted font-mono text-xs font-semibold text-muted-foreground tabular-nums",
                        )
                        .children(`+${extraPickCount + 1}`)
                    : null,
                ),
              )
            : null,
          receipt.kind === "rating" && receipt.topEntries.length > 0
            ? h.div.class("flex flex-col gap-2.5 p-3.5").children(
                h.div
                  .class("flex items-baseline justify-between gap-2 px-0.5")
                  .children(
                    h.h2.class("text-xs font-medium text-muted-foreground").children(m.vote_finished_highest_rated()),
                    h.span
                      .class("font-mono text-xs font-medium text-foreground tabular-nums")
                      .children(
                        padEntry(receipt.voted),
                        h.span.class("text-muted-foreground/60").children(`/${padEntry(receipt.total)}`),
                      ),
                  ),
                h.div.class("grid grid-cols-4 gap-1.5").children(
                  ...receipt.topEntries.map(({ entry, value, favorite }) =>
                    h.div
                      .key(entry.id)
                      .class(
                        `relative aspect-[4/3] overflow-hidden rounded-xl bg-muted ring-1 ${
                          favorite ? "ring-golden-hour/70" : "ring-foreground/[0.06]"
                        }`,
                      )
                      .children(
                        h.img
                          .attrs({
                            src: entryImageUrl(entry, isSeries, "thumb"),
                            alt: entryLabelText(entry, isSeries),
                          })
                          .class("size-full object-cover"),
                        h.span
                          .class(
                            `absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-medium tabular-nums backdrop-blur-xs ${
                              favorite ? "bg-golden-hour text-black" : "bg-black/65 text-white"
                            }`,
                          )
                          .children(
                            favorite
                              ? IconCrownFilled(h, { size: 9 })
                              : IconStarFilled(h, { size: 9, class: "text-golden-hour" }),
                            String(value),
                          ),
                      ),
                  ),
                ),
              )
            : null,
          h.dl.class("px-4 py-2.5").children(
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
          ),
        ),
      nextBallot || onReview !== undefined || onOpenPortal !== undefined
        ? h.div.class("flex flex-col gap-3 px-1").children(
            nextBallot && onNextBallot
              ? [
                  h.p
                    .class("text-center text-sm text-balance text-muted-foreground")
                    .children(m.vote_next_round_hint({ round: nextBallot.round_name })),
                  UiButton(h, {
                    variant: "solid",
                    onClick: onNextBallot(nextBallot),
                    class: "h-12 w-full gap-2 rounded-full text-base",
                    children: [m.vote_next_round(), IconArrowRight(h, { size: 18 })],
                  }),
                ]
              : null,
            onReview !== undefined
              ? UiButton(h, {
                  variant: nextBallot ? "ghost" : "raised",
                  onClick: onReview,
                  class: "h-12 w-full rounded-full text-base",
                  children: receipt.kind === "rating" ? m.vote_see_ratings() : m.vote_see_picks(),
                })
              : null,
            onOpenPortal !== undefined
              ? UiButton(h, {
                  variant: nextBallot || onReview !== undefined ? "ghost" : "raised",
                  onClick: onOpenPortal,
                  class: "h-12 w-full gap-2 rounded-full text-base",
                  children: [IconArrowLeft(h, { size: 18 }), m.vote_back_to_portal()],
                })
              : null,
          )
        : null,
    ),
  );
};
