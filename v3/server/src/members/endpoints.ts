import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { ListResource, PageQuery, UUID } from "../kit/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { Member, MemberNotFound, OwnerCannotBeRemoved } from "./schemas.ts";

export class MembersApi extends HttpApiGroup.make("members")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { organization_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(Member, "MemberList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Member,
      error: [HttpApiError.BadRequestNoContent, MemberNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, MemberNotFound, PermissionDenied, OwnerCannotBeRemoved],
    }),
  )
  .prefix("/members")
  .middleware(Authenticated) {}
