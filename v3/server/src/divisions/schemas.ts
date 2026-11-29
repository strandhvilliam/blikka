import * as Schema from "effect/Schema";
import { ShortName, Timestamps, UUID } from "../kit/schemas.ts";

export const Division = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  participants: Schema.Int,
  ...Timestamps,
}).annotate({ identifier: "Division" });

export type Division = typeof Division.Type;

export const DivisionName = ShortName;

export const DivisionCreate = Schema.Struct({
  competition_id: UUID,
  name: DivisionName,
}).annotate({ identifier: "DivisionCreate" });

export type DivisionCreate = typeof DivisionCreate.Type;

export const DivisionUpdate = Schema.Struct({
  name: Schema.optionalKey(DivisionName),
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
