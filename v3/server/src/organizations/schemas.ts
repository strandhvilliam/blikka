import * as Schema from "effect/Schema";
import { ShortName, Timestamps } from "../kit/schemas.ts";
import { Permission, Role } from "../permissions/permissions.ts";

export const Organization = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  role: Role,
  permissions: Schema.Array(Permission),
  ...Timestamps,
}).annotate({ identifier: "Organization" });

export type Organization = typeof Organization.Type;

export const OrganizationName = ShortName;

export class OrganizationNotFound extends Schema.TaggedError<OrganizationNotFound>()(
  "OrganizationNotFound",
  {},
  { httpApiStatus: 404 },
) {}
