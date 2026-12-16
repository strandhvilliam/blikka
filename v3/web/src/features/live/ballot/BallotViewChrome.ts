import type * as Html from "effect/ui/html/Html";
import { AlertDialog } from "effect/ui/kit";
import type { Ballot, BallotDetail } from "@/api/ballots.ts";
import { type ApiError, errorText } from "@/api/client.ts";
import { FormError } from "@/components/FormError.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { BlikkaMark } from "@/components/Wordmark.ts";
import { m } from "@/paraglide/messages.js";
import { entryLabelText, entryMetaText } from "../BallotControls.ts";
import { type BallotEntry, ballotProgress, entryImageUrl, isSinglePick } from "../BallotView.logic.ts";
import { voteErrorMessages } from "./BallotView.def.ts";

const VIEWFINDER_CORNERS = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
] as const;

export const BallotDarkroomShell = <M>(
  h: Html.H<M>,
  opts: {
    readonly ballot: Ballot;
    readonly firstEntry: BallotEntry | null;
  },
) => {
  const { ballot, firstEntry } = opts;
  const isSeries = ballot.target === "series";

  return h.div
    .class("fixed inset-0 z-10 flex h-dvh w-full flex-col overflow-hidden bg-zinc-950 text-[#f3f0e8] lg:bg-[#111110]")
    .children(
      h.header
        .class(
          "hidden h-12 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#161614] px-4 lg:flex",
        )
        .children(
          h.div
            .class("flex min-w-0 items-center gap-2.5")
            .children(
              BlikkaMark(h, { class: "h-4 shrink-0 text-white" }),
              h.span.attr("aria-hidden", "true").class("h-4 w-px shrink-0 bg-white/12"),
              h.div
                .class("flex min-w-0 items-baseline gap-2")
                .children(
                  h.h1.class("truncate text-sm font-semibold tracking-tight text-white").children(ballot.round_name),
                  h.span.class("hidden truncate text-xs text-white/45 xl:inline").children(ballot.competition_name),
                ),
            ),
        ),
      h.div.class("flex min-h-0 flex-1 items-center justify-center overflow-hidden lg:px-12 lg:py-4").children(
        firstEntry
          ? h.img
              .attrs({
                src: entryImageUrl(firstEntry, isSeries, "full"),
                alt: entryLabelText(firstEntry, isSeries),
                fetchpriority: "high",
              })
              .class(
                "max-h-full max-w-full object-contain select-none lg:rounded-md lg:shadow-[0_24px_64px_-24px_rgb(0_0_0/0.85)]",
              )
          : null,
      ),
      h.div
        .attr("aria-hidden", "true")
        .class("hidden h-14 shrink-0 border-t border-white/[0.08] bg-[#161614] lg:block"),
      h.div
        .attr("aria-hidden", "true")
        .class("hidden shrink-0 border-t border-white/[0.08] bg-[#0c0c0b] px-4 py-2.5 lg:block")
        .children(h.div.class("h-15")),
    );
};

export const ViewfinderNotice = <M>(h: Html.H<M>, opts: { readonly title: string; readonly body: string }) =>
  h.div
    .class("relative mx-auto my-auto flex w-full max-w-md flex-col items-center gap-2 px-6 py-10 text-center")
    .children(
      ...VIEWFINDER_CORNERS.map((corner) =>
        h.span.key(corner).attr("aria-hidden", "true").class(`absolute size-3.5 border-foreground/20 ${corner}`),
      ),
      h.h2.class("text-xl font-semibold tracking-tight text-balance").children(opts.title),
      h.p.class("text-sm text-balance text-muted-foreground").children(opts.body),
    );

