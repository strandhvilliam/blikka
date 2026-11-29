import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { UUID } from "../kit/schemas.ts";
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
  CompetitionUpdate,
  CompetitionWindowInvalid,
  TimeLimitNeedsSequence,
} from "./schemas.ts";

export class CompetitionsApi extends HttpApiGroup.make("competitions")
  .add(
    HttpApiEndpoint.get("list", "/competitions", {
      query: { organization_id: Schema.optionalKey(UUID) },
      success: Schema.Array(Competition),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/competitions", {
      payload: CompetitionCreate,
      success: HttpApiSchema.status(201)(Competition),
      error: [OrganizationNotFound, PermissionDenied, CompetitionNameTaken],
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/competitions/:id", {
      params: { id: UUID },
      success: Competition,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/competitions/:id", {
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
        CompetitionHasNoTopics,
        CompetitionHasParticipants,
        CompetitionOpen,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/competitions/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound, PermissionDenied],
    }),
  )
  .middleware(Authenticated) {}
