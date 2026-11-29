import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { UUID } from "../kit/schemas.ts";
import { Member } from "../members/schemas.ts";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { AlreadyMember, Invitation, InvitationEmail, InvitationNotFound, ReceivedInvitation } from "./schemas.ts";

export class InvitationsApi extends HttpApiGroup.make("invitations")
  .add(
    HttpApiEndpoint.get("list", "/invitations", {
      query: { organization_id: Schema.optionalKey(UUID) },
      success: Schema.Array(Invitation),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/invitations", {
      payload: Schema.Struct({ organization_id: UUID, email: InvitationEmail }),
      success: HttpApiSchema.status(201)(Invitation),
      error: [OrganizationNotFound, PermissionDenied, AlreadyMember],
    }),
  )
  .add(
    HttpApiEndpoint.get("received", "/invitations/received", {
      success: Schema.Array(ReceivedInvitation),
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/invitations/:id", {
      params: { id: UUID },
      success: Invitation,
      error: [HttpApiError.BadRequestNoContent, InvitationNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("accept", "/invitations/:id/accept", {
      params: { id: UUID },
      success: Member,
      error: [HttpApiError.BadRequestNoContent, InvitationNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.delete("revoke", "/invitations/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, InvitationNotFound, PermissionDenied],
    }),
  )
  .middleware(Authenticated) {}
