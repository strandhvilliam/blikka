import { cookieStorage } from "@/lib/storage.ts";

// Who an Api call is from, when it isn't the signed-in organizer: a juror by the token in their link, or a
// participant by the guest token this browser got when they registered. The key keeps their cached answers apart.
export type Caller = { key: string; headers: { authorization?: string }; credentials: RequestCredentials };

export const jurorCaller = (token: string): Caller => ({
  key: token,
  headers: { authorization: `Bearer ${token}` },
  credentials: "include",
});

// A signed-in user's own session across events (for example, listing their ballots in /portal).
export const sessionCaller = (userId: string): Caller => ({
  key: `session:${userId}`,
  headers: {},
  credentials: "include",
});

export const guestTokenCookie = (competitionId: string) => cookieStorage(`blikka-guest-token-${competitionId}`);

export const asGuestCookie = (competitionId: string) => cookieStorage(`blikka-as-guest-${competitionId}`);

// An organizer trying their event as a guest: the event's Api calls leave the session cookie behind, so the Api sees
// only the guest token, as it would from a participant's phone.
export const isTryingAsGuest = (competitionId: string) => asGuestCookie(competitionId).get() !== null;

export const guestCaller = (competitionId: string): Caller => {
  const token = guestTokenCookie(competitionId).get();

  return {
    key: `participant:${competitionId}`,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    credentials: isTryingAsGuest(competitionId) ? "omit" : "include",
  };
};
