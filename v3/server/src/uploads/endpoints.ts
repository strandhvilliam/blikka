import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import { LiveSession } from "../auth/LiveSession.ts";
import { ParticipantNotFound, TopicNotOpen } from "../live/schemas.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  CommitUploadsPayload,
  CommitUploadsResponse,
  DuplicateTopics,
  PrepareUploadsPayload,
  PrepareUploadsResponse,
} from "./schemas.ts";

export class UploadsApi extends HttpApiGroup.make("uploads")
  .add(
    HttpApiEndpoint.post("prepare", "/prepare", {
      payload: PrepareUploadsPayload,
      success: PrepareUploadsResponse,
      error: [HttpApiError.BadRequestNoContent, DuplicateTopics, ParticipantNotFound, TopicNotFound, TopicNotOpen],
    }),
  )
  .add(
    HttpApiEndpoint.post("commit", "/commit", {
      payload: CommitUploadsPayload,
      success: CommitUploadsResponse,
      error: [HttpApiError.BadRequestNoContent, DuplicateTopics, ParticipantNotFound],
    }),
  )
  .prefix("/portal/uploads")
  .middleware(LiveSession) {}
