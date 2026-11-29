import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { CompetitionNotFound, CompetitionOpen } from "../competitions/schemas.ts";
import { ListResource, PageQuery, UUID } from "../kit/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { Division, DivisionCreate, DivisionHasParticipants, DivisionNotFound, DivisionUpdate } from "./schemas.ts";

export class DivisionsApi extends HttpApiGroup.make("divisions")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { competition_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(Division, "DivisionList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Division,
      error: [HttpApiError.BadRequestNoContent, DivisionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/", {
      payload: DivisionCreate,
      success: HttpApiSchema.status(201)(Division),
      error: [CompetitionNotFound, PermissionDenied, CompetitionOpen],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/:id", {
      params: { id: UUID },
      payload: DivisionUpdate,
      success: Division,
      error: [HttpApiError.BadRequestNoContent, DivisionNotFound, PermissionDenied, CompetitionOpen],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [
        HttpApiError.BadRequestNoContent,
        DivisionNotFound,
        PermissionDenied,
        CompetitionOpen,
        DivisionHasParticipants,
      ],
    }),
  )
  .prefix("/divisions")
  .middleware(Authenticated) {}
