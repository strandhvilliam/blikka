import * as Schema from "effect/Schema";

export const Class = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  description: Schema.String,
  first_position: Schema.Int,
  topic_count: Schema.Int,
  participants: Schema.Int,
});

export type Class = typeof Class.Type;

export const ClassName = Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(100));

export const ClassDescription = Schema.Trim.check(Schema.isMaxLength(2000));

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

export const ClassCreate = Schema.Struct({
  competition_id: Schema.String.check(Schema.isUUID()),
  name: ClassName,
  description: Schema.optionalKey(ClassDescription),
  first_position: Count,
  topic_count: Count,
});

export type ClassCreate = typeof ClassCreate.Type;

export const ClassUpdate = Schema.Struct({
  name: Schema.optionalKey(ClassName),
  description: Schema.optionalKey(ClassDescription),
  first_position: Schema.optionalKey(Count),
  topic_count: Schema.optionalKey(Count),
});

export type ClassUpdate = typeof ClassUpdate.Type;

export class ClassNotFound extends Schema.TaggedError<ClassNotFound>()("ClassNotFound", {}, { httpApiStatus: 404 }) {}

export class ClassRangeInvalid extends Schema.TaggedError<ClassRangeInvalid>()(
  "ClassRangeInvalid",
  {},
  { httpApiStatus: 400 },
) {}

export class ClassHasParticipants extends Schema.TaggedError<ClassHasParticipants>()(
  "ClassHasParticipants",
  {},
  { httpApiStatus: 409 },
) {}
