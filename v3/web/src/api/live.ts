import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { splitName } from "@/lib/names.ts";
import { store, stored } from "@/lib/storage.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import { asGuestCookie, guestCaller, guestTokenCookie, isTryingAsGuest } from "./caller.ts";
import { api, type ResponseOf, unwrap, unwrapItems } from "./client.ts";
import { sessionQuery } from "./session.ts";

export type LiveCompetition = ResponseOf<"live.competition">;

export type LiveParticipant = ResponseOf<"live.list">["items"][number];

export type LiveEvent = ResponseOf<"live.events">["items"][number];

export type LiveTopic = ResponseOf<"live.topics">["items"][number];

export const liveCompetitionQuery = (slug: string) =>
  queryOptions({
    queryKey: ["live", "competitions", slug],
    queryFn: () => unwrap(api().GET("/portal/live/competitions", { params: { query: { slug } } })),
  });

export const tryAsGuest = (competitionId: string) => asGuestCookie(competitionId).set("1");

// Back to the account: the guest registration made while trying stays in the event, but this browser lets go of it.
export const stopTryingAsGuest = (competitionId: string) => {
  asGuestCookie(competitionId).remove();
  guestTokenCookie(competitionId).remove();
};

export const myEventsQuery = (userId: string) =>
  queryOptions({
    queryKey: ["live", "events", userId],
    queryFn: () => unwrapItems(api().GET("/portal/live/events")),
  });

export const myParticipantQuery = (competitionId: string) =>
  queryOptions({
    queryKey: ["live", "participants", { competitionId, asGuest: isTryingAsGuest(competitionId) }],
    queryFn: async ({ client }) => {
      const caller = guestCaller(competitionId);
      const signedIn = caller.credentials === "include" && !!client.getQueryData(sessionQuery.queryKey);

      if (!caller.headers.authorization && !signedIn) {
        return null;
      }

      const mine = await unwrapItems(
        api(caller).GET("/portal/live/participants", { params: { query: { competition_id: competitionId } } }),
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
        api(guestCaller(competitionId)).POST("/portal/live/participants", {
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
    onSuccess: ({ participant, guest_token }, { guest }, _result, { client }) => {
      if (guest_token) {
        guestTokenCookie(competitionId).set(guest_token);
      }

      if (guest) {
        store("local", detailsKey, JSON.stringify(guestDetails(participant, guest.email)));
      }

      client.setQueryData(myParticipantQuery(competitionId).queryKey, participant);
    },
  });

export const liveTopicsQuery = (competitionId: string, participantId: string) =>
  queryOptions({
    queryKey: ["live", "topics", { participantId }],
    queryFn: () =>
      unwrapItems(
        api(guestCaller(competitionId)).GET("/portal/live/topics", {
          params: { query: { participant_id: participantId } },
        }),
      ),
  });

export const submitMutation = (competitionId: string, participantId: string) =>
  mutationOptions({
    mutationFn: (topicId: string) =>
      unwrap(
        api(guestCaller(competitionId)).POST("/portal/live/submissions", {
          body: { participant_id: participantId, topic_id: topicId },
        }),
      ),
    onSettled: (_submission, _error, _topicId, _result, { client }) =>
      client.invalidateQueries({ queryKey: liveTopicsQuery(competitionId, participantId).queryKey }),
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
        api(guestCaller(competitionId)).PATCH("/portal/live/participants/{id}", {
          params: { path: { id: participantId } },
          body: changes,
        }),
      ),
    onSuccess: (participant, _changes, _result, { client }) => {
      // A guest's next registration fills in the details as they are now.
      if (!participant.signed_in) {
        store("local", detailsKey, JSON.stringify(guestDetails(participant, participant.email)));
      }

      client.setQueryData(myParticipantQuery(competitionId).queryKey, participant);

      // Another class shoots other topics.
      return client.invalidateQueries({ queryKey: liveTopicsQuery(competitionId, participantId).queryKey });
    },
  });

// Starting over: the entry goes, and this browser lets go of a guest token that pointed at it.
export const removeEntryMutation = (competitionId: string, participantId: string) =>
  mutationOptions({
    mutationFn: () =>
      unwrap(
        api(guestCaller(competitionId)).DELETE("/portal/live/participants/{id}", {
          params: { path: { id: participantId } },
        }),
      ),
    onSuccess: (_result, _variables, _context, { client }) => {
      guestTokenCookie(competitionId).remove();
      client.setQueryData(myParticipantQuery(competitionId).queryKey, null);
      client.removeQueries({ queryKey: liveTopicsQuery(competitionId, participantId).queryKey });
    },
  });

const detailsKey = "blikka:guest-details";

export type Name = { first_name: string; last_name: string };

export type GuestDetails = Name & { email: string };

const guestDetails = ({ first_name, last_name }: Name, email: string): GuestDetails => ({
  first_name,
  last_name,
  email,
});

export const useRememberedGuest = (): GuestDetails => {
  const saved = useBrowserValue(() => stored("local", detailsKey), null);

  try {
    const { name, first_name, last_name, email }: Partial<GuestDetails & { name: string }> = JSON.parse(saved ?? "{}");

    // Saved before first and last names were asked for apart.
    if (first_name === undefined && name) {
      return { ...splitName(name), email: email ?? "" };
    }

    return { first_name: first_name ?? "", last_name: last_name ?? "", email: email ?? "" };
  } catch {
    return { first_name: "", last_name: "", email: "" };
  }
};
