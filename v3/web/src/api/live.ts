import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { store, stored } from "@/lib/storage.ts";
import { asGuestKey, calledBy, guestCaller, guestTokenKey } from "./caller.ts";
import { api, type ResponseOf, unwrap } from "./client.ts";

export type LiveCompetition = ResponseOf<"live.competition">;

export type LiveParticipant = ResponseOf<"live.list">[number];

export type LiveTopic = ResponseOf<"live.topics">[number];

export const liveCompetitionQuery = (slug: string) =>
  queryOptions({
    queryKey: ["live", "competitions", slug],
    queryFn: () => unwrap(api().GET("/live/competitions/{slug}", { params: { path: { slug } } })),
  });

export const tryAsGuest = (competitionId: string) => store("local", asGuestKey(competitionId), "1");

// Back to the account: the guest registration made while trying stays in the event, but this browser lets go of it.
export const stopTryingAsGuest = (competitionId: string) => {
  store("local", asGuestKey(competitionId), null);
  store("local", guestTokenKey(competitionId), null);
};

export const myParticipantQuery = (competitionId: string) =>
  queryOptions({
    queryKey: ["live", "participants", { competitionId }],
    queryFn: async () => {
      const caller = guestCaller(competitionId);

      const mine = await unwrap(
        api().GET("/live/participants", { params: { query: { competition_id: competitionId } }, ...calledBy(caller) }),
      );

      // A token the Api no longer knows: the registration was removed.
      if (caller.headers.authorization && mine.length === 0) {
        store("local", guestTokenKey(competitionId), null);
      }

      return mine[0] ?? null;
    },
  });

// Whether a number is free to register with in an event where participants type the number they were given.
export const referenceStateQuery = (competitionId: string, reference: number) =>
  queryOptions({
    queryKey: ["live", "references", { competitionId, reference }],
    queryFn: () =>
      unwrap(
        api().GET("/live/competitions/{id}/references/{reference}", {
          params: { path: { id: competitionId, reference: String(reference) } },
        }),
      ),
  });

export type Registration = {
  guest: GuestDetails | null;
  classId: string | null;
  divisionId: string | null;
  reference: number | null;
};

export const registerMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: ({ guest, classId, divisionId, reference }: Registration) =>
      unwrap(
        api().POST("/live/participants", {
          credentials: guestCaller(competitionId).credentials,
          body: {
            competition_id: competitionId,
            // Claiming a row added in advance needs only the email; the organizer's name stays.
            ...(guest && { email: guest.email, ...(guest.name && { name: guest.name }) }),
            ...(classId && { class_id: classId }),
            ...(divisionId && { division_id: divisionId }),
            ...(reference && { reference }),
          },
        }),
      ),
    onSuccess: ({ participant, guest_token }, { guest }, _result, { client }) => {
      if (guest_token) {
        store("local", guestTokenKey(competitionId), guest_token);
      }

      if (guest) {
        store("local", detailsKey, JSON.stringify({ name: participant.name, email: guest.email }));
      }

      client.setQueryData(myParticipantQuery(competitionId).queryKey, participant);
    },
  });

export const liveTopicsQuery = (competitionId: string, participantId: string) =>
  queryOptions({
    queryKey: ["live", "topics", { participantId }],
    queryFn: () =>
      unwrap(
        api().GET("/live/topics", {
          params: { query: { participant_id: participantId } },
          ...calledBy(guestCaller(competitionId)),
        }),
      ),
  });

export const submitMutation = (competitionId: string, participantId: string) =>
  mutationOptions({
    mutationFn: (topicId: string) =>
      unwrap(
        api().POST("/live/submissions", {
          body: { participant_id: participantId, topic_id: topicId },
          ...calledBy(guestCaller(competitionId)),
        }),
      ),
    onSettled: (_submission, _error, _topicId, _result, { client }) =>
      client.invalidateQueries({ queryKey: liveTopicsQuery(competitionId, participantId).queryKey }),
  });

const detailsKey = "blikka:guest-details";

export type GuestDetails = { name: string; email: string };

export const rememberedGuest = (): GuestDetails => {
  try {
    return { name: "", email: "", ...JSON.parse(stored("local", detailsKey) ?? "{}") };
  } catch {
    return { name: "", email: "" };
  }
};
