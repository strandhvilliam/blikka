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

export type Class = ResponseOf<"classes.list">["items"][number];

export const ClassesTag = Query.Tag("classes");

export class ClassesQuery extends Query.Service<ClassesQuery>()("classes/List", {
  args: { competitionId: Schema.String },
  success: trustedJson<Array<Class>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [ClassesTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapItemsEffect(() => api.client().GET("/classes", { params: { query: { competition_id: competitionId } } }));
    }),
  );
}

export class CreateClass extends Command.Service<CreateClass>()("classes/Create", {
  args: { competitionId: Schema.String, body: trustedJson<Omit<BodyOf<"classes.create">, "competition_id">>() },
  success: trustedJson<Class>(),
  error: ApiError,
  invalidates: () => [ClassesTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, body }) =>
        unwrapEffect(() => api.client().POST("/classes", { body: { competition_id: competitionId, ...body } }));
    }),
  );
}

export class UpdateClass extends Command.Service<UpdateClass>()("classes/Update", {
  args: { competitionId: Schema.String, id: Schema.String, body: trustedJson<BodyOf<"classes.update">>() },
  success: trustedJson<Class>(),
  error: ApiError,
  invalidates: () => [ClassesTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id, body }) =>
        unwrapEffect(() => api.client().PATCH("/classes/{id}", { params: { path: { id } }, body }));
    }),
  );
}

export class DeleteClass extends Command.Service<DeleteClass>()("classes/Delete", {
  args: { competitionId: Schema.String, id: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [ClassesTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().DELETE("/classes/{id}", { params: { path: { id } } })).pipe(Effect.asVoid);
    }),
  );
}

export const ClassesLayer = Layer.mergeAll(ClassesQuery.layer, CreateClass.layer, UpdateClass.layer, DeleteClass.layer);
