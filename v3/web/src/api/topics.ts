import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, type BodyOf, type ResponseOf, unwrap, unwrapItems } from "./client.ts";
import { eventKey, refreshEvent } from "./competitions.ts";

export type Topic = ResponseOf<"topics.list">["items"][number];

export const topicsQuery = (competitionId: string) =>
  queryOptions({
    queryKey: [...eventKey(competitionId), "topics"],
    queryFn: () => unwrapItems(api().GET("/topics", { params: { query: { competition_id: competitionId } } })),
  });

const refresh = (client: QueryClient, competitionId: string) =>
  refreshEvent(client, competitionId, topicsQuery(competitionId).queryKey);

export const createTopicMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (name: string) => unwrap(api().POST("/topics", { body: { competition_id: competitionId, name } })),
    onSuccess: (_data, _name, _result, { client }) => refresh(client, competitionId),
  });

export const updateTopicMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: ({ id, ...body }: { id: string } & BodyOf<"topics.update">) =>
      unwrap(api().PATCH("/topics/{id}", { params: { path: { id } }, body })),
    onSettled: (_data, _error, _vars, _result, { client }) => refresh(client, competitionId),
  });

export const deleteTopicMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (id: string) => unwrap(api().DELETE("/topics/{id}", { params: { path: { id } } })),
    onSuccess: (_data, _id, _result, { client }) => refresh(client, competitionId),
  });
