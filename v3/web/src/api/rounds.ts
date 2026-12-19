import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as EffectResult from "effect/Result";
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

export type RoundSplitBy = Round["split_by"];

export type RoundRanking = Round["ranking"];

export type RoundCreate = BodyOf<"rounds.create">;

export type RoundUpdate = BodyOf<"rounds.update">;

export type RoundBatchItem = BodyOf<"rounds.createBatch">["rounds"][number];

export type Result = ResponseOf<"rounds.results">["items"][number];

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

export type ResultsFilter = {
  topic_id?: string;
  class_id?: string;
  division_id?: string;
};

export class ResultsQuery extends Query.Service<ResultsQuery>()("rounds/Results", {
  args: {
    competitionId: Schema.String,
    roundId: Schema.String,
    topicId: Schema.UndefinedOr(Schema.String),
    classId: Schema.UndefinedOr(Schema.String),
    divisionId: Schema.UndefinedOr(Schema.String),
  },
  success: trustedJson<Array<Result>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [RoundsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId, topicId, classId, divisionId }) => {
        const query: ResultsFilter = {};

        if (topicId) {
          query.topic_id = topicId;
        }

        if (classId) {
          query.class_id = classId;
        }

        if (divisionId) {
          query.division_id = divisionId;
        }

        return unwrapItemsEffect(() =>
          api.client().GET("/rounds/{id}/results", {
            params: { path: { id: roundId }, query },
          }),
        );
      };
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
    body: trustedJson<RoundUpdate>(),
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

export class OpenRoundsBatch extends Command.Service<OpenRoundsBatch>()("rounds/OpenBatch", {
  args: { competitionId: Schema.String, roundIds: Schema.Array(Schema.String) },
  success: Schema.Struct({ opened: Schema.Number, skipped: Schema.Number }),
  error: Schema.Never,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundIds }) =>
        Effect.gen(function* () {
          let opened = 0;
          let skipped = 0;

          for (const roundId of roundIds) {
            const outcome = yield* Effect.result(
              unwrapEffect(() =>
                api
                  .client()
                  .POST("/rounds/{id}/open", { params: { path: { id: roundId } }, body: { closes_at: null } }),
              ),
            );

            if (EffectResult.isSuccess(outcome)) {
              opened += 1;
            } else {
              skipped += 1;
            }
          }

          return { opened, skipped };
        });
    }),
  );
}

export class UpdateRoundsWindowBatch extends Command.Service<UpdateRoundsWindowBatch>()("rounds/UpdateWindowBatch", {
  args: {
    competitionId: Schema.String,
    roundIds: Schema.Array(Schema.String),
    closesAt: Schema.NullOr(Schema.String),
  },
  success: Schema.Struct({ updated: Schema.Number, failed: Schema.Number }),
  error: Schema.Never,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundIds, closesAt }) =>
        Effect.forEach(
          roundIds,
          (roundId) =>
            Effect.result(
              unwrapEffect(() =>
                api.client().PATCH("/rounds/{id}", {
                  params: { path: { id: roundId } },
                  body: { closes_at: closesAt },
                }),
              ),
            ),
          { concurrency: 1 },
        ).pipe(
          Effect.map((outcomes) => {
            const updated = outcomes.filter(EffectResult.isSuccess).length;

            return { updated, failed: outcomes.length - updated };
          }),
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

export const RoundsLayer = Layer.mergeAll(
  RoundsQuery.layer,
  ResultsQuery.layer,
  CreateRound.layer,
  CreateRoundsBatch.layer,
  UpdateRound.layer,
  UpdateRoundsWindowBatch.layer,
  OpenRound.layer,
  OpenRoundsBatch.layer,
  DeleteRound.layer,
);
