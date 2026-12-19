import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { ListResource, PageQuery, UUID } from "../kit/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  Result,
  Round,
  RoundBatchCreate,
  RoundBatchResult,
  RoundCreate,
  RoundEntriesInvalid,
  RoundHasNoEntries,
  RoundNotFound,
  RoundOpen,
  RoundStarted,
  RoundUpdate,
  RoundWindowInvalid,
  SourceRoundNotClosed,
} from "./schemas.ts";

export class RoundsApi extends HttpApiGroup.make("rounds")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { competition_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(Round, "RoundList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/", {
      payload: RoundCreate,
      success: HttpApiSchema.status(201)(Round),
      error: [
        CompetitionNotFound,
        PermissionDenied,
        TopicNotFound,
        ClassNotFound,
        DivisionNotFound,
        RoundNotFound,
        SourceRoundNotClosed,
        RoundEntriesInvalid,
        RoundHasNoEntries,
        RoundWindowInvalid,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.post("createBatch", "/batch", {
      payload: RoundBatchCreate,
      success: HttpApiSchema.status(201)(RoundBatchResult),
      error: [
        CompetitionNotFound,
        PermissionDenied,
        TopicNotFound,
        ClassNotFound,
        DivisionNotFound,
        RoundEntriesInvalid,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Round,
      error: [HttpApiError.BadRequestNoContent, RoundNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/:id", {
      params: { id: UUID },
      payload: RoundUpdate,
      success: Round,
      error: [
        HttpApiError.BadRequestNoContent,
        RoundNotFound,
        PermissionDenied,
        RoundStarted,
        RoundWindowInvalid,
        RoundEntriesInvalid,
        TopicNotFound,
        ClassNotFound,
        DivisionNotFound,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.post("open", "/:id/open", {
      params: { id: UUID },
      payload: RoundOpen,
      success: Round,
      error: [
        HttpApiError.BadRequestNoContent,
        RoundNotFound,
        PermissionDenied,
        RoundStarted,
        RoundHasNoEntries,
        RoundWindowInvalid,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, RoundNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.get("results", "/:id/results", {
      params: { id: UUID },
      query: {
        topic_id: Schema.optionalKey(UUID),
        class_id: Schema.optionalKey(UUID),
        division_id: Schema.optionalKey(UUID),
        ...PageQuery,
      },
      success: ListResource(Result, "ResultList"),
      error: [HttpApiError.BadRequestNoContent, RoundNotFound],
    }),
  )
  .prefix("/rounds")
  .middleware(Authenticated) {}
