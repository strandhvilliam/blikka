import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { LiveCaller } from "../auth/LiveSession.ts";
import type { ClassNotFound } from "../classes/schemas.ts";
import type { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import type { DivisionNotFound } from "../divisions/schemas.ts";
import { withDb } from "../kit/db.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import type { ReferenceTaken } from "../participants/schemas.ts";
import { ParticipantsService } from "../participants/service.ts";
import type { TopicNotFound } from "../topics/schemas.ts";
import { getPublishedCompetition, getReferenceState } from "./competitions.ts";
import {
  type EntryChanges,
  getOwnParticipant,
  listOwnParticipants,
  registerGuestParticipant,
  registerSignedInParticipant,
  type RegistrationDetails,
  removeOwnParticipant,
  updateOwnParticipant,
} from "./participants.ts";
import type {
  AlreadyRegistered,
  ClassRequired,
  DivisionRequired,
  EntryLocked,
  GuestDetailsRequired,
  LiveCompetition,
  LiveParticipant,
  LiveSubmission,
  LiveTopic,
  ParticipantNotFound,
  ReferenceRequired,
  ReferenceState,
  RegistrationClosed,
  RegistrationMismatch,
  TopicNotOpen,
} from "./schemas.ts";
import { listParticipantTopics, submitTopic } from "./submissions.ts";

export class LiveService extends Context.Service<
  LiveService,
  {
    readonly getPublished: (slug: string) => Effect.Effect<LiveCompetition, CompetitionNotFound>;
    readonly register: (
      user: User | null,
      competitionId: string,
      details: RegistrationDetails,
    ) => Effect.Effect<
      { participant: LiveParticipant; guest_token: string | null },
      | CompetitionNotFound
      | GuestDetailsRequired
      | RegistrationClosed
      | AlreadyRegistered
      | ClassRequired
      | ClassNotFound
      | DivisionRequired
      | DivisionNotFound
      | ReferenceRequired
      | ReferenceTaken
      | RegistrationMismatch
    >;
    readonly listOwn: (
      caller: LiveCaller["Service"],
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<LiveParticipant>>;
    readonly requireParticipantOwner: (
      caller: LiveCaller["Service"],
      id: string,
    ) => Effect.Effect<LiveParticipant, ParticipantNotFound>;
    readonly listTopics: (
      caller: LiveCaller["Service"],
      participantId: string,
      page?: PageParams,
    ) => Effect.Effect<Paginated<LiveTopic>, ParticipantNotFound>;
    readonly submit: (
      caller: LiveCaller["Service"],
      participantId: string,
      topicId: string,
    ) => Effect.Effect<LiveSubmission, ParticipantNotFound | TopicNotFound | TopicNotOpen>;
    readonly update: (
      caller: LiveCaller["Service"],
      id: string,
      changes: EntryChanges,
    ) => Effect.Effect<
      LiveParticipant,
      | ParticipantNotFound
      | CompetitionNotFound
      | RegistrationClosed
      | EntryLocked
      | AlreadyRegistered
      | ClassNotFound
      | DivisionNotFound
    >;
    readonly remove: (
      caller: LiveCaller["Service"],
      id: string,
    ) => Effect.Effect<void, ParticipantNotFound | CompetitionNotFound | RegistrationClosed | EntryLocked>;
    readonly referenceState: (
      competitionId: string,
      reference: number,
    ) => Effect.Effect<ReferenceState, CompetitionNotFound>;
  }
>()("blikka/live/LiveService") {
  static readonly layer = Layer.effect(
    LiveService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { claimGuestParticipants } = yield* ParticipantsService;

      return LiveService.of({
        getPublished: (slug) => withDb(db, getPublishedCompetition(slug)),
        referenceState: (competitionId, reference) => withDb(db, getReferenceState(competitionId, reference)),
        register: (user, competitionId, details) =>
          user
            ? withDb(db, registerSignedInParticipant(user, competitionId, details, claimGuestParticipants))
            : withDb(db, registerGuestParticipant(competitionId, details)),
        listOwn: (caller, query) => withDb(db, listOwnParticipants(caller, query)),
        requireParticipantOwner: (caller, id) => withDb(db, getOwnParticipant(caller, id)),
        listTopics: (caller, participantId, page) => withDb(db, listParticipantTopics(caller, participantId, page)),
        submit: (caller, participantId, topicId) => withDb(db, submitTopic(caller, participantId, topicId)),
        update: (caller, id, changes) => withDb(db, updateOwnParticipant(caller, id, changes)),
        remove: (caller, id) => withDb(db, removeOwnParticipant(caller, id)),
      });
    }),
  );
}
