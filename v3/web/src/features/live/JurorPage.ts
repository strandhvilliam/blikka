import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { type Ballot, BallotQuery, BallotsLayer, BallotsQuery } from "@/api/ballots.ts";
import { jurorCaller } from "@/api/caller.ts";
import { trustedJson } from "@/api/client.ts";
import { IconCheck } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { NowShared } from "@/lib/now.ts";
import { ballotSliceLabel } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { nextOpenBallot } from "./BallotFinished.logic.ts";
import { BallotView } from "./BallotView.ts";

const JurorPageModel = Schema.Struct({
  selectedBallotId: Schema.NullOr(Schema.String),
});

const JurorPageMessage = UiSchema.TaggedEnum({
  SelectedBallot: { ballotId: Schema.String },
  GoToBallot: { ballot: trustedJson<Ballot>() },
});

const resolveBallot = (ballots: ReadonlyArray<Ballot>, selectedId: string | null): Ballot | null => {
  if (ballots.length === 0) {
    return null;
  }

  if (selectedId) {
    const match = ballots.find((ballot) => ballot.id === selectedId);

    if (match) {
      return match;
    }
  }

  return ballots.find((ballot) => ballot.submitted_at === null) ?? ballots[0]!;
};

const JurorPageInner = Html.component({
  name: "JurorPage",
  props: Schema.Struct({
    token: Schema.String,
  }),
  model: JurorPageModel,
  message: JurorPageMessage,
  reads: { now: NowShared },
  queries: {
    ballots: {
      query: BallotsQuery,
      args: ({ props }) => ({ caller: jurorCaller(props.token), competitionId: undefined }),
    },
    detail: {
      query: BallotQuery,
      args: ({ queries, props, model }) => {
        if (!AsyncResult.isSuccess(queries.ballots)) {
          return undefined;
        }

        const active = resolveBallot(queries.ballots.value, model.selectedBallotId);

        return active ? { caller: jurorCaller(props.token), id: active.id } : undefined;
      },
    },
  },
}).make({
  init: () => ({ selectedBallotId: null }),
  head: () => [Head.title(`${m.vote_judging_title()} · Blikka`)],
  update: {
    SelectedBallot: ($, { ballotId }) => $.evolve({ selectedBallotId: ballotId }),
    GoToBallot: ($, { ballot }) => $.evolve({ selectedBallotId: ballot.id }),
  },
  view: (h, model) =>
    AsyncResult.match(h.queries.ballots, {
      onInitial: () => RoutePending(h),
      onFailure: () => RouteError(h),
      onSuccess: ({ value: ballots }) => {
        const active = resolveBallot(ballots, model.selectedBallotId);
        const caller = jurorCaller(h.props.token);
        const now = new Date(h.reads.now);
        const nextBallot = active ? nextOpenBallot(ballots, active.id, now) : null;

        return h.main
          .class(
            "mx-auto flex min-h-svh w-full max-w-[90rem] flex-col gap-3.5 px-4 py-4 lg:h-dvh lg:overflow-hidden lg:px-6",
          )
          .children(
            h.div
              .class("flex shrink-0 items-center justify-between gap-4")
              .children(Wordmark(h), LanguageSelect(h, { key: "juror-language", props: {} })),
            ballots.length > 1 && active
              ? h.nav
                  .attr("aria-label", m.vote_judging_title())
                  .class("flex shrink-0 items-center gap-2 overflow-x-auto pb-1")
                  .children(
                    ...ballots.map((item) => {
                      const isCurrent = item.id === active.id;

                      return h.button
                        .key(item.id)
                        .attr("type", "button")
                        .attr("aria-current", isCurrent ? "page" : undefined)
                        .class(
                          isCurrent
                            ? "inline-flex shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3.5 py-1.5 text-xs font-medium text-background"
                            : "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                        )
                        .on("click", JurorPageMessage.SelectedBallot({ ballotId: item.id }))
                        .children(
                          item.submitted_at ? IconCheck(h, { size: 12 }) : null,
                          ballotSliceLabel(item, m.vote_judging_title(), {
                            allBallots: ballots,
                            formatRound: (n) => m.vote_round_number({ n }),
                          }),
                        );
                    }),
                  )
              : null,
            active
              ? AsyncResult.match(h.queries.detail, {
                  onInitial: () => RoutePending(h),
                  onFailure: () => RouteError(h),
                  onSuccess: ({ value: detail }) =>
                    BallotView(h, {
                      key: detail.ballot.id,
                      props: {
                        caller,
                        detail,
                        ballots,
                        nextBallot,
                        hasNextBallotHandler: ballots.length > 1,
                      },
                      onEmit: {
                        NextBallot: ({ ballot }) => JurorPageMessage.GoToBallot({ ballot }),
                        OpenPortal: () => undefined,
                      },
                    }),
                })
              : h.div
                  .class(
                    "relative mx-auto my-auto flex w-full max-w-md flex-col items-center gap-2 px-6 py-10 text-center",
                  )
                  .children(
                    h.span
                      .attr("aria-hidden", "true")
                      .class("absolute top-0 left-0 size-3.5 border-t border-l border-foreground/20"),
                    h.span
                      .attr("aria-hidden", "true")
                      .class("absolute top-0 right-0 size-3.5 border-t border-r border-foreground/20"),
                    h.span
                      .attr("aria-hidden", "true")
                      .class("absolute bottom-0 left-0 size-3.5 border-b border-l border-foreground/20"),
                    h.span
                      .attr("aria-hidden", "true")
                      .class("absolute right-0 bottom-0 size-3.5 border-r border-b border-foreground/20"),
                    h.h1
                      .class("text-xl font-semibold tracking-tight text-balance")
                      .children(m.vote_invalid_link_title()),
                    h.p
                      .class("max-w-sm text-sm text-balance text-muted-foreground")
                      .children(m.vote_invalid_link_body()),
                  ),
          );
      },
    }),
});

export const JurorPage = JurorPageInner.pipe(Component.provide(BallotsLayer));
