import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Html from "effect/ui/html/Html";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { RoundVotersQuery } from "@/api/rounds.ts";
import { IconChevronLeft, IconChevronRight, IconCircleCheckFilled } from "@/components/icons.ts";
import { SearchField } from "@/components/SearchField.ts";
import { SideSheetView } from "@/components/SideSheet.ts";
import { formatRelative } from "@/lib/format.ts";
import { fullName } from "@/lib/names.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference } from "@/lib/reference.ts";
import { AppRoute } from "@/routes/routes.ts";
import { progressBucketCount, progressFilledBuckets } from "./judging.logic.ts";

const PeerVotersModel = Schema.Struct({
  typed: Schema.String,
  query: Schema.String,
  page: Schema.Number,
});

const PeerVotersMessage = UiSchema.TaggedEnum({
  SetTyped: { value: Schema.String },
  CommitQuery: { value: Schema.String },
  SetPage: { page: Schema.Number },
  Close: {},
  Noop: {},
});

const PeerVotersEvents = UiSchema.TaggedEnum({
  Closed: {},
});

const TurnoutRing = <M>(h: Html.H<M>, done: number, total: number) => {
  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  const ratio = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  const filled = circumference * ratio;
  const complete = total > 0 && done >= total;

  return h.span
    .attr("aria-hidden", "true")
    .class("grid size-[18px] shrink-0 place-items-center")
    .children(
      h.svg
        .attrs({ width: "18", height: "18", viewBox: "0 0 18 18" })
        .class(complete ? "text-leaf" : "text-foreground")
        .children(
          h.circle.attrs({
            cx: "9",
            cy: "9",
            r: String(radius),
            fill: "none",
            stroke: "currentColor",
            "stroke-opacity": "0.14",
            "stroke-width": "2.2",
          }),
          h.circle.attrs({
            cx: "9",
            cy: "9",
            r: String(radius),
            fill: "none",
            stroke: "currentColor",
            "stroke-width": "2.2",
            "stroke-linecap": "round",
            "stroke-dasharray": `${filled.toFixed(1)} ${circumference.toFixed(1)}`,
            transform: "rotate(-90 9 9)",
          }),
        ),
    );
};

export const PeerTurnoutTrigger = <M>(
  h: Html.H<M>,
  opts: {
    readonly voted: number;
    readonly eligibleVoters: number;
    readonly onClick: M;
  },
) => {
  const waiting = Math.max(0, opts.eligibleVoters - opts.voted);
  const subLabel = opts.eligibleVoters === 0 ? "no voters" : waiting === 0 ? "all voted" : `${waiting} waiting`;

  return h.button
    .attr("type", "button")
    .on("click", opts.onClick)
    .class(
      "inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card ps-2.5 pe-3 text-[0.8125rem] font-medium text-foreground transition-transform duration-150 ease-out hover:border-foreground/25 hover:bg-muted/50 motion-safe:active:scale-[0.97]",
    )
    .children(
      TurnoutRing(h, opts.voted, opts.eligibleVoters),
      h.span.class("font-mono text-xs tabular-nums").children(`${opts.voted}/${opts.eligibleVoters}`),
      h.span.class("text-xs font-normal text-muted-foreground").children(subLabel),
    );
};

const SheetSegmentedBar = <M>(h: Html.H<M>, done: number, total: number) => {
  const count = progressBucketCount(total, 22);

  if (count === 0) {
    return null;
  }

  const filled = progressFilledBuckets(done, total, 22);
  const complete = done >= total && total > 0;

  return h.ol
    .attr("aria-hidden", "true")
    .class("flex w-full items-center gap-1")
    .children(
      ...Array.from({ length: count }, (_, index) =>
        h.li
          .key(`sheet-seg-${index}`)
          .class(
            `h-1 flex-1 rounded-full ${index < filled ? (complete ? "bg-leaf" : "bg-foreground") : "bg-foreground/12"}`,
          ),
      ),
    );
};

