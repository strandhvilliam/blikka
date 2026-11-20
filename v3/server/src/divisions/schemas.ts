import * as Schema from "effect/Schema";

export const Division = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  participants: Schema.Int,
});

export type Division = typeof Division.Type;

export const DivisionName = Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(100));

export const DivisionCreate = Schema.Struct({
  competition_id: Schema.String.check(Schema.isUUID()),
  name: DivisionName,
});

export type DivisionCreate = typeof DivisionCreate.Type;

export const DivisionUpdate = Schema.Struct({
  name: Schema.optionalKey(DivisionName),
});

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
