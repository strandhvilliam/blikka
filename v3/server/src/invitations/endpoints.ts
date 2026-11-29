import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { ListResource, PageQuery, UUID } from "../kit/schemas.ts";
import { Member } from "../members/schemas.ts";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { AlreadyMember, Invitation, InvitationEmail, InvitationNotFound, ReceivedInvitation } from "./schemas.ts";

export class InvitationsApi extends HttpApiGroup.make("invitations")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { organization_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(Invitation, "InvitationList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/", {
      payload: Schema.Struct({ organization_id: UUID, email: InvitationEmail }),
      success: HttpApiSchema.status(201)(Invitation),
      error: [OrganizationNotFound, PermissionDenied, AlreadyMember],
    }),
  )
  .add(
    HttpApiEndpoint.get("received", "/received", {
      query: PageQuery,
      success: ListResource(ReceivedInvitation, "ReceivedInvitationList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Invitation,
      error: [HttpApiError.BadRequestNoContent, InvitationNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("accept", "/:id/accept", {
      params: { id: UUID },
      success: Member,
      error: [HttpApiError.BadRequestNoContent, InvitationNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.delete("revoke", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, InvitationNotFound, PermissionDenied],
    }),
  )
  .prefix("/invitations")
  .middleware(Authenticated) {}