const VoterStatusIcon = <M>(h: Html.H<M>, voted: boolean) => {
  if (voted) {
    return h.span
      .attr("title", "Voted")
      .attr("aria-hidden", "true")
      .class("inline-flex shrink-0 items-center text-leaf")
      .children(IconCircleCheckFilled(h, { size: 15 }));
  }

  return h.span
    .attr("title", "Waiting")
    .attr("aria-hidden", "true")
    .class(
      "inline-flex shrink-0 items-center text-muted-foreground/65 transition-colors duration-100 group-hover:text-muted-foreground",
    )
    .children(
      h.svg.attrs({ width: "15", height: "15", viewBox: "0 0 15 15" }).children(
        h.circle.attrs({
          cx: "7.5",
          cy: "7.5",
          r: "5.5",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.5",
          "stroke-linecap": "round",
          "stroke-dasharray": "1.3 3.02",
          transform: "rotate(-90 7.5 7.5)",
        }),
      ),
    );
};

export const PeerVotersSheet = Html.component({
  name: "PeerVotersSheet",
  props: Schema.Struct({
    orgSlug: Schema.String,
    competitionId: Schema.String,
    roundId: Schema.String,
    competition: trustedJson<Competition>(),
    voted: Schema.Number,
    eligibleVoters: Schema.Number,
    open: Schema.Boolean,
  }),
  model: PeerVotersModel,
  message: PeerVotersMessage,
  events: PeerVotersEvents,
  reads: { now: NowShared },
  queries: {
    voters: {
      query: RoundVotersQuery,
      args: ({ props, model }) => ({
        competitionId: props.competitionId,
        roundId: props.roundId,
        page: model.page,
        query: model.query,
      }),
    },
  },
}).make({
  init: () => ({
    typed: "",
    query: "",
    page: 1,
  }),
  subscriptions: ({ model }) => {
    const trimmed = model.typed.trim();

    return [
      trimmed !== model.query &&
        Subscription.make("debounce-voter-search", model.typed, (value) =>
          Stream.fromEffect(Effect.sleep("200 millis")).pipe(
            Stream.as(PeerVotersMessage.CommitQuery({ value: value.trim() })),
          ),
        ),
    ];
  },
  update: {
    SetTyped: ($, { value }) =>
      value.trim() === "" ? $.evolve({ typed: value, query: "", page: 1 }) : $.evolve({ typed: value }),
    CommitQuery: ($, { value }) => $.evolve({ query: value, page: 1 }),
    SetPage: ($, { page }) => $.evolve({ page: Math.max(1, page) }),
    Close: ($) => $.evolve({ typed: "", query: "", page: 1 }).emit(PeerVotersEvents.Closed()),
    Noop: ($) => $.model,
  },
  view: (h, model) => {
    const result = AsyncResult.isSuccess(h.queries.voters) ? h.queries.voters.value : null;
    const voters = result ? result.items : [];
    const pagination = result ? result.pagination : null;
    const loaded = result !== null;
    const failed = AsyncResult.isFailure(h.queries.voters);
    const now = new Date(h.reads.now);

    const total = h.props.eligibleVoters;
    const votedCount = h.props.voted;
    const pct = total > 0 ? Math.min(100, Math.round((votedCount / total) * 100)) : 0;

    const minRefCols =
      (h.props.competition.reference_prefix ? h.props.competition.reference_prefix.length + 1 : 0) +
      (h.props.competition.reference_digits ?? 0) +
      1;

    const refCols = voters.reduce(
      (max, voter) => Math.max(max, formatReference(h.props.competition, voter.reference).length + 1),
      Math.max(4, minRefCols),
    );

    const currentPage = pagination ? Math.min(model.page, Math.max(1, pagination.max_page)) : model.page;
    const maxPage = pagination ? pagination.max_page : 1;

    const header = h.div.class("flex flex-col gap-3").children(
      h.div
        .class("flex flex-col gap-2")
        .children(
          h.div
            .class("flex items-baseline justify-between gap-2 text-xs")
            .children(
              h.span
                .class("text-muted-foreground")
                .children(
                  h.span.class("font-mono font-semibold text-foreground tabular-nums").children(String(votedCount)),
                  " of ",
                  h.span.class("font-mono tabular-nums").children(String(total)),
                  " voted",
                ),
              h.span.class("font-mono text-[11px] text-muted-foreground tabular-nums").children(`${pct}%`),
            ),
          SheetSegmentedBar(h, votedCount, total),
        ),
      SearchField(h, {
        label: "Find participant or #number",
        value: model.typed,
        onChange: (value) => PeerVotersMessage.SetTyped({ value }),
      }),
    );

    const body = failed
      ? h.p.class("px-3 py-8 text-center text-xs text-muted-foreground").children("Could not load participant list.")
      : !loaded
        ? h.p.class("px-3 py-8 text-center text-xs text-muted-foreground").children("Loading participants…")
        : voters.length === 0
          ? h.p
              .class("px-3 py-8 text-center text-xs text-muted-foreground")
              .children(model.query !== "" ? "No participants match that search." : "No eligible participants yet.")
          : h.div.class("flex flex-col gap-0.5").children(
              ...voters.flatMap((voter, index) => {
                const voted = voter.voted_at !== null;
                const previous = index > 0 ? voters[index - 1] : undefined;
                const showDivider = voted && previous !== undefined && previous.voted_at === null;
                const ref = formatReference(h.props.competition, voter.reference);

                const href = AppRoute.EventParticipant.href({
                  params: {
                    orgSlug: h.props.orgSlug,
                    eventSlug: h.props.competition.slug,
                    participantId: voter.participant_id,
                  },
                });

                const row = h.a
                  .key(voter.participant_id)
                  .attr("href", href)
                  .class(
                    "group flex items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] no-underline transition-colors duration-100 hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:bg-muted",
                  )
                  .children(
                    h.div.class("flex min-w-0 items-center gap-2").children(
                      VoterStatusIcon(h, voted),
                      h.span
                        .class(
                          "shrink-0 whitespace-nowrap font-mono text-[11px] text-muted-foreground tabular-nums transition-colors duration-100 group-hover:text-foreground/75",
                        )
                        .style({ minWidth: `${refCols}ch` })
                        .children(`#${ref}`),
                      h.span
                        .class(
                          `truncate transition-colors duration-100 ${
                            voted ? "text-muted-foreground group-hover:text-foreground" : "font-medium text-foreground"
                          }`,
                        )
                        .children(fullName(voter)),
                    ),
                    h.div.class("flex shrink-0 items-center gap-1.5").children(
                      voter.voted_at
                        ? h.span
                            .class("whitespace-nowrap font-mono text-[11px] text-muted-foreground tabular-nums")
                            .children(formatRelative(voter.voted_at, now))
                        : null,
                      IconChevronRight(h, {
                        "aria-hidden": true,
                        size: 13,
                        class:
                          "shrink-0 -translate-x-0.5 text-muted-foreground/80 opacity-0 transition-[opacity,transform] duration-100 ease-out group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100",
                      }),
                    ),
                  );

                return showDivider
                  ? [
                      h.div.key("voted-divider").attr("aria-hidden", "true").class("my-1.5 border-t border-border/70"),
                      row,
                    ]
                  : [row];
              }),
            );

    const footer = h.div.class("flex w-full items-center justify-between gap-3").children(
      h.span.class("truncate").children("Shows who has voted, not their picks"),
      maxPage > 1
        ? h.nav
            .attr("aria-label", "Participant turnout pages")
            .class("flex shrink-0 items-center gap-1")
            .children(
              h.button
                .attr("type", "button")
                .attr("aria-label", "Previous page")
                .prop("disabled", currentPage <= 1)
                .on("click", PeerVotersMessage.SetPage({ page: currentPage - 1 }))
                .class(
                  "inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors duration-100 hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35",
                )
                .children(IconChevronLeft(h, { size: 14 })),
              h.span
                .class("min-w-9 text-center font-mono text-[11px] tabular-nums")
                .children(`${currentPage} / ${maxPage}`),
              h.button
                .attr("type", "button")
                .attr("aria-label", "Next page")
                .prop("disabled", currentPage >= maxPage)
                .on("click", PeerVotersMessage.SetPage({ page: currentPage + 1 }))
                .class(
                  "inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors duration-100 hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35",
                )
                .children(IconChevronRight(h, { size: 14 })),
            )
        : null,
    );

    return SideSheetView(h, {
      key: `peer-voters-sheet-${h.props.roundId}`,
      open: h.props.open,
      title: "Participant turnout",
      header,
      footer,
      onOpenChange: (open) => (open ? PeerVotersMessage.Noop() : PeerVotersMessage.Close()),
      children: body,
    });
  },
});
