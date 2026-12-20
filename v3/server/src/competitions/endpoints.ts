import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { ListResource, PageQuery, UUID } from "../kit/schemas.ts";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import {
  Competition,
  CompetitionCreate,
  CompetitionHasNoTopics,
  CompetitionHasParticipants,
  CompetitionNameTaken,
  CompetitionNotFound,
  CompetitionOpen,
  CompetitionOverview,
  CompetitionUpdate,
  CompetitionWindowInvalid,
  TimeLimitNeedsSequence,
} from "./schemas.ts";

export class CompetitionsApi extends HttpApiGroup.make("competitions")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { organization_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(Competition, "CompetitionList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/", {
      payload: CompetitionCreate,
      success: HttpApiSchema.status(201)(Competition),
      error: [OrganizationNotFound, PermissionDenied, CompetitionNameTaken],
    }),
  )
  .add(
    HttpApiEndpoint.get("getBySlug", "/by-slug/:slug", {
      params: { slug: Schema.String },
      success: Competition,
      error: [CompetitionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Competition,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("overview", "/:id/overview", {
      params: { id: UUID },
      success: CompetitionOverview,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/:id", {
      params: { id: UUID },
      payload: CompetitionUpdate,
      success: Competition,
      error: [
        HttpApiError.BadRequestNoContent,
        CompetitionNotFound,
        PermissionDenied,
        CompetitionWindowInvalid,
        TimeLimitNeedsSequence,
        CompetitionNameTaken,
        CompetitionOpen,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.post("publish", "/:id/publish", {
      params: { id: UUID },
      success: Competition,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound, PermissionDenied, CompetitionHasNoTopics],
    }),
  )
  .add(
    HttpApiEndpoint.post("unpublish", "/:id/unpublish", {
      params: { id: UUID },
      success: Competition,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound, PermissionDenied, CompetitionHasParticipants],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound, PermissionDenied],
    }),
  )
  .prefix("/competitions")
  .middleware(Authenticated) {}
