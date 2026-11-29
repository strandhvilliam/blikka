import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, type BodyOf, type ResponseOf, unwrap, unwrapItems } from "./client.ts";
import { eventKey, refreshEvent } from "./competitions.ts";

export type Class = ResponseOf<"classes.list">["items"][number];

export const classesQuery = (competitionId: string) =>
  queryOptions({
    queryKey: [...eventKey(competitionId), "classes"],
    queryFn: () => unwrapItems(api().GET("/classes", { params: { query: { competition_id: competitionId } } })),
  });

const refresh = (client: QueryClient, competitionId: string) =>
  refreshEvent(client, competitionId, classesQuery(competitionId).queryKey);

export const createClassMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (body: Omit<BodyOf<"classes.create">, "competition_id">) =>
      unwrap(api().POST("/classes", { body: { competition_id: competitionId, ...body } })),
    onSuccess: (_data, _body, _result, { client }) => refresh(client, competitionId),
  });

export const updateClassMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: ({ id, ...body }: { id: string } & BodyOf<"classes.update">) =>
      unwrap(api().PATCH("/classes/{id}", { params: { path: { id } }, body })),
    onSuccess: (_data, _vars, _result, { client }) => refresh(client, competitionId),
  });

export const deleteClassMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (id: string) => unwrap(api().DELETE("/classes/{id}", { params: { path: { id } } })),
    onSuccess: (_data, _id, _result, { client }) => refresh(client, competitionId),
  });
