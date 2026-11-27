import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { ParticipantNotFound } from "../live/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { AlreadyRegistered, ReferenceRequired } from "../live/schemas.ts";
import {
  Participant,
  ParticipantCreate,
  ParticipantList,
  ParticipantListQuery,
  ParticipantUpdate,
  ReferenceTaken,
} from "./schemas.ts";

const Id = Schema.String.check(Schema.isUUID());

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
      params: { id: Id },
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
      params: { id: Id },
      payload: ParticipantUpdate,
      success: Participant,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound, PermissionDenied, ReferenceTaken],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/participants/:id", {
      params: { id: Id },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound, PermissionDenied],
    }),
  )
  .middleware(Authenticated) {}
