import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { Authenticated } from "../auth/Authenticated.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { ListResource, PageQuery, UUID } from "../kit/schemas.ts";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import {
  CommitSponsorLogoPayload,
  CompetitionSponsor,
  CompetitionSponsorAttach,
  CompetitionSponsorNotFound,
  CompetitionSponsorUpdate,
  PrepareSponsorLogoPayload,
  PrepareSponsorLogoResponse,
  Sponsor,
  SponsorAlreadyAttached,
  SponsorCreate,
  SponsorLogoMissing,
  SponsorLogoTooLarge,
  SponsorLogoUnsupported,
  SponsorLogoVariant,
  SponsorNotFound,
  SponsorUpdate,
} from "./schemas.ts";

export class SponsorsApi extends HttpApiGroup.make("sponsors")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { organization_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(Sponsor, "SponsorList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.post("create", "/", {
      payload: SponsorCreate,
      success: HttpApiSchema.status(201)(Sponsor),
      error: [HttpApiError.BadRequestNoContent, OrganizationNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Sponsor,
      error: [HttpApiError.BadRequestNoContent, SponsorNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/:id", {
      params: { id: UUID },
      payload: SponsorUpdate,
      success: Sponsor,
      error: [HttpApiError.BadRequestNoContent, SponsorNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, SponsorNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.post("prepareLogo", "/:id/logo/prepare", {
      params: { id: UUID },
      payload: PrepareSponsorLogoPayload,
      success: PrepareSponsorLogoResponse,
      error: [HttpApiError.BadRequestNoContent, SponsorNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.post("commitLogo", "/:id/logo/commit", {
      params: { id: UUID },
      payload: CommitSponsorLogoPayload,
      success: Sponsor,
      error: [
        HttpApiError.BadRequestNoContent,
        SponsorNotFound,
        PermissionDenied,
        SponsorLogoMissing,
        SponsorLogoTooLarge,
        SponsorLogoUnsupported,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.delete("removeLogo", "/:id/logo/:variant", {
      params: { id: UUID, variant: SponsorLogoVariant },
      success: Sponsor,
      error: [HttpApiError.BadRequestNoContent, SponsorNotFound, PermissionDenied],
    }),
  )
  .prefix("/sponsors")
  .middleware(Authenticated) {}

export class CompetitionSponsorsApi extends HttpApiGroup.make("competitionSponsors")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { competition_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(CompetitionSponsor, "CompetitionSponsorList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.post("attach", "/", {
      payload: CompetitionSponsorAttach,
      success: HttpApiSchema.status(201)(CompetitionSponsor),
      error: [
        HttpApiError.BadRequestNoContent,
        CompetitionNotFound,
        SponsorNotFound,
        SponsorAlreadyAttached,
        PermissionDenied,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/:id", {
      params: { id: UUID },
      payload: CompetitionSponsorUpdate,
      success: CompetitionSponsor,
      error: [HttpApiError.BadRequestNoContent, CompetitionSponsorNotFound, PermissionDenied],
    }),
  )
  .add(
    HttpApiEndpoint.delete("detach", "/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, CompetitionSponsorNotFound, PermissionDenied],
    }),
  )
  .prefix("/competition-sponsors")
  .middleware(Authenticated) {}
