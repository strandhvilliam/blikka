import * as Schema from "effect/Schema";
import { ShortName, slugify, Timestamps } from "../kit/schemas.ts";
import { Permission, Role } from "../permissions/permissions.ts";

export const Organization = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
  role: Role,
  permissions: Schema.Array(Permission),
  ...Timestamps,
}).annotate({ identifier: "Organization" });

export type Organization = typeof Organization.Type;

export const OrganizationName = ShortName;

export const orgSlugOf = (name: string): string => slugify(name, "org");

export class OrganizationNotFound extends Schema.TaggedError<OrganizationNotFound>()(
  "OrganizationNotFound",
  {},
  { httpApiStatus: 404 },
) {}
