import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { operations } from "@/api.gen.ts";
import { api, unwrap } from "./client.ts";

export type LiveCompetition = operations["live.competition"]["responses"][200]["content"]["application/json"];

export const liveCompetitionQuery = (slug: string) =>
  queryOptions({
    queryKey: ["live", "competitions", slug],
    queryFn: async () => {
      const result = await api().GET("/live/competitions/{slug}", { params: { path: { slug } } });

      if (result.response.status === 404) {
        return null;
      }

      return unwrap(result);
    },
  });

const tokenKey = (competitionId: string) => `blikka:guest-token:${competitionId}`;

const storedToken = (competitionId: string) => {
  try {
    return localStorage.getItem(tokenKey(competitionId));
  } catch {
    return null;
  }
};

const storeToken = (competitionId: string, token: string | null) => {
  try {
    if (token) {
      localStorage.setItem(tokenKey(competitionId), token);
    } else {
      localStorage.removeItem(tokenKey(competitionId));
    }
  } catch {}
};

const asGuestKey = (competitionId: string) => `blikka:as-guest:${competitionId}`;

// An organizer trying their event as a guest: the event's Api calls leave the session cookie behind, so the Api sees
// only the guest token, as it would from a participant's phone.
export const isTryingAsGuest = (competitionId: string) => {
  try {
    return localStorage.getItem(asGuestKey(competitionId)) !== null;
  } catch {
    return false;
  }
};

export const tryAsGuest = (competitionId: string) => {
  try {
    localStorage.setItem(asGuestKey(competitionId), "1");
  } catch {}
};

// Back to the account: the guest registration made while trying stays in the event, but this browser lets go of it.
export const stopTryingAsGuest = (competitionId: string) => {
  try {
    localStorage.removeItem(asGuestKey(competitionId));
  } catch {}

  storeToken(competitionId, null);
};

// credentials is always set: openapi-fetch spreads it over the client's own, so leaving it undefined drops the cookie.
const guestAuth = (competitionId: string) => {
  const token = storedToken(competitionId);

  return {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    credentials: isTryingAsGuest(competitionId) ? ("omit" as const) : ("include" as const),
  };
};

export const participantBallotAuth = (competitionId: string) => ({
  key: `participant:${competitionId}`,
  ...guestAuth(competitionId),
});

export const myParticipantQuery = (competitionId: string) =>
  queryOptions({
    queryKey: ["live", "participants", { competitionId }],
    queryFn: async () => {
      const token = storedToken(competitionId);

      const mine = await unwrap(
        api().GET("/live/participants", {
          params: { query: { competition_id: competitionId } },
          ...guestAuth(competitionId),
        }),
      );

      if (token && mine.length === 0) {
        storeToken(competitionId, null);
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

export const registerMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: ({
      guest,
      classId,
      divisionId,
      reference,
    }: {
      guest: GuestDetails | null;
      classId: string | null;
      divisionId: string | null;
      reference: number | null;
    }) =>
      unwrap(
        api().POST("/live/participants", {
          credentials: guestAuth(competitionId).credentials,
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
        storeToken(competitionId, guest_token);
      }

      if (guest) {
        rememberGuest({ name: participant.name, email: guest.email });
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
          ...guestAuth(competitionId),
        }),
      ),
  });

export const submitMutation = (competitionId: string, participantId: string) =>
  mutationOptions({
    mutationFn: (topicId: string) =>
      unwrap(
        api().POST("/live/submissions", {
          body: { participant_id: participantId, topic_id: topicId },
          ...guestAuth(competitionId),
        }),
      ),
    onSettled: (_submission, _error, _topicId, _result, { client }) =>
      client.invalidateQueries({ queryKey: liveTopicsQuery(competitionId, participantId).queryKey }),
  });

const detailsKey = "blikka:guest-details";

export type GuestDetails = { name: string; email: string };

export const rememberedGuest = (): GuestDetails => {
  try {
    return { name: "", email: "", ...JSON.parse(localStorage.getItem(detailsKey) ?? "{}") };
  } catch {
    return { name: "", email: "" };
  }
};

const rememberGuest = (guest: GuestDetails) => {
  try {
    localStorage.setItem(detailsKey, JSON.stringify(guest));
  } catch {}
};
