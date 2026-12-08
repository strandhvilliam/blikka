import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { store } from "@/lib/storage.ts";
import { api, type ResponseOf, unwrap, unwrapItems } from "./client.ts";
import { sessionQuery } from "./session.ts";

export type LiveCompetition = ResponseOf<"live.competition">;

export type LiveParticipant = ResponseOf<"live.list">["items"][number];

export type LiveEvent = ResponseOf<"live.events">["items"][number];

export type LiveTopic = ResponseOf<"live.topics">["items"][number];

const hasGuestCookie = (header: string | undefined, competitionId: string) => {
  if (!header) {
    return false;
  }

  const target = `blikka_guest_${competitionId}=`;

  return header.split(";").some((part) => part.trimStart().startsWith(target));
};

// On SSR we can inspect the incoming Cookie header to skip the Api call for first-time visitors; in the browser the
// guest cookie is HttpOnly, so we ask the Api directly.
const mayHaveGuestCookie = createIsomorphicFn()
  .server((competitionId: string) => hasGuestCookie(getRequestHeader("cookie"), competitionId))
  .client(() => true);

export const liveCompetitionQuery = (slug: string) =>
  queryOptions({
    queryKey: ["live", "competitions", slug],
    queryFn: () => unwrap(api().GET("/portal/live/competitions", { params: { query: { slug } } })),
  });

export const myEventsQuery = (userId: string) =>
  queryOptions({
    queryKey: ["live", "events", userId],
    queryFn: () => unwrapItems(api().GET("/portal/live/events")),
  });

export const myParticipantQuery = (competitionId: string) =>
  queryOptions({
    queryKey: ["live", "participants", { competitionId }],
    queryFn: async ({ client }) => {
      const signedIn = !!client.getQueryData(sessionQuery.queryKey);

      if (!signedIn && !mayHaveGuestCookie(competitionId)) {
        return null;
      }

      const mine = await unwrapItems(
        api().GET("/portal/live/participants", { params: { query: { competition_id: competitionId } } }),
      );

      return mine[0] ?? null;
    },
  });

// Whether a number is free to register with in an event where participants type the number they were given.
export const referenceStateQuery = (competitionId: string, reference: number) =>
  queryOptions({
    queryKey: ["live", "references", { competitionId, reference }],
    queryFn: () =>
      unwrap(
        api().GET("/portal/live/competitions/{id}/references/{reference}", {
          params: { path: { id: competitionId, reference: String(reference) } },
        }),
      ),
  });

export type Registration = {
  acceptTerms: true;
  // Signed in with an account that has no name: the name typed in the entry flow.
  name: Name | null;
  guest: GuestDetails | null;
  classId: string | null;
  divisionId: string | null;
  reference: number | null;
};

export const registerMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: ({ acceptTerms, name, guest, classId, divisionId, reference }: Registration) =>
      unwrap(
        api().POST("/portal/live/participants", {
          body: {
            competition_id: competitionId,
            accept_terms: acceptTerms,
            // Claiming a row added in advance needs only the email; the organizer's name stays.
            ...name,
            ...(guest && {
              email: guest.email,
              ...(guest.first_name && { first_name: guest.first_name, last_name: guest.last_name }),
            }),
            ...(classId && { class_id: classId }),
            ...(divisionId && { division_id: divisionId }),
            ...(reference && { reference }),
          },
        }),
      ),
    onSuccess: (participant, { guest }, _result, { client }) => {
      if (guest) {
        store("local", GUEST_DETAILS_KEY, JSON.stringify(guestDetails(participant, guest.email)));
      }

      client.setQueryData(myParticipantQuery(competitionId).queryKey, participant);
    },
  });

export const liveTopicsQuery = (participantId: string) =>
  queryOptions({
    queryKey: ["live", "topics", { participantId }],
    queryFn: () =>
      unwrapItems(
        api().GET("/portal/live/topics", {
          params: { query: { participant_id: participantId } },
        }),
      ),
  });

export const submitMutation = (participantId: string) =>
  mutationOptions({
    mutationFn: (topicId: string) =>
      unwrap(
        api().POST("/portal/live/submissions", {
          body: { participant_id: participantId, topic_id: topicId },
        }),
      ),
    onSettled: (_submission, _error, _topicId, _result, { client }) =>
      client.invalidateQueries({ queryKey: liveTopicsQuery(participantId).queryKey }),
  });

export type EntryChanges = {
  first_name?: string;
  last_name?: string;
  email?: string;
  class_id?: string;
  division_id?: string;
};

export const updateEntryMutation = (competitionId: string, participantId: string) =>
  mutationOptions({
    mutationFn: (changes: EntryChanges) =>
      unwrap(
        api().PATCH("/portal/live/participants/{id}", {
          params: { path: { id: participantId } },
          body: changes,
        }),
      ),
    onSuccess: (participant, _changes, _result, { client }) => {
      // A guest's next registration fills in the details as they are now.
      if (!participant.signed_in) {
        store("local", GUEST_DETAILS_KEY, JSON.stringify(guestDetails(participant, participant.email)));
      }

      client.setQueryData(myParticipantQuery(competitionId).queryKey, participant);

      // Another class shoots other topics.
      return client.invalidateQueries({ queryKey: liveTopicsQuery(participantId).queryKey });
    },
  });

// Starting over: the entry goes, and the Api expires this event's guest cookie.
export const removeEntryMutation = (competitionId: string, participantId: string) =>
  mutationOptions({
    mutationFn: () =>
      unwrap(
        api().DELETE("/portal/live/participants/{id}", {
          params: { path: { id: participantId } },
        }),
      ),
    onSuccess: (_result, _variables, _context, { client }) => {
      client.setQueryData(myParticipantQuery(competitionId).queryKey, null);
      client.removeQueries({ queryKey: liveTopicsQuery(participantId).queryKey });
    },
  });

export const GUEST_DETAILS_KEY = "blikka:guest-details";

export type Name = { first_name: string; last_name: string };

export type GuestDetails = Name & { email: string };

const guestDetails = ({ first_name, last_name }: Name, email: string): GuestDetails => ({
  first_name,
  last_name,
  email,
});
