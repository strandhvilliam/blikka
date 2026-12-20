import * as Schema from "effect/Schema";
import { Email } from "../kit/schemas.ts";

export const Invitation = Schema.Struct({
  id: Schema.String,
  organization_id: Schema.String,
  email: Schema.String,
  expires_at: Schema.Date,
  created_at: Schema.Date,
}).annotate({ identifier: "Invitation" });

export type Invitation = typeof Invitation.Type;

export const ReceivedInvitation = Schema.Struct({
  id: Schema.String,
  organization: Schema.Struct({
    id: Schema.String,
    slug: Schema.String,
    name: Schema.String,
    avatar_url: Schema.NullOr(Schema.String),
  }),
  invited_by: Schema.Struct({ name: Schema.String, email: Schema.String }),
  expires_at: Schema.Date,
  created_at: Schema.Date,
}).annotate({ identifier: "ReceivedInvitation" });

export type ReceivedInvitation = typeof ReceivedInvitation.Type;

export const InvitationEmail = Email;

export class AlreadyMember extends Schema.TaggedError<AlreadyMember>()("AlreadyMember", {}, { httpApiStatus: 409 }) {}

export class InvitationNotFound extends Schema.TaggedError<InvitationNotFound>()(
  "InvitationNotFound",
  {},
  { httpApiStatus: 404 },
) {}
