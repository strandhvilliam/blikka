import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { whileAnyOpen } from "@/lib/live.ts";
import {
  ApiClient,
  ApiError,
  type BodyOf,
  type ResponseOf,
  trustedJson,
  unwrapEffect,
  unwrapItemsEffect,
} from "./client.ts";
import { EventTag } from "./competitions.ts";

export type Round = ResponseOf<"rounds.get">;

export type RoundTarget = Round["target"];

export type RoundCreate = BodyOf<"rounds.create">;

export type RoundBatchItem = BodyOf<"rounds.createBatch">["rounds"][number];

export type RoundRules = Round["rules"];

export type Result = ResponseOf<"rounds.results">["items"][number];

export type Voter = ResponseOf<"voters.list">["items"][number];

export const RoundsTag = Query.Tag("rounds");

export const RoundsListTag = Query.Tag("rounds/list");

export class RoundsQuery extends Query.Service<RoundsQuery>()("rounds/List", {
  args: { competitionId: Schema.String },
  success: trustedJson<Array<Round>>(),
  error: ApiError,
  staleTime: "30 seconds",
  refetchInterval: (result) => (AsyncResult.isSuccess(result) ? whileAnyOpen(result.value) : undefined),
  tags: [RoundsTag, RoundsListTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapItemsEffect(() => api.client().GET("/rounds", { params: { query: { competition_id: competitionId } } }));
    }),
  );
}

export class ResultsQuery extends Query.Service<ResultsQuery>()("rounds/Results", {
  args: { competitionId: Schema.String, roundId: Schema.String },
  success: trustedJson<Array<Result>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [RoundsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId }) =>
        unwrapItemsEffect(() => api.client().GET("/rounds/{id}/results", { params: { path: { id: roundId } } }));
    }),
  );
}

export class VotersQuery extends Query.Service<VotersQuery>()("rounds/Voters", {
  args: { competitionId: Schema.String, roundId: Schema.String },
  success: trustedJson<Array<Voter>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [RoundsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId }) =>
        unwrapItemsEffect(() => api.client().GET("/voters", { params: { query: { round_id: roundId } } }));
    }),
  );
}

export class CreateRound extends Command.Service<CreateRound>()("rounds/Create", {
  args: { competitionId: Schema.String, body: trustedJson<Omit<RoundCreate, "competition_id">>() },
  success: trustedJson<Round>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, body }) =>
        unwrapEffect(() => api.client().POST("/rounds", { body: { competition_id: competitionId, ...body } }));
    }),
  );
}

export class CreateRoundsBatch extends Command.Service<CreateRoundsBatch>()("rounds/CreateBatch", {
  args: { competitionId: Schema.String, rounds: trustedJson<ReadonlyArray<RoundBatchItem>>() },
  success: trustedJson<ResponseOf<"rounds.createBatch">>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, rounds }) =>
        unwrapEffect(() =>
          api.client().POST("/rounds/batch", { body: { competition_id: competitionId, rounds: [...rounds] } }),
        );
    }),
  );
}

export class UpdateRound extends Command.Service<UpdateRound>()("rounds/Update", {
  args: {
    competitionId: Schema.String,
    roundId: Schema.String,
    body: trustedJson<{ name?: string; closes_at?: string | null }>(),
  },
  success: trustedJson<Round>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId, body }) =>
        unwrapEffect(() => api.client().PATCH("/rounds/{id}", { params: { path: { id: roundId } }, body }));
    }),
  );
}

export class OpenRound extends Command.Service<OpenRound>()("rounds/Open", {
  args: { competitionId: Schema.String, roundId: Schema.String, closesAt: Schema.NullOr(Schema.String) },
  success: trustedJson<Round>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId, closesAt }) =>
        unwrapEffect(() =>
          api.client().POST("/rounds/{id}/open", { params: { path: { id: roundId } }, body: { closes_at: closesAt } }),
        );
    }),
  );
}

export class DeleteRound extends Command.Service<DeleteRound>()("rounds/Delete", {
  args: { competitionId: Schema.String, roundId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [RoundsListTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId }) =>
        unwrapEffect(() => api.client().DELETE("/rounds/{id}", { params: { path: { id: roundId } } })).pipe(
          Effect.asVoid,
        );
    }),
  );
}

export class InviteJuror extends Command.Service<InviteJuror>()("rounds/InviteJuror", {
  args: { competitionId: Schema.String, roundId: Schema.String, name: Schema.String, email: Schema.String },
  success: trustedJson<ResponseOf<"voters.invite">>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId, name, email }) =>
        unwrapEffect(() => api.client().POST("/voters", { body: { round_id: roundId, name, email } }));
    }),
  );
}

export class RenewLink extends Command.Service<RenewLink>()("rounds/RenewLink", {
  args: { competitionId: Schema.String, voterId: Schema.String },
  success: trustedJson<ResponseOf<"voters.renewToken">>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ voterId }) =>
        unwrapEffect(() => api.client().POST("/voters/{id}/token", { params: { path: { id: voterId } } }));
    }),
  );
}

export class RevokeVoter extends Command.Service<RevokeVoter>()("rounds/RevokeVoter", {
  args: { competitionId: Schema.String, voterId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ voterId }) =>
        unwrapEffect(() => api.client().DELETE("/voters/{id}", { params: { path: { id: voterId } } })).pipe(
          Effect.asVoid,
        );
    }),
  );
}

export const jurorLink = (token: string) =>
  typeof window === "undefined" ? `/judge/${token}` : `${window.location.origin}/judge/${token}`;

export const RoundsLayer = Layer.mergeAll(
  RoundsQuery.layer,
  ResultsQuery.layer,
  VotersQuery.layer,
  CreateRound.layer,
  CreateRoundsBatch.layer,
  UpdateRound.layer,
  OpenRound.layer,
  DeleteRound.layer,
  InviteJuror.layer,
  RenewLink.layer,
  RevokeVoter.layer,
);
