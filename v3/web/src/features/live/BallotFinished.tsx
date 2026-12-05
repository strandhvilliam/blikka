import { IconArrowLeft, IconArrowRight, IconCheck, IconCrownFilled, IconStarFilled } from "@tabler/icons-react";
import { Button } from "@ui-sdk/react/button";
import type { Ballot, BallotDetail } from "@/api/ballots.ts";
import { dateLocales } from "@/lib/locale.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { entryLabelText, entryMetaText } from "./BallotControls.tsx";
import { ballotReceipt } from "./BallotFinished.logic.ts";
import { entryImageUrl, padEntry } from "./BallotView.logic.ts";
import { CompletionSeal } from "./CompletionSeal.tsx";

const VIEWFINDER_CORNERS = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
] as const;

const MAX_PICK_THUMBS = 8;

export function BallotFinished({
  detail,
  deadlineText,
  nextBallot,
  onNextBallot,
  onOpenPortal,
  onReview,
}: {
  detail: BallotDetail;
  deadlineText: string | null;
  nextBallot?: Ballot | null;
  onNextBallot?: (ballot: Ballot) => void;
  onOpenPortal?: () => void;
  onReview?: () => void;
}) {
  const { ballot } = detail;
  const isSeries = ballot.target === "series";
  const receipt = ballotReceipt(detail);
  const locale = dateLocales[getLocale()];
  const submittedText = ballot.submitted_at ? formatTimestamp(ballot.submitted_at, ballot.time_zone, locale) : null;

  const headline = receipt.kind === "single" ? m.vote_finished_single_title() : m.vote_finished_title();

  const subline =
    nextBallot || onOpenPortal
      ? m.vote_finished_round_thanks({ round: ballot.round_name })
      : receipt.kind === "single"
        ? m.vote_finished_single_body()
        : m.vote_finished_body();

  const facts: Array<{ label: string; value: string; mono: boolean }> = [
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

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <section className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-6 py-2">
        <header className="relative flex flex-col items-center gap-3.5 px-6 py-7 text-center">
          {VIEWFINDER_CORNERS.map((corner) => (
            <span key={corner} aria-hidden className={`absolute size-3.5 border-foreground/20 ${corner}`} />
          ))}

          <p className="text-xs font-medium text-balance text-muted-foreground">{ballot.competition_name}</p>

          <CompletionSeal />

          <div className="flex flex-col gap-1 transition-[opacity,transform] duration-300 delay-75 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5">
            <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">{headline}</h1>
            <p className="text-sm text-balance text-muted-foreground">{subline}</p>
          </div>
        </header>

        <section className="divide-y divide-dashed divide-foreground/15 rounded-3xl bg-card ring-1 ring-foreground/[0.06] transition-[opacity,transform] duration-300 delay-150 ease-(--ease-snappy) [corner-shape:squircle] starting:opacity-0 motion-safe:starting:translate-y-1.5">
          {receipt.kind === "single" && receipt.chosen && (
            <div className="flex flex-col gap-3 p-3.5">
              <div className="overflow-hidden rounded-2xl bg-muted ring-1 ring-foreground/[0.06]">
                <img
                  src={entryImageUrl(receipt.chosen, isSeries, "full")}
                  alt={entryLabelText(receipt.chosen, isSeries)}
                  className="aspect-[4/3] w-full object-contain"
                />
              </div>
              <div className="flex items-center justify-between gap-3 px-0.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{m.vote_entry({ n: receipt.chosen.number })}</p>
                  <p className="truncate text-xs text-muted-foreground">{entryMetaText(receipt.chosen, isSeries)}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-leaf/12 px-2.5 py-1 text-xs font-medium text-leaf-ink">
                  <IconCheck aria-hidden size={13} stroke={2.5} />
                  {isSeries ? m.vote_chosen_series() : m.vote_chosen_photo()}
                </span>
              </div>
            </div>
          )}

          {receipt.kind === "multi" && visiblePicks.length > 0 && (
            <div className="flex flex-col gap-2.5 p-3.5">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="text-xs font-medium text-muted-foreground">{m.vote_picks_label()}</h2>
                <span className="font-mono text-xs font-medium text-foreground tabular-nums">
                  {padEntry(receipt.voted)}
                  <span className="text-muted-foreground/60">/{padEntry(receipt.maxVotes)}</span>
                </span>
              </div>
              <div className={`grid gap-1.5 ${visiblePicks.length <= 3 ? "grid-cols-3" : "grid-cols-4"}`}>
                {visiblePicks.map(({ entry, favorite }) => (
                  <div
                    key={entry.id}
                    className={`relative aspect-[4/3] overflow-hidden rounded-xl bg-muted ring-1 ${
                      favorite ? "ring-golden-hour/70" : "ring-foreground/[0.06]"
                    }`}
                  >
                    <img
                      src={entryImageUrl(entry, isSeries, "thumb")}
                      alt={entryLabelText(entry, isSeries)}
                      className="size-full object-cover"
                    />
                    <span className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded-full bg-black/65 px-1.5 py-0.5 font-mono text-[0.625rem] font-medium text-white tabular-nums backdrop-blur-xs">
                      {favorite && <IconStarFilled aria-hidden size={9} className="text-golden-hour" />}#
                      {padEntry(entry.number)}
                    </span>
                  </div>
                ))}
                {extraPickCount > 0 && (
                  <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-muted font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                    +{extraPickCount + 1}
                  </div>
                )}
              </div>
            </div>
          )}

          {receipt.kind === "rating" && receipt.topEntries.length > 0 && (
            <div className="flex flex-col gap-2.5 p-3.5">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="text-xs font-medium text-muted-foreground">{m.vote_finished_highest_rated()}</h2>
                <span className="font-mono text-xs font-medium text-foreground tabular-nums">
                  {padEntry(receipt.voted)}
                  <span className="text-muted-foreground/60">/{padEntry(receipt.total)}</span>
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {receipt.topEntries.map(({ entry, value, favorite }) => (
                  <div
                    key={entry.id}
                    className={`relative aspect-[4/3] overflow-hidden rounded-xl bg-muted ring-1 ${
                      favorite ? "ring-golden-hour/70" : "ring-foreground/[0.06]"
                    }`}
                  >
                    <img
                      src={entryImageUrl(entry, isSeries, "thumb")}
                      alt={entryLabelText(entry, isSeries)}
                      className="size-full object-cover"
                    />
                    <span
                      className={`absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-medium tabular-nums backdrop-blur-xs ${
                        favorite ? "bg-golden-hour text-black" : "bg-black/65 text-white"
                      }`}
                    >
                      {favorite ? (
                        <IconCrownFilled aria-hidden size={9} />
                      ) : (
                        <IconStarFilled aria-hidden size={9} className="text-golden-hour" />
                      )}
                      {value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <dl className="px-4 py-2.5">
            {facts.map((fact) => (
              <div key={fact.label} className="flex items-baseline justify-between gap-4 py-1 text-sm">
                <dt className="shrink-0 text-muted-foreground">{fact.label}</dt>
                <dd className={`min-w-0 text-end font-medium text-pretty ${fact.mono ? "font-mono tabular-nums" : ""}`}>
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {(nextBallot || onReview || onOpenPortal) && (
          <div className="flex flex-col gap-3 px-1">
            {nextBallot && onNextBallot && (
              <>
                <p className="text-center text-sm text-balance text-muted-foreground">
                  {m.vote_next_round_hint({ round: nextBallot.round_name })}
                </p>
                <Button
                  data-variant="solid"
                  onClick={() => onNextBallot(nextBallot)}
                  className="h-12 w-full gap-2 rounded-full text-base"
                >
                  {m.vote_next_round()}
                  <IconArrowRight aria-hidden size={18} />
                </Button>
              </>
            )}

            {onReview && (
              <Button
                data-variant={nextBallot ? "ghost" : "raised"}
                onClick={onReview}
                className="h-12 w-full rounded-full text-base"
              >
                {receipt.kind === "rating" ? m.vote_see_ratings() : m.vote_see_picks()}
              </Button>
            )}

            {onOpenPortal && (
              <Button
                data-variant={nextBallot || onReview ? "ghost" : "raised"}
                onClick={onOpenPortal}
                className="h-12 w-full gap-2 rounded-full text-base"
              >
                <IconArrowLeft aria-hidden size={18} />
                {m.vote_back_to_portal()}
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function formatTimestamp(iso: string, timeZone: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}
