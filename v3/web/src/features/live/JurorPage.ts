import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import { BallotQuery, BallotsLayer, BallotsQuery } from "@/api/ballots.ts";
import { jurorCaller } from "@/api/caller.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { m } from "@/paraglide/messages.js";
import { BallotView } from "./BallotView.ts";

const JurorPageInner = Html.component({
  name: "JurorPage",
  props: Schema.Struct({
    token: Schema.String,
  }),
  model: Schema.Struct({}),
  message: Schema.Never,
  queries: {
    ballots: {
      query: BallotsQuery,
      args: ({ props }) => ({ caller: jurorCaller(props.token), competitionId: undefined }),
    },
    detail: {
      query: BallotQuery,
      args: ({ queries, props }) => {
        if (!AsyncResult.isSuccess(queries.ballots)) {
          return undefined;
        }

        const first = queries.ballots.value[0];

        return first ? { caller: jurorCaller(props.token), id: first.id } : undefined;
      },
    },
  },
}).make({
  init: () => ({}),
  head: () => [Head.title(`${m.vote_judging_title()} · Blikka`)],
  update: ($) => $.model,
  view: (h) =>
    AsyncResult.match(h.queries.ballots, {
      onInitial: () => RoutePending(h),
      onFailure: () => RouteError(h),
      onSuccess: ({ value: ballots }) => {
        const ballot = ballots[0];
        const caller = jurorCaller(h.props.token);

        return h.main
          .class(
            "mx-auto flex min-h-svh w-full max-w-[90rem] flex-col gap-3.5 px-4 py-4 lg:h-dvh lg:overflow-hidden lg:px-6",
          )
          .children(
            h.div
              .class("flex shrink-0 items-center justify-between gap-4")
              .children(Wordmark(h), LanguageSelect(h, { key: "juror-language", props: {} })),
            ballot
              ? AsyncResult.match(h.queries.detail, {
                  onInitial: () => RoutePending(h),
                  onFailure: () => RouteError(h),
                  onSuccess: ({ value: detail }) =>
                    BallotView(h, {
                      key: detail.ballot.id,
                      props: { caller, detail },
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
