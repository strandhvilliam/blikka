import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, type BodyOf, type ResponseOf, unwrap, unwrapItems } from "./client.ts";
import { eventKey, refreshEvent } from "./competitions.ts";

export type Division = ResponseOf<"divisions.list">["items"][number];

export const divisionsQuery = (competitionId: string) =>
  queryOptions({
    queryKey: [...eventKey(competitionId), "divisions"],
    queryFn: () => unwrapItems(api().GET("/divisions", { params: { query: { competition_id: competitionId } } })),
  });

const refresh = (client: QueryClient, competitionId: string) =>
  refreshEvent(client, competitionId, divisionsQuery(competitionId).queryKey);

export const createDivisionMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (body: Omit<BodyOf<"divisions.create">, "competition_id">) =>
      unwrap(api().POST("/divisions", { body: { competition_id: competitionId, ...body } })),
    onSuccess: (_data, _body, _result, { client }) => refresh(client, competitionId),
  });

export const updateDivisionMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: ({ id, ...body }: { id: string } & BodyOf<"divisions.update">) =>
      unwrap(api().PATCH("/divisions/{id}", { params: { path: { id } }, body })),
    onSuccess: (_data, _vars, _result, { client }) => refresh(client, competitionId),
  });

export const deleteDivisionMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (id: string) => unwrap(api().DELETE("/divisions/{id}", { params: { path: { id } } })),
    onSuccess: (_data, _id, _result, { client }) => refresh(client, competitionId),
  });
