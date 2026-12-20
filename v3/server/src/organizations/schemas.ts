import * as Schema from "effect/Schema";
import { ShortName, slugify, Timestamps, UUID } from "../kit/schemas.ts";
import { Permission, Role } from "../permissions/permissions.ts";

export const MAX_ORGANIZATION_AVATAR_BYTES = 5 * 1024 * 1024;
export const ORGANIZATION_AVATAR_UPLOAD_TTL_SECONDS = 900;

export const OrganizationAvatarContentType = Schema.Literals(["image/png", "image/webp", "image/jpeg"]);

export type OrganizationAvatarContentType = typeof OrganizationAvatarContentType.Type;

export const Organization = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
  avatar_url: Schema.NullOr(Schema.String),
  role: Role,
  permissions: Schema.Array(Permission),
  ...Timestamps,
}).annotate({ identifier: "Organization" });

export type Organization = typeof Organization.Type;

export const OrganizationName = ShortName;

export const orgSlugOf = (name: string): string => slugify(name, "org");

export const PrepareOrganizationAvatarPayload = Schema.Struct({
  content_type: OrganizationAvatarContentType,
}).annotate({ identifier: "PrepareOrganizationAvatarPayload" });

export type PrepareOrganizationAvatarPayload = typeof PrepareOrganizationAvatarPayload.Type;

export const PrepareOrganizationAvatarResponse = Schema.Struct({
  asset_id: Schema.String,
  upload_url: Schema.String,
  content_type: OrganizationAvatarContentType,
  expires_in: Schema.Int,
}).annotate({ identifier: "PrepareOrganizationAvatarResponse" });

export type PrepareOrganizationAvatarResponse = typeof PrepareOrganizationAvatarResponse.Type;

export const CommitOrganizationAvatarPayload = Schema.Struct({
  asset_id: UUID,
}).annotate({ identifier: "CommitOrganizationAvatarPayload" });

export type CommitOrganizationAvatarPayload = typeof CommitOrganizationAvatarPayload.Type;

export class OrganizationNotFound extends Schema.TaggedError<OrganizationNotFound>()(
  "OrganizationNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export class OrganizationAvatarMissing extends Schema.TaggedError<OrganizationAvatarMissing>()(
  "OrganizationAvatarMissing",
  {},
  { httpApiStatus: 400 },
) {}

export class OrganizationAvatarTooLarge extends Schema.TaggedError<OrganizationAvatarTooLarge>()(
  "OrganizationAvatarTooLarge",
  {},
  { httpApiStatus: 413 },
) {}

export class OrganizationAvatarUnsupported extends Schema.TaggedError<OrganizationAvatarUnsupported>()(
  "OrganizationAvatarUnsupported",
  {},
  { httpApiStatus: 400 },
) {}
