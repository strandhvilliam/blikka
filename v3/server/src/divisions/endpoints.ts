import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { CompetitionNotFound, CompetitionOpen } from "../competitions/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { Division, DivisionCreate, DivisionHasParticipants, DivisionNotFound, DivisionUpdate } from "./schemas.ts";

const Id = Schema.String.check(Schema.isUUID());

export class DivisionsApi extends HttpApiGroup.make("divisions")
  .add(
    HttpApiEndpoint.get("list", "/divisions", {
      query: { competition_id: Schema.optionalKey(Id) },
      success: Schema.Array(Division),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/divisions", {
      payload: DivisionCreate,
      success: HttpApiSchema.status(201)(Division),
      error: [CompetitionNotFound, PermissionDenied, CompetitionOpen],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/divisions/:id", {
      params: { id: Id },
      payload: DivisionUpdate,
      success: Division,
      error: [HttpApiError.BadRequestNoContent, DivisionNotFound, PermissionDenied, CompetitionOpen],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/divisions/:id", {
      params: { id: Id },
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
  .middleware(Authenticated) {}
