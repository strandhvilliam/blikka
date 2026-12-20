import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { type Ballot, BallotQuery, BallotsLayer, BallotsQuery } from "@/api/ballots.ts";
import { participantCaller } from "@/api/caller.ts";
import { trustedJson } from "@/api/client.ts";
import { LiveCompetitionQuery } from "@/api/live.ts";
import type { SessionUser } from "@/api/session.ts";
import { IconArrowLeft } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { NowShared } from "@/lib/now.ts";
import { m } from "@/paraglide/messages.js";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { nextOpenBallot } from "./BallotFinished.logic.ts";
import { BallotView } from "./BallotView.ts";

const VotePageMessage = UiSchema.TaggedEnum({
  GoToBallot: { ballot: trustedJson<Ballot>() },
  GoToPortal: {},
});

const VotePageInner = Html.component({
  name: "VotePage",
  props: Schema.Struct({
    slug: Schema.String,
    ballotId: Schema.String,
    session: trustedJson<SessionUser | null>(),
  }),
  model: Schema.Struct({}),
  message: VotePageMessage,
  reads: { now: NowShared },
  queries: {
    competition: {
      query: LiveCompetitionQuery,
      args: ({ props }) => ({ slug: props.slug }),
    },
    detail: {
      query: BallotQuery,
      args: ({ queries, props }) =>
        AsyncResult.isSuccess(queries.competition)
          ? { caller: participantCaller(queries.competition.value.id), id: props.ballotId }
          : undefined,
    },
    ballots: {
      query: BallotsQuery,
      args: ({ queries }) =>
        AsyncResult.isSuccess(queries.competition)
          ? {
              caller: participantCaller(queries.competition.value.id),
              competitionId: queries.competition.value.id,
            }
          : undefined,
    },
  },
}).make({
  init: () => ({}),
  head: ({ queries }) => [
    Head.title(
      AsyncResult.isSuccess(queries.competition)
        ? `${m.vote_title()} · ${queries.competition.value.name} · Blikka`
        : "Blikka",
    ),
  ],
  update: {
    GoToBallot: ($, { ballot }) =>
      $.run(
        AppNavigation.EventVote.push({
          params: { slug: $.props.slug, ballotId: ballot.id },
        }).pipe(Command.asNoop),
      ),
    GoToPortal: ($) =>
      $.run(
        AppNavigation.PortalEvent.push({
          params: { slug: $.props.slug },
          search: {},
        }).pipe(Command.asNoop),
      ),
  },
  view: (h) =>
    AsyncResult.match(h.queries.competition, {
      onInitial: () => RoutePending(h),
      onFailure: ({ cause }) => {
        const failure = Option.getOrUndefined(Cause.findErrorOption(cause));

        return failure && failure.status === 404 ? RouteNotFound(h) : RouteError(h);
      },
      onSuccess: ({ value: competition }) => {
        const caller = participantCaller(competition.id);
        const now = new Date(h.reads.now);
        const detailResult = h.queries.detail;
        const ballotsResult = h.queries.ballots;
        const detail = AsyncResult.isSuccess(detailResult) ? detailResult.value : null;
        const isPending = AsyncResult.isInitial(detailResult);
        const ballots = AsyncResult.isSuccess(ballotsResult) ? ballotsResult.value : null;
        const nextBallot = detail && ballots ? nextOpenBallot(ballots, detail.ballot.id, now) : null;

        return h.main
          .class(
            "mx-auto flex min-h-svh w-full max-w-[90rem] flex-col gap-3.5 px-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-4 lg:h-dvh lg:overflow-hidden lg:px-6",
          )
          .children(
            h.div.class("flex shrink-0 items-center justify-between gap-4").children(
              h.a
                .attr("href", AppRoute.EventWelcome.href({ params: { slug: h.props.slug }, search: {} }))
                .class(
                  "flex w-fit items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-sm font-medium text-foreground no-underline ring-1 ring-foreground/[0.06] transition-[scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-card/80",
                )
                .children(IconArrowLeft(h, { class: "size-4 text-muted-foreground" }), competition.name),
              LanguageSelect(h, { key: "vote-language", props: {} }),
            ),
            detail
              ? BallotView(h, {
                  key: detail.ballot.id,
                  props: {
                    caller,
                    detail,
                    ballots: ballots ?? undefined,
                    backHref: AppRoute.EventWelcome.href({ params: { slug: h.props.slug }, search: {} }),
                    backLabel: competition.name,
                    showNotes: false,
                    nextBallot,
                    hasNextBallotHandler: true,
                    hasOpenPortalHandler: true,
                  },
                  onEmit: {
                    NextBallot: ({ ballot }) => VotePageMessage.GoToBallot({ ballot }),
                    OpenPortal: () => VotePageMessage.GoToPortal(),
                  },
                })
              : null,
            !isPending && !detail
              ? h.div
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
                    h.p.class("text-sm text-balance text-muted-foreground").children(m.vote_not_open()),
                  )
              : null,
          );
      },
    }),
});

export const VotePage = VotePageInner.pipe(Component.provide(BallotsLayer));
