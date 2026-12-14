import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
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

export type Topic = ResponseOf<"topics.list">["items"][number];

export const TopicsTag = Query.Tag("topics");

export class TopicsQuery extends Query.Service<TopicsQuery>()("topics/List", {
  args: { competitionId: Schema.String },
  success: trustedJson<Array<Topic>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [TopicsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapItemsEffect(() => api.client().GET("/topics", { params: { query: { competition_id: competitionId } } }));
    }),
  );
}

export class CreateTopic extends Command.Service<CreateTopic>()("topics/Create", {
  args: { competitionId: Schema.String, name: Schema.String },
  success: trustedJson<Topic>(),
  error: ApiError,
  invalidates: () => [TopicsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, name }) =>
        unwrapEffect(() => api.client().POST("/topics", { body: { competition_id: competitionId, name } }));
    }),
  );
}

export class UpdateTopic extends Command.Service<UpdateTopic>()("topics/Update", {
  args: { competitionId: Schema.String, id: Schema.String, body: trustedJson<BodyOf<"topics.update">>() },
  success: trustedJson<Topic>(),
  error: ApiError,
  invalidates: () => [TopicsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id, body }) =>
        unwrapEffect(() => api.client().PATCH("/topics/{id}", { params: { path: { id } }, body }));
    }),
  );
}

export class DeleteTopic extends Command.Service<DeleteTopic>()("topics/Delete", {
  args: { competitionId: Schema.String, id: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [TopicsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().DELETE("/topics/{id}", { params: { path: { id } } })).pipe(Effect.asVoid);
    }),
  );
}

export const TopicsLayer = Layer.mergeAll(TopicsQuery.layer, CreateTopic.layer, UpdateTopic.layer, DeleteTopic.layer);
