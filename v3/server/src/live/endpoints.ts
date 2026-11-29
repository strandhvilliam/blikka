import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { LiveSession } from "../auth/LiveSession.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { Reference, ReferenceTaken } from "../participants/schemas.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  AlreadyRegistered,
  ClassRequired,
  DivisionRequired,
  EntryLocked,
  RegistrationClosed,
  LiveCompetition,
  LiveParticipant,
  LiveSubmission,
  LiveTopic,
  GuestDetailsRequired,
  ParticipantEmail,
  ParticipantName,
  ParticipantNotFound,
  ReferenceRequired,
  ReferenceState,
  RegistrationMismatch,
  TopicNotOpen,
} from "./schemas.ts";

const Id = Schema.String.check(Schema.isUUID());

export class LiveApi extends HttpApiGroup.make("live")
  .add(
    HttpApiEndpoint.get("competition", "/competitions/:slug", {
      params: { slug: Schema.String },
      success: LiveCompetition,
      error: CompetitionNotFound,
    }),
  )
  .add(
    HttpApiEndpoint.get("reference", "/competitions/:id/references/:reference", {
      params: {
        id: Id,
        reference: Schema.FiniteFromString.check(
          Schema.isInt(),
          Schema.isGreaterThanOrEqualTo(1),
          Schema.isLessThanOrEqualTo(999_999_999),
        ),
      },
      success: ReferenceState,
      error: [HttpApiError.BadRequestNoContent, CompetitionNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("register", "/participants", {
      payload: Schema.Struct({
        competition_id: Id,
        first_name: Schema.optionalKey(ParticipantName),
        last_name: Schema.optionalKey(ParticipantName),
        email: Schema.optionalKey(ParticipantEmail),
        class_id: Schema.optionalKey(Id),
        division_id: Schema.optionalKey(Id),
        reference: Schema.optionalKey(Reference),
        accept_terms: Schema.Literal(true),
      }),
      success: HttpApiSchema.status(201)(
        Schema.Struct({ participant: LiveParticipant, guest_token: Schema.NullOr(Schema.String) }),
      ),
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
    HttpApiEndpoint.get("list", "/participants", {
      query: { competition_id: Schema.optionalKey(Id) },
      success: Schema.Array(LiveParticipant),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/participants/:id", {
      params: { id: Id },
      success: LiveParticipant,
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.patch("update", "/participants/:id", {
      params: { id: Id },
      payload: Schema.Struct({
        first_name: Schema.optionalKey(ParticipantName),
        last_name: Schema.optionalKey(ParticipantName),
        email: Schema.optionalKey(ParticipantEmail),
        class_id: Schema.optionalKey(Id),
        division_id: Schema.optionalKey(Id),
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
      params: { id: Id },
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
      query: { participant_id: Id },
      success: Schema.Array(LiveTopic),
      error: [HttpApiError.BadRequestNoContent, ParticipantNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.post("submit", "/submissions", {
      payload: Schema.Struct({ participant_id: Id, topic_id: Id }),
      success: LiveSubmission,
      error: [ParticipantNotFound, TopicNotFound, TopicNotOpen],
    }),
  )
  .prefix("/live")
  .middleware(LiveSession) {}
