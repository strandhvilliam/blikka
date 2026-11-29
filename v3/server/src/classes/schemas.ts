import * as Schema from "effect/Schema";
import { LongText, ShortName, Timestamps, UUID } from "../kit/schemas.ts";

export const Class = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  description: Schema.String,
  first_position: Schema.Int,
  topic_count: Schema.Int,
  participants: Schema.Int,
  ...Timestamps,
}).annotate({ identifier: "Class" });

export type Class = typeof Class.Type;

export const ClassName = ShortName;

export const ClassDescription = LongText;

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

export const ClassCreate = Schema.Struct({
  competition_id: UUID,
  name: ClassName,
  description: Schema.optionalKey(ClassDescription),
  first_position: Count,
  topic_count: Count,
}).annotate({ identifier: "ClassCreate" });

export type ClassCreate = typeof ClassCreate.Type;

export const ClassUpdate = Schema.Struct({
  name: Schema.optionalKey(ClassName),
  description: Schema.optionalKey(ClassDescription),
  first_position: Schema.optionalKey(Count),
  topic_count: Schema.optionalKey(Count),
}).annotate({ identifier: "ClassUpdate" });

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
