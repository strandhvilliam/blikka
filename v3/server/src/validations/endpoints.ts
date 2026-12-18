import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import { Authenticated } from "../auth/Authenticated.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { UUID } from "../kit/schemas.ts";
import { ParticipantNotFound } from "../participants/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import {
  OverruleValidationPayload,
  ParticipantValidation,
  PersistedValidationFinding,
  RevalidateCompetitionResponse,
  ValidationFindingNotFound,
} from "./schemas.ts";

export class ValidationsApi extends HttpApiGroup.make("validations")
  .add(
    HttpApiEndpoint.get("getParticipant", "/participants/:participant_id", {
      params: { participant_id: UUID },
      success: ParticipantValidation,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.patch("overruleFinding", "/findings/:id", {
      params: { id: UUID },
      payload: OverruleValidationPayload,
      success: PersistedValidationFinding,
      error: [HttpApiError.BadRequestNoContent, ValidationFindingNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.post("rerunCompetition", "/competitions/:competition_id/run", {
      params: { competition_id: UUID },
      success: RevalidateCompetitionResponse,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound, PermissionDenied],
    }),
  )
  .prefix("/validations")
  .middleware(Authenticated) {}
