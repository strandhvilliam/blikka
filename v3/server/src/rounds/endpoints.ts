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
  RoundConfigInvalid,
  RoundCreate,
  RoundEntryNotFound,
  RoundHasNoEntries,
  RoundJurorsUpdate,
  RoundNotClosed,
  RoundNotFound,
  RoundNotOpenError,
  RoundOpen,
  RoundStarted,
  RoundUpdate,
  RoundVoter,
  RoundWindowInvalid,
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
        RoundConfigInvalid,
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
        RoundConfigInvalid,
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
        TopicNotFound,
        ClassNotFound,
        DivisionNotFound,
        RoundStarted,
        RoundConfigInvalid,
        RoundWindowInvalid,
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
    HttpApiEndpoint.post("close", "/:id/close", {
      params: { id: UUID },
      success: Round,
      error: [HttpApiError.BadRequestNoContent, RoundNotFound, PermissionDenied, RoundNotOpenError],
    }),
  )
  .add(
    HttpApiEndpoint.post("reopen", "/:id/reopen", {
      params: { id: UUID },
      payload: RoundOpen,
      success: Round,
      error: [HttpApiError.BadRequestNoContent, RoundNotFound, PermissionDenied, RoundNotClosed, RoundWindowInvalid],
    }),
  )
  .add(
    HttpApiEndpoint.put("setJurors", "/:id/jurors", {
      params: { id: UUID },
      payload: RoundJurorsUpdate,
      success: Round,
      error: [HttpApiError.BadRequestNoContent, RoundNotFound, PermissionDenied, RoundConfigInvalid],
    }),
  )
  .add(
    HttpApiEndpoint.post("unlockJurorBallot", "/:id/jurors/:juror_id/unlock", {
      params: { id: UUID, juror_id: UUID },
      success: Round,
      error: [HttpApiError.BadRequestNoContent, RoundNotFound, PermissionDenied, RoundNotOpenError],
    }),
  )
  .add(
    HttpApiEndpoint.post("syncEntries", "/:id/sync-entries", {
      params: { id: UUID },
      success: Round,
      error: [HttpApiError.BadRequestNoContent, RoundNotFound, PermissionDenied, RoundNotOpenError, RoundConfigInvalid],
    }),
  )
  .add(
    HttpApiEndpoint.delete("removeEntry", "/:id/entries/:entry_id", {
      params: { id: UUID, entry_id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, RoundNotFound, RoundEntryNotFound, PermissionDenied],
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
      query: { ...PageQuery },
      success: ListResource(Result, "ResultList"),
      error: [HttpApiError.BadRequestNoContent, RoundNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("voters", "/:id/voters", {
      params: { id: UUID },
      query: { ...PageQuery, query: Schema.optionalKey(Schema.String) },
      success: ListResource(RoundVoter, "RoundVoterList"),
      error: [HttpApiError.BadRequestNoContent, RoundNotFound],
    }),
  )
  .prefix("/rounds")
  .middleware(Authenticated) {}
