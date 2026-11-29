import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { UUID } from "../kit/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { Organization, OrganizationName, OrganizationNotFound } from "./schemas.ts";

const params = { id: UUID };

export class OrganizationsApi extends HttpApiGroup.make("organizations")
  .add(
    HttpApiEndpoint.get("list", "/organizations", {
      success: Schema.Array(Organization),
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/organizations", {
      payload: Schema.Struct({ name: OrganizationName }),
      success: HttpApiSchema.status(201)(Organization),
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/organizations/:id", {
      params,
      success: Organization,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/organizations/:id", {
      params,
      payload: Schema.Struct({ name: OrganizationName }),
      success: Organization,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/organizations/:id", {
      params,
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .middleware(Authenticated) {}
