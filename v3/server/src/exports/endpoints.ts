import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { ExportSession } from "../auth/ExportSession.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { UUID } from "../kit/schemas.ts";
import { ParticipantNotFound } from "../participants/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { RoundNotFound } from "../rounds/schemas.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  ExportCorrupted,
  ExportCreatePayload,
  ExportEmpty,
  ExportExpired,
  ExportInvalidScope,
  ExportList,
  ExportManifestInfo,
  ExportManifestPage,
  ExportNotFound,
  ExportPageNotFound,
  ExportPageParam,
  ExportTokenInvalid,
  ExportWithToken,
} from "./schemas.ts";

export class ExportsApi extends HttpApiGroup.make("exports")
  .add(
    HttpApiEndpoint.get("list", "/competitions/:competition_id", {
      params: { competition_id: UUID },
      success: ExportList,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/competitions/:competition_id", {
      params: { competition_id: UUID },
      payload: ExportCreatePayload,
      success: HttpApiSchema.status(201)(ExportWithToken),
      error: [
        HttpApiError.BadRequestNoContent,
        CompetitionNotFound,
        PermissionDenied,
        ExportInvalidScope,
        ExportEmpty,
        ClassNotFound,
        TopicNotFound,
        RoundNotFound,
        ParticipantNotFound,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.delete("revoke", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, ExportNotFound, PermissionDenied],
    }),
  )
  .prefix("/exports")
  .middleware(Authenticated) {}

export class ExportPullApi extends HttpApiGroup.make("exportPull")
  .add(
    HttpApiEndpoint.get("current", "/", {
      success: ExportManifestInfo,
      error: [ExportTokenInvalid, ExportExpired],
    }),
  )
  .add(
    HttpApiEndpoint.get("page", "/pages/:page", {
      params: { page: ExportPageParam },
      success: ExportManifestPage,
      error: [HttpApiError.BadRequestNoContent, ExportTokenInvalid, ExportExpired, ExportPageNotFound, ExportCorrupted],
    }),
  )
  .prefix("/exports/current")
  .middleware(ExportSession) {}
