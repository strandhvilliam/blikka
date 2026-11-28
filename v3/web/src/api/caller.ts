import { stored } from "@/lib/storage.ts";

// Who an Api call is from, when it isn't the signed-in organizer: a juror by the token in their link, or a
// participant by the guest token this browser got when they registered. The key keeps their cached answers apart.
export type Caller = { key: string; headers: { authorization?: string }; credentials: RequestCredentials };

export const jurorCaller = (token: string): Caller => ({
  key: token,
  headers: { authorization: `Bearer ${token}` },
  credentials: "include",
});

export const guestTokenKey = (competitionId: string) => `blikka:guest-token:${competitionId}`;

export const asGuestKey = (competitionId: string) => `blikka:as-guest:${competitionId}`;

// An organizer trying their event as a guest: the event's Api calls leave the session cookie behind, so the Api sees
// only the guest token, as it would from a participant's phone.
export const isTryingAsGuest = (competitionId: string) => stored("local", asGuestKey(competitionId)) !== null;

export const guestCaller = (competitionId: string): Caller => {
  const token = stored("local", guestTokenKey(competitionId));

  return {
    key: `participant:${competitionId}`,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    credentials: isTryingAsGuest(competitionId) ? "omit" : "include",
  };
};

// credentials is always set: openapi-fetch spreads it over the client's own, so leaving it undefined drops the cookie.
export const calledBy = ({ headers, credentials }: Caller) => ({ headers, credentials });
