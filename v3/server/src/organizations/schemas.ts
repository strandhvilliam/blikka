import * as Schema from "effect/Schema";
import { ShortName } from "../kit/schemas.ts";

export const Organization = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});

export type Organization = typeof Organization.Type;

export const OrganizationName = ShortName;

export class OrganizationNotFound extends Schema.TaggedError<OrganizationNotFound>()(
  "OrganizationNotFound",
  {},
  { httpApiStatus: 404 },
) {}
