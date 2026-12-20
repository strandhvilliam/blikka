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
  ParticipantNotRegistered,
  ParticipantSignedIn,
  ParticipantUpdate,
  ReferenceRequired,
  ReferenceTaken,
} from "./schemas.ts";

export class ParticipantsApi extends HttpApiGroup.make("participants")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: ParticipantListQuery,
      success: ParticipantList,
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Participant,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/", {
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
    HttpApiEndpoint.patch("update", "/:id", {
      params: { id: UUID },
      payload: ParticipantUpdate,
      success: Participant,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound, PermissionDenied, ReferenceTaken],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.post("resendGuestLink", "/:id/resend-link", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [
        HttpApiError.BadRequestNoContent,
        ParticipantNotFound,
        PermissionDenied,
        ParticipantSignedIn,
        ParticipantNotRegistered,
      ],
    }),
  )
  .prefix("/participants")
  .middleware(Authenticated) {}
