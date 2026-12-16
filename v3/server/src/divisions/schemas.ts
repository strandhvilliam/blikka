import * as Schema from "effect/Schema";
import { ShortName, Timestamps, UUID } from "../kit/schemas.ts";

export const DIVISION_ICONS = [
  "camera",
  "smartphone",
  "film",
  "bolt",
  "aperture",
  "photo",
  "users",
  "user",
  "school",
  "award",
  "sparkles",
  "trophy",
  "star",
  "compass",
  "sun",
  "palette",
] as const;

export const DivisionIcon = Schema.Literals(DIVISION_ICONS).annotate({ identifier: "DivisionIcon" });

export type DivisionIcon = typeof DivisionIcon.Type;

export const Division = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  icon: DivisionIcon,
  participants: Schema.Int,
  ...Timestamps,
}).annotate({ identifier: "Division" });

export type Division = typeof Division.Type;

export const DivisionName = ShortName;

export const DivisionCreate = Schema.Struct({
  competition_id: UUID,
  name: DivisionName,
  icon: DivisionIcon,
}).annotate({ identifier: "DivisionCreate" });

export type DivisionCreate = typeof DivisionCreate.Type;

export const DivisionUpdate = Schema.Struct({
  name: Schema.optionalKey(DivisionName),
  icon: Schema.optionalKey(DivisionIcon),
}).annotate({ identifier: "DivisionUpdate" });

export type DivisionUpdate = typeof DivisionUpdate.Type;

export class DivisionNotFound extends Schema.TaggedError<DivisionNotFound>()(
  "DivisionNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export class DivisionHasParticipants extends Schema.TaggedError<DivisionHasParticipants>()(
  "DivisionHasParticipants",
  {},
  { httpApiStatus: 409 },
) {}
