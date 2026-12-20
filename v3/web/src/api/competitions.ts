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

export type Competition = ResponseOf<"competitions.get">;

export type CompetitionOverview = ResponseOf<"competitions.overview">;

export type CompetitionUpdate = BodyOf<"competitions.update">;

export type CompetitionCreate = BodyOf<"competitions.create">;

export const CompetitionsTag = Query.Tag("competitions");

export const EventTag = Query.Tag("event");

export class CompetitionsQuery extends Query.Service<CompetitionsQuery>()("competitions/List", {
  args: { organizationId: Schema.String },
  success: trustedJson<Array<Competition>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [CompetitionsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId }) =>
        unwrapItemsEffect(() =>
          api.client().GET("/competitions", { params: { query: { organization_id: organizationId } } }),
        );
    }),
  );
}

export class CompetitionQuery extends Query.Service<CompetitionQuery>()("competitions/Get", {
  args: { id: Schema.String },
  success: trustedJson<Competition>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [CompetitionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) => unwrapEffect(() => api.client().GET("/competitions/{id}", { params: { path: { id } } }));
    }),
  );
}

export class CompetitionOverviewQuery extends Query.Service<CompetitionOverviewQuery>()("competitions/Overview", {
  args: { id: Schema.String },
  success: trustedJson<CompetitionOverview>(),
  error: ApiError,
  staleTime: "15 seconds",
  tags: [CompetitionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().GET("/competitions/{id}/overview", { params: { path: { id } } }));
    }),
  );
}

export class CompetitionBySlugQuery extends Query.Service<CompetitionBySlugQuery>()("competitions/GetBySlug", {
  args: { slug: Schema.String },
  success: trustedJson<Competition>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [CompetitionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ slug }) =>
        unwrapEffect(() => api.client().GET("/competitions/by-slug/{slug}", { params: { path: { slug } } }));
    }),
  );
}

export class CreateCompetition extends Command.Service<CreateCompetition>()("competitions/Create", {
  args: { organizationId: Schema.String, body: trustedJson<Omit<CompetitionCreate, "organization_id">>() },
  success: trustedJson<Competition>(),
  error: ApiError,
  invalidates: ({ organizationId }) => [CompetitionsQuery.entry({ organizationId })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId, body }) =>
        unwrapEffect(() => api.client().POST("/competitions", { body: { ...body, organization_id: organizationId } }));
    }),
  );
}

export class UpdateCompetition extends Command.Service<UpdateCompetition>()("competitions/Update", {
  args: { id: Schema.String, body: trustedJson<CompetitionUpdate>() },
  success: trustedJson<Competition>(),
  error: ApiError,
  invalidates: () => [CompetitionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id, body }) =>
        unwrapEffect(() => api.client().PATCH("/competitions/{id}", { params: { path: { id } }, body }));
    }),
  );
}

export class PublishCompetition extends Command.Service<PublishCompetition>()("competitions/Publish", {
  args: { id: Schema.String },
  success: trustedJson<Competition>(),
  error: ApiError,
  invalidates: () => [CompetitionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().POST("/competitions/{id}/publish", { params: { path: { id } } }));
    }),
  );
}

export class UnpublishCompetition extends Command.Service<UnpublishCompetition>()("competitions/Unpublish", {
  args: { id: Schema.String },
  success: trustedJson<Competition>(),
  error: ApiError,
  invalidates: () => [CompetitionsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().POST("/competitions/{id}/unpublish", { params: { path: { id } } }));
    }),
  );
}

export class DeleteCompetition extends Command.Service<DeleteCompetition>()("competitions/Delete", {
  args: { id: Schema.String, organizationId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: ({ organizationId }) => [CompetitionsQuery.entry({ organizationId })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().DELETE("/competitions/{id}", { params: { path: { id } } })).pipe(Effect.asVoid);
    }),
  );
}

export const CompetitionsLayer = Layer.mergeAll(
  CompetitionsQuery.layer,
  CompetitionQuery.layer,
  CompetitionOverviewQuery.layer,
  CompetitionBySlugQuery.layer,
  CreateCompetition.layer,
  UpdateCompetition.layer,
  PublishCompetition.layer,
  UnpublishCompetition.layer,
  DeleteCompetition.layer,
);
