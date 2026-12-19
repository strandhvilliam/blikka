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
import { RoundNotFound } from "../rounds/schemas.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  InvalidJurorAssignment,
  Juror,
  JurorAlreadyInvited,
  JurorCreate,
  JurorNotFound,
  JurorUpdate,
  JurorVoteList,
  JurorWithToken,
  NotJuryRound,
} from "./schemas.ts";

export class JurorsApi extends HttpApiGroup.make("jurors")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { competition_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(Juror, "JurorList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Juror,
      error: [HttpApiError.BadRequestNoContent, JurorNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("votes", "/:id/votes", {
      params: { id: UUID },
      success: JurorVoteList,
      error: [HttpApiError.BadRequestNoContent, JurorNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("invite", "/", {
      payload: JurorCreate,
      success: HttpApiSchema.status(201)(JurorWithToken),
      error: [
        CompetitionNotFound,
        PermissionDenied,
        RoundNotFound,
        NotJuryRound,
        InvalidJurorAssignment,
        TopicNotFound,
        ClassNotFound,
        DivisionNotFound,
        JurorAlreadyInvited,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/:id", {
      params: { id: UUID },
      payload: JurorUpdate,
      success: Juror,
      error: [
        HttpApiError.BadRequestNoContent,
        JurorNotFound,
        PermissionDenied,
        RoundNotFound,
        NotJuryRound,
        InvalidJurorAssignment,
        TopicNotFound,
        ClassNotFound,
        DivisionNotFound,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.post("renewToken", "/:id/token", {
      params: { id: UUID },
      success: JurorWithToken,
      error: [HttpApiError.BadRequestNoContent, JurorNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.delete("revoke", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, JurorNotFound, PermissionDenied],
    }),
  )
  .prefix("/jurors")
  .middleware(Authenticated) {}
