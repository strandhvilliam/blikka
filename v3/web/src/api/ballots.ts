import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { type Caller, calledBy } from "./caller.ts";
import { api, type ResponseOf, unwrap } from "./client.ts";

export type Ballot = ResponseOf<"ballots.list">[number];

export type BallotDetail = ResponseOf<"ballots.get">;

export type BallotVote = BallotDetail["votes"][number];

const ballotsKey = (caller: Caller) => ["ballots", caller.key] as const;

export const ballotsQuery = (caller: Caller, competitionId?: string) =>
  queryOptions({
    queryKey: [...ballotsKey(caller), "list", { competitionId }],
    queryFn: () =>
      unwrap(
        api().GET("/ballots", {
          params: { query: competitionId ? { competition_id: competitionId } : {} },
          ...calledBy(caller),
        }),
      ),
  });

export const ballotQuery = (caller: Caller, id: string) =>
  queryOptions({
    queryKey: [...ballotsKey(caller), id],
    queryFn: () => unwrap(api().GET("/ballots/{id}", { params: { path: { id } }, ...calledBy(caller) })),
  });

export const voteMutation = (caller: Caller, id: string) =>
  mutationOptions({
    mutationFn: ({ submissionId, ...body }: { submissionId: string; value?: number; favorite?: boolean }) =>
      unwrap(
        api().PUT("/ballots/{id}/votes/{submission_id}", {
          params: { path: { id, submission_id: submissionId } },
          body,
          ...calledBy(caller),
        }),
      ),
    onSettled: (_data, _error, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: ballotQuery(caller, id).queryKey }),
  });

export const unvoteMutation = (caller: Caller, id: string) =>
  mutationOptions({
    mutationFn: (submissionId: string) =>
      unwrap(
        api().DELETE("/ballots/{id}/votes/{submission_id}", {
          params: { path: { id, submission_id: submissionId } },
          ...calledBy(caller),
        }),
      ),
    onSettled: (_data, _error, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: ballotQuery(caller, id).queryKey }),
  });

export const submitBallotMutation = (caller: Caller, id: string) =>
  mutationOptions({
    mutationFn: () => unwrap(api().POST("/ballots/{id}/submit", { params: { path: { id } }, ...calledBy(caller) })),
    onSettled: (_data, _error, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: ballotsKey(caller) }),
  });
