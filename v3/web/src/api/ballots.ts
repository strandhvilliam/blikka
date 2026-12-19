import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import type { Caller } from "./caller.ts";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect, unwrapItemsEffect } from "./client.ts";

export type Ballot = ResponseOf<"ballots.list">["items"][number];

export type BallotDetail = ResponseOf<"ballots.get">;

export type BallotVote = BallotDetail["votes"][number];

export type BallotStar = BallotDetail["stars"][number];

export const BallotsTag = Query.Tag("ballots");

export class BallotsQuery extends Query.Service<BallotsQuery>()("ballots/List", {
  args: { caller: trustedJson<Caller>(), competitionId: Schema.UndefinedOr(Schema.String) },
  success: trustedJson<Array<Ballot>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [BallotsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ caller, competitionId }) =>
        unwrapItemsEffect(() =>
          api.client(caller).GET("/portal/ballots", {
            params: { query: competitionId ? { competition_id: competitionId } : {} },
          }),
        );
    }),
  );
}

export class BallotQuery extends Query.Service<BallotQuery>()("ballots/Get", {
  args: { caller: trustedJson<Caller>(), id: Schema.String },
  success: trustedJson<BallotDetail>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [BallotsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ caller, id }) =>
        unwrapEffect(() => api.client(caller).GET("/portal/ballots/{id}", { params: { path: { id } } }));
    }),
  );
}

export type VoteInput = {
  entryId: string;
  favorite?: boolean;
  note?: string | null;
};

export class VoteEntry extends Command.Service<VoteEntry>()("ballots/Vote", {
  args: { caller: trustedJson<Caller>(), id: Schema.String, vote: trustedJson<VoteInput>() },
  success: trustedJson<ResponseOf<"ballots.vote">>(),
  error: ApiError,
  invalidates: ({ caller, id }) => [BallotQuery.entry({ caller, id })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ caller, id, vote: { entryId, ...body } }) =>
        unwrapEffect(() =>
          api.client(caller).PUT("/portal/ballots/{id}/votes/{entry_id}", {
            params: { path: { id, entry_id: entryId } },
            body,
          }),
        );
    }),
  );
}

export class UnvoteEntry extends Command.Service<UnvoteEntry>()("ballots/Unvote", {
  args: { caller: trustedJson<Caller>(), id: Schema.String, entryId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: ({ caller, id }) => [BallotQuery.entry({ caller, id })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ caller, id, entryId }) =>
        unwrapEffect(() =>
          api.client(caller).DELETE("/portal/ballots/{id}/votes/{entry_id}", {
            params: { path: { id, entry_id: entryId } },
          }),
        ).pipe(Effect.asVoid);
    }),
  );
}

export class ReorderBallotVotes extends Command.Service<ReorderBallotVotes>()("ballots/Reorder", {
  args: { caller: trustedJson<Caller>(), id: Schema.String, entryIds: Schema.Array(Schema.String) },
  success: trustedJson<ResponseOf<"ballots.reorder">>(),
  error: ApiError,
  invalidates: ({ caller, id }) => [BallotQuery.entry({ caller, id })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ caller, id, entryIds }) =>
        unwrapEffect(() =>
          api.client(caller).PUT("/portal/ballots/{id}/order", {
            params: { path: { id } },
            body: { entry_ids: [...entryIds] },
          }),
        );
    }),
  );
}

export class SetBallotStar extends Command.Service<SetBallotStar>()("ballots/SetStar", {
  args: { caller: trustedJson<Caller>(), id: Schema.String, entryId: Schema.String, stars: Schema.Int },
  success: trustedJson<BallotStar>(),
  error: ApiError,
  invalidates: ({ caller, id }) => [BallotQuery.entry({ caller, id })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ caller, id, entryId, stars }) =>
        unwrapEffect(() =>
          api.client(caller).PUT("/portal/ballots/{id}/stars/{entry_id}", {
            params: { path: { id, entry_id: entryId } },
            body: { stars },
          }),
        );
    }),
  );
}

export class ClearBallotStar extends Command.Service<ClearBallotStar>()("ballots/ClearStar", {
  args: { caller: trustedJson<Caller>(), id: Schema.String, entryId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: ({ caller, id }) => [BallotQuery.entry({ caller, id })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ caller, id, entryId }) =>
        unwrapEffect(() =>
          api.client(caller).DELETE("/portal/ballots/{id}/stars/{entry_id}", {
            params: { path: { id, entry_id: entryId } },
          }),
        ).pipe(Effect.asVoid);
    }),
  );
}

export class SubmitBallot extends Command.Service<SubmitBallot>()("ballots/Submit", {
  args: { caller: trustedJson<Caller>(), id: Schema.String },
  success: trustedJson<Ballot>(),
  error: ApiError,
  invalidates: () => [BallotsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ caller, id }) =>
        unwrapEffect(() => api.client(caller).POST("/portal/ballots/{id}/submit", { params: { path: { id } } }));
    }),
  );
}

export const BallotsLayer = Layer.mergeAll(
  BallotsQuery.layer,
  BallotQuery.layer,
  VoteEntry.layer,
  UnvoteEntry.layer,
  ReorderBallotVotes.layer,
  SetBallotStar.layer,
  ClearBallotStar.layer,
  SubmitBallot.layer,
);
