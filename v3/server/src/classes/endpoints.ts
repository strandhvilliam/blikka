import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { CompetitionNotFound, CompetitionOpen } from "../competitions/schemas.ts";
import { ListResource, PageQuery, UUID } from "../kit/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { Class, ClassCreate, ClassHasParticipants, ClassNotFound, ClassRangeInvalid, ClassUpdate } from "./schemas.ts";

export class ClassesApi extends HttpApiGroup.make("classes")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { competition_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(Class, "ClassList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Class,
      error: [HttpApiError.BadRequestNoContent, ClassNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/", {
      payload: ClassCreate,
      success: HttpApiSchema.status(201)(Class),
      error: [CompetitionNotFound, PermissionDenied, CompetitionOpen, ClassRangeInvalid],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/:id", {
      params: { id: UUID },
      payload: ClassUpdate,
      success: Class,
      error: [HttpApiError.BadRequestNoContent, ClassNotFound, PermissionDenied, CompetitionOpen, ClassRangeInvalid],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, ClassNotFound, PermissionDenied, CompetitionOpen, ClassHasParticipants],
    }),
  )
  .prefix("/classes")
  .middleware(Authenticated) {}
