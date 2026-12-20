import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { store } from "@/lib/storage.ts";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect, unwrapItemsEffect } from "./client.ts";

export type LiveCompetition = ResponseOf<"live.competition">;

export type LiveSponsor = LiveCompetition["sponsors"][number];

export type LiveParticipant = ResponseOf<"live.list">["items"][number];

export type LiveEvent = ResponseOf<"live.events">["items"][number];

export type LiveTopic = ResponseOf<"live.topics">["items"][number];

export type LiveTopicSponsor = NonNullable<LiveTopic["sponsor"]>;

export type ReferenceState = ResponseOf<"live.reference">;

export const GUEST_DETAILS_KEY = "blikka:guest-details";

export type Name = { first_name: string; last_name: string };

export type GuestDetails = Name & { email: string };

const guestDetails = ({ first_name, last_name }: Name, email: string): GuestDetails => ({
  first_name,
  last_name,
  email,
});

export type Registration = {
  acceptTerms: true;
  name: Name | null;
  guest: GuestDetails | null;
  classId: string | null;
  divisionId: string | null;
  reference: number | null;
};

export type EntryChanges = {
  first_name?: string;
  last_name?: string;
  email?: string;
  class_id?: string;
  division_id?: string;
};

export const LiveTag = Query.Tag("live");

export const LiveTopicsTag = Query.Tag("live/topics");

export class LiveCompetitionQuery extends Query.Service<LiveCompetitionQuery>()("live/Competition", {
  args: { slug: Schema.String },
  success: trustedJson<LiveCompetition>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [LiveTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ slug }) =>
        unwrapEffect(() => api.client().GET("/portal/live/competitions", { params: { query: { slug } } }));
    }),
  );
}

export class MyEventsQuery extends Query.Service<MyEventsQuery>()("live/MyEvents", {
  args: { userId: Schema.String },
  success: trustedJson<Array<LiveEvent>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [LiveTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return () => unwrapItemsEffect(() => api.client().GET("/portal/live/events"));
    }),
  );
}

export class MyParticipantQuery extends Query.Service<MyParticipantQuery>()("live/MyParticipant", {
  args: { competitionId: Schema.String, signedIn: Schema.Boolean },
  success: trustedJson<LiveParticipant | null>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [LiveTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, signedIn }) => {
        if (!signedIn && !api.mayHaveGuestCookie(competitionId)) {
          return Effect.succeed(null);
        }

        return unwrapItemsEffect(() =>
          api.client().GET("/portal/live/participants", { params: { query: { competition_id: competitionId } } }),
        ).pipe(Effect.map((mine) => mine[0] ?? null));
      };
    }),
  );
}

export class ReferenceStateQuery extends Query.Service<ReferenceStateQuery>()("live/ReferenceState", {
  args: { competitionId: Schema.String, reference: Schema.Number },
  success: trustedJson<ReferenceState>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [LiveTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, reference }) =>
        unwrapEffect(() =>
          api.client().GET("/portal/live/competitions/{id}/references/{reference}", {
            params: { path: { id: competitionId, reference: String(reference) } },
          }),
        );
    }),
  );
}

export class LiveTopicsQuery extends Query.Service<LiveTopicsQuery>()("live/Topics", {
  args: { participantId: Schema.String },
  success: trustedJson<Array<LiveTopic>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [LiveTag, LiveTopicsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId }) =>
        unwrapItemsEffect(() =>
          api.client().GET("/portal/live/topics", { params: { query: { participant_id: participantId } } }),
        );
    }),
  );
}

type RegisterRequestBody = {
  competition_id: string;
  accept_terms: true;
  first_name?: string;
  last_name?: string;
  email?: string;
  class_id?: string;
  division_id?: string;
  reference?: number;
};

