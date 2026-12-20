import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { LiveSession } from "../auth/LiveSession.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { UUID } from "../kit/schemas.ts";
import { ParticipantNotFound } from "../participants/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import {
  CompetitionContactSheetsSummary,
  ContactSheet,
  ContactSheetDownload,
  ContactSheetList,
  ContactSheetNotFound,
  ContactSheetNotReady,
  GenerateCompetitionContactSheetsPayload,
  GenerateCompetitionContactSheetsResponse,
  ParticipantContactSheetPreview,
  ParticipantHasNoPhotos,
} from "./schemas.ts";

export class ContactSheetsApi extends HttpApiGroup.make("contactSheets")
  .add(
    HttpApiEndpoint.get("competitionSummary", "/competitions/:competition_id", {
      params: { competition_id: UUID },
      success: CompetitionContactSheetsSummary,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("generateCompetition", "/competitions/:competition_id/generate", {
      params: { competition_id: UUID },
      payload: GenerateCompetitionContactSheetsPayload,
      success: HttpApiSchema.status(202)(GenerateCompetitionContactSheetsResponse),
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.get("listParticipant", "/participants/:participant_id", {
      params: { participant_id: UUID },
      success: ContactSheetList,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("participantPreview", "/participants/:participant_id/preview", {
      params: { participant_id: UUID },
      success: ParticipantContactSheetPreview,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("generateParticipant", "/participants/:participant_id/generate", {
      params: { participant_id: UUID },
      success: HttpApiSchema.status(202)(ContactSheet),
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound, PermissionDenied, ParticipantHasNoPhotos],
    }),
  )
  .add(
    HttpApiEndpoint.get("download", "/:id/download", {
      params: { id: UUID },
      success: ContactSheetDownload,
      error: [HttpApiError.BadRequestNoContent, ContactSheetNotFound, ContactSheetNotReady],
    }),
  )
  .prefix("/contact-sheets")
  .middleware(Authenticated) {}

export class LiveContactSheetsApi extends HttpApiGroup.make("liveContactSheets")
  .add(
    HttpApiEndpoint.get("listParticipant", "/participants/:participant_id", {
      params: { participant_id: UUID },
      success: ContactSheetList,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("download", "/:id/download", {
      params: { id: UUID },
      success: ContactSheetDownload,
      error: [HttpApiError.BadRequestNoContent, ContactSheetNotFound, ContactSheetNotReady],
    }),
  )
  .prefix("/live/contact-sheets")
  .middleware(LiveSession) {}
