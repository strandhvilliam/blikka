import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { Caller } from "./caller.ts";
import { api, type ResponseOf, unwrap, unwrapItems } from "./client.ts";

export type Ballot = ResponseOf<"ballots.list">["items"][number];

export type BallotDetail = ResponseOf<"ballots.get">;

export type BallotVote = BallotDetail["votes"][number];

const ballotsKey = (caller: Caller) => ["ballots", caller.key] as const;

export const ballotsQuery = (caller: Caller, competitionId?: string) =>
  queryOptions({
    queryKey: [...ballotsKey(caller), "list", { competitionId }],
    queryFn: () =>
      unwrapItems(
        api(caller).GET("/portal/ballots", {
          params: { query: competitionId ? { competition_id: competitionId } : {} },
        }),
      ),
  });

export const ballotQuery = (caller: Caller, id: string) =>
  queryOptions({
    queryKey: [...ballotsKey(caller), id],
    queryFn: () => unwrap(api(caller).GET("/portal/ballots/{id}", { params: { path: { id } } })),
  });

export const voteMutation = (caller: Caller, id: string) =>
  mutationOptions({
    mutationFn: ({ submissionId, ...body }: { submissionId: string; value?: number; favorite?: boolean }) =>
      unwrap(
        api(caller).PUT("/portal/ballots/{id}/votes/{submission_id}", {
          params: { path: { id, submission_id: submissionId } },
          body,
        }),
      ),
    onSettled: (_data, _error, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: ballotQuery(caller, id).queryKey }),
  });

export const unvoteMutation = (caller: Caller, id: string) =>
  mutationOptions({
    mutationFn: (submissionId: string) =>
      unwrap(
        api(caller).DELETE("/portal/ballots/{id}/votes/{submission_id}", {
          params: { path: { id, submission_id: submissionId } },
        }),
      ),
    onSettled: (_data, _error, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: ballotQuery(caller, id).queryKey }),
  });

export const submitBallotMutation = (caller: Caller, id: string) =>
  mutationOptions({
    mutationFn: () => unwrap(api(caller).POST("/portal/ballots/{id}/submit", { params: { path: { id } } })),
    onSettled: (_data, _error, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: ballotsKey(caller) }),
  });
