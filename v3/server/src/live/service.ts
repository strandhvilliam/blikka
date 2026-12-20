import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { LiveCaller } from "../auth/LiveSession.ts";
import type { ClassNotFound } from "../classes/schemas.ts";
import type { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import type { DivisionNotFound } from "../divisions/schemas.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import type { ReferenceTaken } from "../participants/schemas.ts";
import type { TopicNotFound } from "../topics/schemas.ts";
import { LiveCompetitions } from "./LiveCompetitions.ts";
import { type EntryChanges, LiveParticipants, type RegistrationDetails } from "./LiveParticipants.ts";
import { LiveSubmissions } from "./LiveSubmissions.ts";
import type {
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
  ParticipantNotFound,
  ReferenceRequired,
  ReferenceState,
  RegistrationClosed,
  RegistrationMismatch,
  TopicNotOpen,
} from "./schemas.ts";

const liveHelpers = Layer.mergeAll(LiveCompetitions.layer, LiveSubmissions.layer).pipe(
  Layer.provideMerge(LiveParticipants.layer),
);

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
    readonly listEvents: (caller: LiveCaller["Service"], page?: PageParams) => Effect.Effect<Paginated<LiveEvent>>;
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
    ) => Effect.Effect<
      { competition_id: string },
      ParticipantNotFound | CompetitionNotFound | RegistrationClosed | EntryLocked
    >;
    readonly referenceState: (
      competitionId: string,
      reference: number,
    ) => Effect.Effect<ReferenceState, CompetitionNotFound>;
    readonly redeemGuestLink: (token: string) => Effect.Effect<LiveGuestRedeem, InvalidGuestLink>;
  }
>()("blikka/live/LiveService") {
  static readonly layer = Layer.effect(
    LiveService,
    Effect.gen(function* () {
      const competitions = yield* LiveCompetitions;
      const participants = yield* LiveParticipants;
      const submissions = yield* LiveSubmissions;

      return LiveService.of({
        getPublished: competitions.getPublishedCompetition,
        referenceState: competitions.getReferenceState,
        register: (user, competitionId, details) =>
          user
            ? participants.registerSignedInParticipant(user, competitionId, details)
            : participants.registerGuestParticipant(competitionId, details),
        listOwn: participants.listOwnParticipants,
        listEvents: participants.listOwnEvents,
        requireParticipantOwner: participants.getOwnParticipant,
        listTopics: submissions.listParticipantTopics,
        submit: submissions.submitTopic,
        update: participants.updateOwnParticipant,
        remove: participants.removeOwnParticipant,
        redeemGuestLink: participants.redeemGuestLink,
      });
    }),
  ).pipe(Layer.provide(liveHelpers));
}
