import * as Schema from "effect/Schema";

export const Topic = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  position: Schema.Int,
  opens_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  submissions: Schema.Int,
});

export type Topic = typeof Topic.Type;

export const TopicName = Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(100));

export const TopicUpdate = Schema.Struct({
  name: Schema.optionalKey(TopicName),
  position: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
  opens_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
  closes_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
});

export type TopicUpdate = typeof TopicUpdate.Type;

export class TopicWindowInvalid extends Schema.TaggedError<TopicWindowInvalid>()(
  "TopicWindowInvalid",
  {},
  { httpApiStatus: 400 },
) {}

export class TopicNotFound extends Schema.TaggedError<TopicNotFound>()("TopicNotFound", {}, { httpApiStatus: 404 }) {}

export class LastTopic extends Schema.TaggedError<LastTopic>()("LastTopic", {}, { httpApiStatus: 409 }) {}

export class TopicHasSubmissions extends Schema.TaggedError<TopicHasSubmissions>()(
  "TopicHasSubmissions",
  {},
  { httpApiStatus: 409 },
) {}

export class TopicInClassRange extends Schema.TaggedError<TopicInClassRange>()(
  "TopicInClassRange",
  {},
  { httpApiStatus: 409 },
) {}
