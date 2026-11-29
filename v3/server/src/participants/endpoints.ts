import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { UUID } from "../kit/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import {
  AlreadyRegistered,
  Participant,
  ParticipantCreate,
  ParticipantList,
  ParticipantListQuery,
  ParticipantNotFound,
  ParticipantUpdate,
  ReferenceRequired,
  ReferenceTaken,
} from "./schemas.ts";

export class ParticipantsApi extends HttpApiGroup.make("participants")
  .add(
    HttpApiEndpoint.get("list", "/participants", {
      query: ParticipantListQuery,
      success: ParticipantList,
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/participants/:id", {
      params: { id: UUID },
      success: Participant,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/participants", {
      payload: ParticipantCreate,
      success: HttpApiSchema.status(201)(Participant),
      error: [
        CompetitionNotFound,
        PermissionDenied,
        ReferenceRequired,
        ReferenceTaken,
        AlreadyRegistered,
        ClassNotFound,
        DivisionNotFound,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/participants/:id", {
      params: { id: UUID },
      payload: ParticipantUpdate,
      success: Participant,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound, PermissionDenied, ReferenceTaken],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/participants/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound, PermissionDenied],
    }),
  )
  .middleware(Authenticated) {}
