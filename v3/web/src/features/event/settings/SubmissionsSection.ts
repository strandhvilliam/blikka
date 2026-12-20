import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { FormError } from "@/components/FormError.ts";
import { Section } from "@/components/Section.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { WallClockInput } from "@/components/WallClockInput.ts";
import { formatIn, zoneName } from "@/lib/timeZone.ts";
import { windowDot, windowState } from "@/lib/window.ts";

const submissionsText = (competition: Competition, now: Date) => {
  const { opens_at, closes_at } = competition;
  const at = (iso: string) => formatIn(iso, competition.time_zone);
  const state = windowState(competition, now);

  if (state === "closed") {
    return `Closed ${at(closes_at!)}.`;
  }

  if (state === "not-open") {
    return opens_at ? `Opens ${at(opens_at)}.` : "Not open yet.";
  }

  return `Open since ${at(opens_at!)}${closes_at ? `, closes ${at(closes_at)}` : ", no deadline"}.`;
};

const byHand = {
  "not-open": "Open submissions now",
  open: "Close submissions now",
  closed: "Reopen submissions",
} as const;

export const SubmissionsSection = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: Competition;
    readonly now: Date;
    readonly timeZone: string;
    readonly opens: string;
    readonly closes: string;
    readonly canWrite: boolean;
    readonly pending: boolean;
    readonly byHandError: string | null;
    readonly onOpensChange: (value: string) => M;
    readonly onClosesChange: (value: string) => M;
    readonly onByHandClick: M;
  },
) => {
  const state = windowState(opts.competition, opts.now);

  return Section(h, {
    id: h.id("submissions-heading"),
    title: "Submissions",
    description: "When participants can upload photos.",
    hint: `Times in ${zoneName(opts.timeZone)}. Leave closing empty for no deadline.`,
    children: [
      h.div.class("flex flex-col gap-2 rounded-xl border border-border bg-page px-4 py-3").children(
        h.div.class("flex flex-wrap items-center justify-between gap-3").children(
          h.p
            .class("flex min-w-0 items-center gap-2 text-sm text-foreground")
            .children(
              h.span.attr("aria-hidden", "true").class(`size-1.5 shrink-0 rounded-full ${windowDot[state]}`),
              submissionsText(opts.competition, opts.now),
            ),
          opts.canWrite
            ? UiButton(h, {
                "data-agent-confirm": byHand[state],
                disabled: opts.pending,
                onClick: opts.onByHandClick,
                children: byHand[state],
              })
            : null,
        ),
        opts.byHandError ? FormError(h, opts.byHandError) : null,
      ),
      h.fieldset
        .disabled(!opts.canWrite)
        .class("grid gap-4 sm:grid-cols-2")
        .children(
          WallClockInput(h, {
            idPrefix: h.id("opens"),
            label: "Opens",
            value: opts.opens,
            disabled: !opts.canWrite,
            onChange: opts.onOpensChange,
          }),
          WallClockInput(h, {
            idPrefix: h.id("closes"),
            label: "Closes",
            value: opts.closes,
            disabled: !opts.canWrite,
            onChange: opts.onClosesChange,
          }),
        ),
    ],
  });
};