export class RegisterParticipant extends Command.Service<RegisterParticipant>()("live/Register", {
  args: { competitionId: Schema.String, registration: trustedJson<Registration>() },
  success: trustedJson<LiveParticipant>(),
  error: ApiError,
  invalidates: () => [LiveTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, registration: { acceptTerms, name, guest, classId, divisionId, reference } }) => {
        const body: RegisterRequestBody = {
          competition_id: competitionId,
          accept_terms: acceptTerms,
        };

        if (name) {
          body.first_name = name.first_name;
          body.last_name = name.last_name;
        }

        if (guest) {
          body.email = guest.email;

          if (guest.first_name) {
            body.first_name = guest.first_name;
            body.last_name = guest.last_name;
          }
        }

        if (classId) {
          body.class_id = classId;
        }

        if (divisionId) {
          body.division_id = divisionId;
        }

        if (reference) {
          body.reference = reference;
        }

        return unwrapEffect(() => api.client().POST("/portal/live/participants", { body })).pipe(
          Effect.tap((participant) =>
            Effect.sync(() => {
              if (guest) {
                store("local", GUEST_DETAILS_KEY, JSON.stringify(guestDetails(participant, guest.email)));
              }
            }),
          ),
        );
      };
    }),
  );
}

export class SubmitTopic extends Command.Service<SubmitTopic>()("live/SubmitTopic", {
  args: { participantId: Schema.String, topicId: Schema.String },
  success: trustedJson<ResponseOf<"live.submit">>(),
  error: ApiError,
  invalidates: () => [LiveTopicsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId, topicId }) =>
        unwrapEffect(() =>
          api.client().POST("/portal/live/submissions", { body: { participant_id: participantId, topic_id: topicId } }),
        );
    }),
  );
}

export class UpdateEntry extends Command.Service<UpdateEntry>()("live/UpdateEntry", {
  args: { competitionId: Schema.String, participantId: Schema.String, changes: trustedJson<EntryChanges>() },
  success: trustedJson<LiveParticipant>(),
  error: ApiError,
  invalidates: () => [LiveTag, LiveTopicsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId, changes }) =>
        unwrapEffect(() =>
          api
            .client()
            .PATCH("/portal/live/participants/{id}", { params: { path: { id: participantId } }, body: changes }),
        ).pipe(
          Effect.tap((participant) =>
            Effect.sync(() => {
              if (!participant.signed_in) {
                store("local", GUEST_DETAILS_KEY, JSON.stringify(guestDetails(participant, participant.email)));
              }
            }),
          ),
        );
    }),
  );
}

export class RemoveEntry extends Command.Service<RemoveEntry>()("live/RemoveEntry", {
  args: { competitionId: Schema.String, participantId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [LiveTag, LiveTopicsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId }) =>
        unwrapEffect(() =>
          api.client().DELETE("/portal/live/participants/{id}", { params: { path: { id: participantId } } }),
        ).pipe(Effect.asVoid);
    }),
  );
}

export type LiveGuestRedeem = ResponseOf<"live.redeemGuestLink">;

export class RedeemGuestLink extends Command.Service<RedeemGuestLink>()("live/RedeemGuestLink", {
  args: { token: Schema.String },
  success: trustedJson<LiveGuestRedeem>(),
  error: ApiError,
  invalidates: () => [LiveTag, LiveTopicsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ token }) =>
        unwrapEffect(() => api.client().POST("/portal/live/guest", { body: { token } })).pipe(
          Effect.tap(({ participant }) =>
            Effect.sync(() => {
              store("local", GUEST_DETAILS_KEY, JSON.stringify(guestDetails(participant, participant.email)));
            }),
          ),
        );
    }),
  );
}

export const LiveLayer = Layer.mergeAll(
  LiveCompetitionQuery.layer,
  MyEventsQuery.layer,
  MyParticipantQuery.layer,
  ReferenceStateQuery.layer,
  LiveTopicsQuery.layer,
  RegisterParticipant.layer,
  SubmitTopic.layer,
  UpdateEntry.layer,
  RemoveEntry.layer,
  RedeemGuestLink.layer,
);
