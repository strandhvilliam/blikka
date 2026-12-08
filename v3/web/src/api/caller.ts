// Who a ballot Api call is from: a juror by the token in their link, or a participant or signed-in user by their
// cookies. The key keeps their cached answers apart.
export type Caller = { key: string; headers: { authorization?: string } };

export const jurorCaller = (token: string): Caller => ({
  key: token,
  headers: { authorization: `Bearer ${token}` },
});

// A signed-in user's own session across events (for example, listing their ballots in /portal).
export const sessionCaller = (userId: string): Caller => ({
  key: `session:${userId}`,
  headers: {},
});

// A participant in one event, authenticated by either their session cookie or the event's HttpOnly guest cookie.
export const participantCaller = (competitionId: string): Caller => ({
  key: `participant:${competitionId}`,
  headers: {},
});
