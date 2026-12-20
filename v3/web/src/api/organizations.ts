import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { putPresignedFile } from "@/lib/uploadTransfer.ts";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect, unwrapItemsEffect } from "./client.ts";

export type Organization = ResponseOf<"organizations.get">;

export type OrganizationTerms = ResponseOf<"organizations.getTerms">;

export type OrganizationTermsVersion = OrganizationTerms["versions"][number];

export type OrganizationAvatarContentType = "image/png" | "image/webp" | "image/jpeg";

export type Permission = Organization["permissions"][number];

export const OrganizationsTag = Query.Tag("organizations");

export const OrganizationTermsTag = Query.Tag("organizations/terms");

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

export class UploadOrganizationAvatar extends Command.Service<UploadOrganizationAvatar>()(
  "organizations/UploadAvatar",
  {
    args: {
      organizationId: Schema.String,
      contentType: Schema.Literals(["image/png", "image/webp", "image/jpeg"]),
      file: Schema.instanceOf(File),
    },
    success: trustedJson<Organization>(),
    error: ApiError,
    invalidates: () => [OrganizationsTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return Effect.fn("organizations/UploadAvatar")(function* ({ organizationId, contentType, file }) {
        const prepared = yield* unwrapEffect(() =>
          api.client().POST("/organizations/{id}/avatar/prepare", {
            params: { path: { id: organizationId } },
            body: { content_type: contentType },
          }),
        );

        yield* putPresignedFile({
          url: prepared.upload_url,
          file,
          contentType: prepared.content_type,
          onProgress: () => undefined,
        }).pipe(
          Effect.tapError((error) => Effect.logError("organizations/UploadAvatar.putFailed", error)),
          Effect.mapError(
            () => new ApiError({ status: 0, tag: "OrganizationAvatarUploadFailed", detail: "Avatar upload failed" }),
          ),
        );

        return yield* unwrapEffect(() =>
          api.client().POST("/organizations/{id}/avatar/commit", {
            params: { path: { id: organizationId } },
            body: { asset_id: prepared.asset_id },
          }),
        );
      });
    }),
  );
}

export class DeleteOrganizationAvatar extends Command.Service<DeleteOrganizationAvatar>()(
  "organizations/DeleteAvatar",
  {
    args: { organizationId: Schema.String },
    success: trustedJson<Organization>(),
    error: ApiError,
    invalidates: () => [OrganizationsTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId }) =>
        unwrapEffect(() =>
          api.client().DELETE("/organizations/{id}/avatar", { params: { path: { id: organizationId } } }),
        );
    }),
  );
}

export class OrganizationTermsQuery extends Query.Service<OrganizationTermsQuery>()("organizations/GetTerms", {
  args: { organizationId: Schema.String },
  success: trustedJson<OrganizationTerms>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [OrganizationTermsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId }) =>
        unwrapEffect(() => api.client().GET("/organizations/{id}/terms", { params: { path: { id: organizationId } } }));
    }),
  );
}

export class SaveOrganizationTerms extends Command.Service<SaveOrganizationTerms>()("organizations/SaveTerms", {
  args: { organizationId: Schema.String, contentEn: Schema.String, contentSv: Schema.String },
  success: trustedJson<OrganizationTerms>(),
  error: ApiError,
  invalidates: () => [OrganizationTermsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId, contentEn, contentSv }) =>
        unwrapEffect(() =>
          api.client().PUT("/organizations/{id}/terms", {
            params: { path: { id: organizationId } },
            body: { content_en: contentEn, content_sv: contentSv },
          }),
        );
    }),
  );
}

export class ClearOrganizationTerms extends Command.Service<ClearOrganizationTerms>()("organizations/ClearTerms", {
  args: { organizationId: Schema.String },
  success: trustedJson<OrganizationTerms>(),
  error: ApiError,
  invalidates: () => [OrganizationTermsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId }) =>
        unwrapEffect(() =>
          api.client().DELETE("/organizations/{id}/terms", { params: { path: { id: organizationId } } }),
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
  UploadOrganizationAvatar.layer,
  DeleteOrganizationAvatar.layer,
  OrganizationTermsQuery.layer,
  SaveOrganizationTerms.layer,
  ClearOrganizationTerms.layer,
);
