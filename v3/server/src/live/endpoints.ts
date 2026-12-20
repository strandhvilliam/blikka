import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { LiveSession } from "../auth/LiveSession.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { ListResource, PageQuery, ReferenceFromString, UUID } from "../kit/schemas.ts";
import { Reference, ReferenceTaken } from "../participants/schemas.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  AlreadyRegistered,
  ClassRequired,
  DivisionRequired,
  EntryLocked,
  GuestDetailsRequired,
  InvalidGuestLink,
  LiveCompetition,
  LiveEvent,
  LiveGuestRedeem,
  LiveParticipant,
  LiveSubmission,
  LiveTopic,
  ParticipantEmail,
  ParticipantName,
  ParticipantNotFound,
  ReferenceRequired,
  ReferenceState,
  RegistrationClosed,
  RegistrationMismatch,
  TopicNotOpen,
} from "./schemas.ts";

export class LiveApi extends HttpApiGroup.make("live")
  .add(
    HttpApiEndpoint.get("competition", "/competitions", {
      query: { slug: Schema.String },
      success: LiveCompetition,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("reference", "/competitions/:id/references/:reference", {
      params: {
        id: UUID,
        reference: ReferenceFromString,
      },
      success: ReferenceState,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("register", "/participants", {
      payload: Schema.Struct({
        competition_id: UUID,
        first_name: Schema.optionalKey(ParticipantName),
        last_name: Schema.optionalKey(ParticipantName),
        email: Schema.optionalKey(ParticipantEmail),
        class_id: Schema.optionalKey(UUID),
        division_id: Schema.optionalKey(UUID),
        reference: Schema.optionalKey(Reference),
        accept_terms: Schema.Literal(true),
      }),
      success: HttpApiSchema.status(201)(LiveParticipant),
      error: [
        CompetitionNotFound,
        GuestDetailsRequired,
        RegistrationClosed,
        AlreadyRegistered,
        ClassRequired,
        ClassNotFound,
        DivisionRequired,
        DivisionNotFound,
        ReferenceRequired,
        ReferenceTaken,
        RegistrationMismatch,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.get("events", "/events", {
      query: PageQuery,
      success: ListResource(LiveEvent, "LiveEventList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("list", "/participants", {
      query: { competition_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(LiveParticipant, "LiveParticipantList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/participants/:id", {
      params: { id: UUID },
      success: LiveParticipant,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/participants/:id", {
      params: { id: UUID },
      payload: Schema.Struct({
        first_name: Schema.optionalKey(ParticipantName),
        last_name: Schema.optionalKey(ParticipantName),
        email: Schema.optionalKey(ParticipantEmail),
        class_id: Schema.optionalKey(UUID),
        division_id: Schema.optionalKey(UUID),
      }),
      success: LiveParticipant,
      error: [
        HttpApiError.BadRequestNoContent,
        ParticipantNotFound,
        CompetitionNotFound,
        RegistrationClosed,
        EntryLocked,
        AlreadyRegistered,
        ClassNotFound,
        DivisionNotFound,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.delete("remove", "/participants/:id", {
      params: { id: UUID },
      success: HttpApiSchema.NoContent,
      error: [
        HttpApiError.BadRequestNoContent,
        ParticipantNotFound,
        CompetitionNotFound,
        RegistrationClosed,
        EntryLocked,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.get("topics", "/topics", {
      query: { participant_id: UUID, ...PageQuery },
      success: ListResource(LiveTopic, "LiveTopicList"),
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("submit", "/submissions", {
      payload: Schema.Struct({ participant_id: UUID, topic_id: UUID }),
      success: LiveSubmission,
      error: [ParticipantNotFound, TopicNotFound, TopicNotOpen],
    }),
  )
  .add(
    HttpApiEndpoint.post("redeemGuestLink", "/guest", {
      payload: Schema.Struct({ token: Schema.String }),
      success: LiveGuestRedeem,
      error: [InvalidGuestLink],
    }),
  )
  .prefix("/portal/live")
  .middleware(LiveSession) {}
