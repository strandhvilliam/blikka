import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, type BodyOf, type ResponseOf, unwrap, unwrapItems } from "./client.ts";
import { eventKey } from "./competitions.ts";

export type Round = ResponseOf<"rounds.get">;

export type RoundTarget = Round["target"];

export type RoundCreate = BodyOf<"rounds.create">;

export type RoundBatchItem = BodyOf<"rounds.createBatch">["rounds"][number];

export type RoundRules = Round["rules"];

export type Result = ResponseOf<"rounds.results">["items"][number];

export type Voter = ResponseOf<"voters.list">["items"][number];

type RoundRef = Pick<Round, "id" | "competition_id">;

// The list of rounds, and each round's voters and results, are cached under this key. A change to a round moves
// all three (opening one fixes its photos, a vote moves its counts), so every mutation refreshes the lot.
const roundsKey = (competitionId: string) => [...eventKey(competitionId), "rounds"] as const;

export const roundsQuery = (competitionId: string) =>
  queryOptions({
    queryKey: [...roundsKey(competitionId), "list"],
    queryFn: () => unwrapItems(api().GET("/rounds", { params: { query: { competition_id: competitionId } } })),
  });

export const resultsQuery = (round: RoundRef) =>
  queryOptions({
    queryKey: [...roundsKey(round.competition_id), round.id, "results"],
    queryFn: () => unwrapItems(api().GET("/rounds/{id}/results", { params: { path: { id: round.id } } })),
  });

export const votersQuery = (round: RoundRef) =>
  queryOptions({
    queryKey: [...roundsKey(round.competition_id), round.id, "voters"],
    queryFn: () => unwrapItems(api().GET("/voters", { params: { query: { round_id: round.id } } })),
  });

const refresh = (client: QueryClient, competitionId: string) =>
  client.invalidateQueries({ queryKey: roundsKey(competitionId) });

export const createRoundMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (body: Omit<RoundCreate, "competition_id">) =>
      unwrap(api().POST("/rounds", { body: { competition_id: competitionId, ...body } })),
    onSuccess: (_round, _body, _result, { client }) => refresh(client, competitionId),
  });

export const createRoundsBatchMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (rounds: ReadonlyArray<RoundBatchItem>) =>
      unwrap(api().POST("/rounds/batch", { body: { competition_id: competitionId, rounds: [...rounds] } })),
    onSuccess: (_result, _rounds, _ctx, { client }) => refresh(client, competitionId),
  });

export const updateRoundMutation = (round: RoundRef) =>
  mutationOptions({
    mutationFn: (body: { name?: string; closes_at?: string | null }) =>
      unwrap(api().PATCH("/rounds/{id}", { params: { path: { id: round.id } }, body })),
    onSettled: (_data, _error, _body, _result, { client }) => refresh(client, round.competition_id),
  });

export const openRoundMutation = (round: RoundRef) =>
  mutationOptions({
    mutationFn: (closesAt: string | null) =>
      unwrap(api().POST("/rounds/{id}/open", { params: { path: { id: round.id } }, body: { closes_at: closesAt } })),
    onSettled: (_data, _error, _closesAt, _result, { client }) => refresh(client, round.competition_id),
  });

// Only the list is refreshed: the deleted round's page is still up, and asking for its voters again would get a 404.
export const deleteRoundMutation = (round: RoundRef) =>
  mutationOptions({
    mutationFn: () => unwrap(api().DELETE("/rounds/{id}", { params: { path: { id: round.id } } })),
    onSuccess: (_data, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: roundsQuery(round.competition_id).queryKey }),
  });

export const inviteJurorMutation = (round: RoundRef) =>
  mutationOptions({
    mutationFn: (juror: { name: string; email: string }) =>
      unwrap(api().POST("/voters", { body: { round_id: round.id, ...juror } })),
    onSettled: (_data, _error, _juror, _result, { client }) => refresh(client, round.competition_id),
  });

export const renewLinkMutation = (round: RoundRef) =>
  mutationOptions({
    mutationFn: (voterId: string) => unwrap(api().POST("/voters/{id}/token", { params: { path: { id: voterId } } })),
    onSettled: (_data, _error, _voterId, _result, { client }) => refresh(client, round.competition_id),
  });

export const revokeVoterMutation = (round: RoundRef) =>
  mutationOptions({
    mutationFn: (voterId: string) => unwrap(api().DELETE("/voters/{id}", { params: { path: { id: voterId } } })),
    onSettled: (_data, _error, _voterId, _result, { client }) => refresh(client, round.competition_id),
  });

export const jurorLink = (token: string) => `${window.location.origin}/judge/${token}`;