export const SubmitBallotDialog = <M>(
  h: Html.H<M>,
  opts: {
    readonly open: boolean;
    readonly detail: BallotDetail;
    readonly targetEntry: BallotEntry | null;
    readonly isDesktop: boolean;
    readonly submitting: boolean;
    readonly error: ApiError | null;
    readonly onOpenChange: (open: boolean) => M;
    readonly onConfirm: M;
  },
) => {
  const { open, detail, targetEntry, isDesktop, submitting, error } = opts;
  const { ballot, entries, votes } = detail;
  const isSeries = ballot.target === "series";
  const single = isSinglePick(ballot.rules);
  const progress = ballotProgress(detail);

  const chosenEntry =
    targetEntry ?? (single && votes[0] ? (entries.find((entry) => entry.id === votes[0]!.entry_id) ?? null) : null);

  const title = chosenEntry
    ? m.vote_submit_confirm_single_title({ entry: m.vote_entry({ n: chosenEntry.number }) })
    : m.vote_submit_confirm_title();

  const subtitle = chosenEntry ? entryMetaText(chosenEntry, isSeries) : undefined;
  const lockedText = chosenEntry ? m.vote_submit_confirm_single_locked() : m.vote_submit_confirm_locked();
  const formattedError = error ? errorText(error, voteErrorMessages(), m.vote_error_failed()) : null;

  if (!isDesktop) {
    return SheetView(h, {
      key: "submit-ballot-sheet",
      open,
      onOpenChange: opts.onOpenChange,
      title,
      description: subtitle,
      children: h.div.class("flex flex-col gap-5").children(
        chosenEntry
          ? h.div.class("flex flex-col gap-3").children(
              h.div.class("overflow-hidden rounded-2xl bg-muted ring-1 ring-foreground/[0.06]").children(
                h.img
                  .attrs({
                    src: entryImageUrl(chosenEntry, isSeries, "full"),
                    alt: entryLabelText(chosenEntry, isSeries),
                  })
                  .class("aspect-[4/3] w-full object-contain"),
              ),
              h.p.class("text-sm text-pretty text-muted-foreground").children(lockedText),
            )
          : h.div
              .class("flex flex-col gap-1.5 text-sm text-muted-foreground")
              .children(
                h.span(
                  ballot.rules.method === "rating"
                    ? m.vote_submit_confirm_rated({ voted: progress.voted, total: progress.target })
                    : m.vote_submit_confirm_picked({ voted: progress.voted, max: ballot.rules.max_votes }),
                ),
                ballot.rules.method === "rating" && progress.remaining > 0
                  ? h.span(m.vote_submit_confirm_remaining({ remaining: progress.remaining }))
                  : null,
                ballot.rules.favorite
                  ? h.span(
                      progress.favoriteEntry
                        ? m.vote_submit_confirm_favorite({ entry: m.vote_entry({ n: progress.favoriteEntry.number }) })
                        : m.vote_submit_confirm_no_favorite(),
                    )
                  : null,
                h.span(lockedText),
              ),
        FormError(h, formattedError),
        h.div.class("grid grid-cols-2 gap-3").children(
          h.button
            .attr("type", "button")
            .attr("data-slot", "drawer-close")
            .disabled(submitting)
            .class("h-12 rounded-full bg-transparent text-base")
            .on("click", opts.onOpenChange(false))
            .children(m.live_cancel()),
          UiButton(h, {
            variant: "solid",
            "data-agent-confirm": lockedText,
            pending: submitting,
            class: "h-12 rounded-full text-base",
            onClick: opts.onConfirm,
            children: m.vote_submit_confirm_action(),
          }),
        ),
      ),
    });
  }

  return AlertDialog(h, {
    key: "submit-ballot-alert",
    props: { open },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => (submitting ? undefined : opts.onOpenChange(false)),
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div.style({ display: "contents" }).children(
        dialog.portal(h.div)?.children(
          dialog.backdrop(
            h.div.attr("data-slot", "alert-dialog-backdrop").class("fixed inset-0 z-50 bg-black/55! backdrop-blur-xs"),
          ),
          dialog
            .viewport(h.div.class("fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"))
            .children(
              dialog
                .popup(
                  h.div
                    .attr("data-slot", "alert-dialog-content")
                    .class(
                      "relative flex w-full max-w-md flex-col gap-4 rounded-xl border border-border bg-card p-6 text-foreground focus-visible:outline-none",
                    ),
                )
                .children(
                  h.div
                    .class("flex flex-col gap-1")
                    .children(
                      dialog
                        .title(h.h2.attr("data-slot", "alert-dialog-title").class("text-base font-semibold"))
                        .children(title),
                      subtitle ? h.p.class("text-sm text-muted-foreground").children(subtitle) : null,
                    ),
                  chosenEntry
                    ? h.div.class("flex flex-col gap-3").children(
                        h.div.class("overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/[0.06]").children(
                          h.img
                            .attrs({
                              src: entryImageUrl(chosenEntry, isSeries, "full"),
                              alt: entryLabelText(chosenEntry, isSeries),
                            })
                            .class("aspect-[4/3] w-full object-contain"),
                        ),
                        dialog
                          .description(
                            h.p
                              .attr("data-slot", "alert-dialog-description")
                              .class("text-sm text-pretty text-muted-foreground"),
                          )
                          .children(lockedText),
                      )
                    : dialog
                        .description(
                          h.p
                            .attr("data-slot", "alert-dialog-description")
                            .class("flex flex-col gap-1.5 text-sm text-muted-foreground"),
                        )
                        .children(
                          h.span(
                            ballot.rules.method === "rating"
                              ? m.vote_submit_confirm_rated({ voted: progress.voted, total: progress.target })
                              : m.vote_submit_confirm_picked({ voted: progress.voted, max: ballot.rules.max_votes }),
                          ),
                          ballot.rules.method === "rating" && progress.remaining > 0
                            ? h.span(m.vote_submit_confirm_remaining({ remaining: progress.remaining }))
                            : null,
                          ballot.rules.favorite
                            ? h.span(
                                progress.favoriteEntry
                                  ? m.vote_submit_confirm_favorite({
                                      entry: m.vote_entry({ n: progress.favoriteEntry.number }),
                                    })
                                  : m.vote_submit_confirm_no_favorite(),
                              )
                            : null,
                          h.span(lockedText),
                        ),
                  h.div.class("flex flex-col gap-3").children(
                    FormError(h, formattedError),
                    h.div.class("flex justify-end gap-2").children(
                      dialog
                        .close(h.button.attr("data-slot", "alert-dialog-close").disabled(submitting))
                        .children(m.live_cancel()),
                      UiButton(h, {
                        variant: "solid",
                        pending: submitting,
                        "data-agent-confirm": lockedText,
                        onClick: opts.onConfirm,
                        children: m.vote_submit_confirm_action(),
                      }),
                    ),
                  ),
                ),
            ),
        ),
      ),
  });
};
