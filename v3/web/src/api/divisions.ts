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

export type Division = ResponseOf<"divisions.list">["items"][number];

export const DivisionsTag = Query.Tag("divisions");

export class DivisionsQuery extends Query.Service<DivisionsQuery>()("divisions/List", {
  args: { competitionId: Schema.String },
  success: trustedJson<Array<Division>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [DivisionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapItemsEffect(() =>
          api.client().GET("/divisions", { params: { query: { competition_id: competitionId } } }),
        );
    }),
  );
}

export class CreateDivision extends Command.Service<CreateDivision>()("divisions/Create", {
  args: { competitionId: Schema.String, body: trustedJson<Omit<BodyOf<"divisions.create">, "competition_id">>() },
  success: trustedJson<Division>(),
  error: ApiError,
  invalidates: () => [DivisionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, body }) =>
        unwrapEffect(() => api.client().POST("/divisions", { body: { competition_id: competitionId, ...body } }));
    }),
  );
}

export class UpdateDivision extends Command.Service<UpdateDivision>()("divisions/Update", {
  args: { competitionId: Schema.String, id: Schema.String, body: trustedJson<BodyOf<"divisions.update">>() },
  success: trustedJson<Division>(),
  error: ApiError,
  invalidates: () => [DivisionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id, body }) =>
        unwrapEffect(() => api.client().PATCH("/divisions/{id}", { params: { path: { id } }, body }));
    }),
  );
}

export class DeleteDivision extends Command.Service<DeleteDivision>()("divisions/Delete", {
  args: { competitionId: Schema.String, id: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [DivisionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().DELETE("/divisions/{id}", { params: { path: { id } } })).pipe(Effect.asVoid);
    }),
  );
}

export const DivisionsLayer = Layer.mergeAll(
  DivisionsQuery.layer,
  CreateDivision.layer,
  UpdateDivision.layer,
  DeleteDivision.layer,
);
