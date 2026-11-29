import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { CompetitionNotFound, CompetitionOpen } from "../competitions/schemas.ts";
import { UUID } from "../kit/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import {
  LastTopic,
  Topic,
  TopicHasSubmissions,
  TopicInClassRange,
  TopicName,
  TopicNotFound,
  TopicUpdate,
  TopicWindowInvalid,
} from "./schemas.ts";

export class TopicsApi extends HttpApiGroup.make("topics")
  .add(
    HttpApiEndpoint.get("list", "/topics", {
      query: { competition_id: Schema.optionalKey(UUID) },
      success: Schema.Array(Topic),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/topics/:id", {
      params: { id: UUID },
      success: Topic,
      error: [HttpApiError.BadRequestNoContent, TopicNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/topics", {
      payload: Schema.Struct({ competition_id: UUID, name: TopicName }),
      success: HttpApiSchema.status(201)(Topic),
      error: [CompetitionNotFound, PermissionDenied, CompetitionOpen],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/topics/:id", {
      params: { id: UUID },
      payload: TopicUpdate,
      success: Topic,
      error: [HttpApiError.BadRequestNoContent, TopicNotFound, PermissionDenied, CompetitionOpen, TopicWindowInvalid],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/topics/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [
        HttpApiError.BadRequestNoContent,
        TopicNotFound,
        PermissionDenied,
        CompetitionOpen,
        LastTopic,
        TopicHasSubmissions,
        TopicInClassRange,
      ],
    }),
  )
  .middleware(Authenticated) {}
