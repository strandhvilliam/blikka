import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect, unwrapItemsEffect } from "./client.ts";

export type Organization = ResponseOf<"organizations.get">;

export type Permission = Organization["permissions"][number];

export const OrganizationsTag = Query.Tag("organizations");

export class OrganizationsQuery extends Query.Service<OrganizationsQuery>()("organizations/List", {
  args: {},
  success: trustedJson<Array<ResponseOf<"organizations.list">["items"][number]>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [OrganizationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return () => unwrapItemsEffect(() => api.client().GET("/organizations"));
    }),
  );
}

export class OrganizationQuery extends Query.Service<OrganizationQuery>()("organizations/Get", {
  args: { id: Schema.String },
  success: trustedJson<Organization>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [OrganizationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) => unwrapEffect(() => api.client().GET("/organizations/{id}", { params: { path: { id } } }));
    }),
  );
}

export class OrganizationBySlugQuery extends Query.Service<OrganizationBySlugQuery>()("organizations/GetBySlug", {
  args: { slug: Schema.String },
  success: trustedJson<Organization>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [OrganizationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ slug }) =>
        unwrapEffect(() => api.client().GET("/organizations/by-slug/{slug}", { params: { path: { slug } } }));
    }),
  );
}

export class CreateOrganization extends Command.Service<CreateOrganization>()("organizations/Create", {
  args: { name: Schema.String },
  success: trustedJson<Organization>(),
  error: ApiError,
  invalidates: () => [OrganizationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ name }) => unwrapEffect(() => api.client().POST("/organizations", { body: { name } }));
    }),
  );
}

export class RenameOrganization extends Command.Service<RenameOrganization>()("organizations/Rename", {
  args: { id: Schema.String, name: Schema.String },
  success: trustedJson<Organization>(),
  error: ApiError,
  invalidates: () => [OrganizationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id, name }) =>
        unwrapEffect(() => api.client().PATCH("/organizations/{id}", { params: { path: { id } }, body: { name } }));
    }),
  );
}

export class DeleteOrganization extends Command.Service<DeleteOrganization>()("organizations/Delete", {
  args: { id: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [OrganizationsQuery.entry({})],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().DELETE("/organizations/{id}", { params: { path: { id } } })).pipe(
          Effect.asVoid,
        );
    }),
  );
}

export const OrganizationsLayer = Layer.mergeAll(
  OrganizationsQuery.layer,
  OrganizationQuery.layer,
  OrganizationBySlugQuery.layer,
  CreateOrganization.layer,
  RenameOrganization.layer,
  DeleteOrganization.layer,
);
