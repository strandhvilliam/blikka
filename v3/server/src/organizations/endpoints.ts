import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { ListResource, PageQuery, UUID } from "../kit/schemas.ts";
import { Member, MemberNotFound } from "../members/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import {
  CommitOrganizationAvatarPayload,
  Organization,
  OrganizationAvatarMissing,
  OrganizationAvatarTooLarge,
  OrganizationAvatarUnsupported,
  OrganizationName,
  OrganizationNotFound,
  OrganizationTerms,
  OrganizationTermsEmpty,
  PrepareOrganizationAvatarPayload,
  PrepareOrganizationAvatarResponse,
  SaveOrganizationTermsPayload,
} from "./schemas.ts";

const params = { id: UUID };

export class OrganizationsApi extends HttpApiGroup.make("organizations")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: PageQuery,
      success: ListResource(Organization, "OrganizationList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/", {
      payload: Schema.Struct({ name: OrganizationName }),
      success: HttpApiSchema.status(201)(Organization),
    }),
  )
  .add(
    HttpApiEndpoint.get("getBySlug", "/by-slug/:slug", {
      params: { slug: Schema.String },
      success: Organization,
      error: [OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params,
      success: Organization,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/:id", {
      params,
      payload: Schema.Struct({ name: OrganizationName }),
      success: Organization,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/:id", {
      params,
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.post("transferOwnership", "/:id/transfer-ownership", {
      params,
      payload: Schema.Struct({ member_id: UUID }),
      success: Member,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, MemberNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.post("prepareAvatar", "/:id/avatar/prepare", {
      params,
      payload: PrepareOrganizationAvatarPayload,
      success: PrepareOrganizationAvatarResponse,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.post("commitAvatar", "/:id/avatar/commit", {
      params,
      payload: CommitOrganizationAvatarPayload,
      success: Organization,
      error: [
        HttpApiError.BadRequestNoContent,
        OrganizationNotFound,
        PermissionDenied,
        OrganizationAvatarMissing,
        OrganizationAvatarTooLarge,
        OrganizationAvatarUnsupported,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.delete("removeAvatar", "/:id/avatar", {
      params,
      success: Organization,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.get("getTerms", "/:id/terms", {
      params,
      success: OrganizationTerms,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.put("saveTerms", "/:id/terms", {
      params,
      payload: SaveOrganizationTermsPayload,
      success: OrganizationTerms,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied, OrganizationTermsEmpty],
    }),
  )
  .add(
    HttpApiEndpoint.delete("clearTerms", "/:id/terms", {
      params,
      success: OrganizationTerms,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .prefix("/organizations")
  .middleware(Authenticated) {}
