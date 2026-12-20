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

export type RoundJurorSummary = Round["jurors"][number];

export type RoundStatus = Round["status"];

export type RoundTarget = Round["target"];

export type RoundScope = Round["scope"];

export type RoundRanking = Round["ranking"];

export type RoundCreate = BodyOf<"rounds.create">;

export type RoundUpdate = BodyOf<"rounds.update">;

export type RoundBatchItem = BodyOf<"rounds.createBatch">["rounds"][number];

export type Result = ResponseOf<"rounds.results">["items"][number];

export type RoundVoterList = ResponseOf<"rounds.voters">;

export type RoundVoter = RoundVoterList["items"][number];

export const VOTERS_PAGE_SIZE = 50;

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
  args: {
    competitionId: Schema.String,
    roundId: Schema.String,
  },
  success: trustedJson<Array<Result>>(),
  error: ApiError,
  staleTime: "15 seconds",
  tags: [RoundsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId }) =>
        unwrapItemsEffect(() =>
          api.client().GET("/rounds/{id}/results", {
            params: { path: { id: roundId }, query: { limit: "100" } },
          }),
        );
    }),
  );
}

export class RoundVotersQuery extends Query.Service<RoundVotersQuery>()("rounds/Voters", {
  args: {
    competitionId: Schema.String,
    roundId: Schema.String,
    page: Schema.Number,
    query: Schema.String,
  },
  success: trustedJson<RoundVoterList>(),
  error: ApiError,
  staleTime: "15 seconds",
  tags: [RoundsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId, page, query }) => {
        const trimmed = query.trim();

        const queryParams = trimmed
          ? { page: String(page), limit: String(VOTERS_PAGE_SIZE), query: trimmed }
          : { page: String(page), limit: String(VOTERS_PAGE_SIZE) };

        return unwrapEffect(() =>
          api.client().GET("/rounds/{id}/voters", {
            params: {
              path: { id: roundId },
              query: queryParams,
            },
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

export class CloseRound extends Command.Service<CloseRound>()("rounds/Close", {
  args: { competitionId: Schema.String, roundId: Schema.String },
  success: trustedJson<Round>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId }) =>
        unwrapEffect(() => api.client().POST("/rounds/{id}/close", { params: { path: { id: roundId } } }));
    }),
  );
}

export class ReopenRound extends Command.Service<ReopenRound>()("rounds/Reopen", {
  args: {
    competitionId: Schema.String,
    roundId: Schema.String,
    closesAt: Schema.UndefinedOr(Schema.NullOr(Schema.String)),
  },
  success: trustedJson<Round>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId, closesAt }) =>
        unwrapEffect(() =>
          api.client().POST("/rounds/{id}/reopen", {
            params: { path: { id: roundId } },
            body: closesAt === undefined ? {} : { closes_at: closesAt },
          }),
        );
    }),
  );
}

export class SetRoundJurors extends Command.Service<SetRoundJurors>()("rounds/SetJurors", {
  args: { competitionId: Schema.String, roundId: Schema.String, jurorIds: Schema.Array(Schema.String) },
  success: trustedJson<Round>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId, jurorIds }) =>
        unwrapEffect(() =>
          api.client().PUT("/rounds/{id}/jurors", {
            params: { path: { id: roundId } },
            body: { juror_ids: [...jurorIds] },
          }),
        );
    }),
  );
}

export class UnlockJurorBallot extends Command.Service<UnlockJurorBallot>()("rounds/UnlockJurorBallot", {
  args: { competitionId: Schema.String, roundId: Schema.String, jurorId: Schema.String },
  success: trustedJson<Round>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId, jurorId }) =>
        unwrapEffect(() =>
          api.client().POST("/rounds/{id}/jurors/{juror_id}/unlock", {
            params: { path: { id: roundId, juror_id: jurorId } },
          }),
        );
    }),
  );
}

export class SyncRoundEntries extends Command.Service<SyncRoundEntries>()("rounds/SyncEntries", {
  args: { competitionId: Schema.String, roundId: Schema.String },
  success: trustedJson<Round>(),
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId }) =>
        unwrapEffect(() => api.client().POST("/rounds/{id}/sync-entries", { params: { path: { id: roundId } } }));
    }),
  );
}

export class RemoveRoundEntry extends Command.Service<RemoveRoundEntry>()("rounds/RemoveEntry", {
  args: { competitionId: Schema.String, roundId: Schema.String, entryId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ roundId, entryId }) =>
        unwrapEffect(() =>
          api.client().DELETE("/rounds/{id}/entries/{entry_id}", {
            params: { path: { id: roundId, entry_id: entryId } },
          }),
        ).pipe(Effect.asVoid);
    }),
  );
}

export class DeleteRound extends Command.Service<DeleteRound>()("rounds/Delete", {
  args: { competitionId: Schema.String, roundId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [RoundsListTag, RoundsTag],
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
  RoundVotersQuery.layer,
  CreateRound.layer,
  CreateRoundsBatch.layer,
  UpdateRound.layer,
  OpenRound.layer,
  CloseRound.layer,
  ReopenRound.layer,
  SetRoundJurors.layer,
  UnlockJurorBallot.layer,
  SyncRoundEntries.layer,
  RemoveRoundEntry.layer,
  DeleteRound.layer,
);
