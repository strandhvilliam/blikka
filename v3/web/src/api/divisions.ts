import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import type { operations, paths } from "@/api.gen.ts";
import { api, unwrap } from "./client.ts";

type DivisionCreate = NonNullable<paths["/divisions"]["post"]["requestBody"]>["content"]["application/json"];

type DivisionUpdate = NonNullable<paths["/divisions/{id}"]["patch"]["requestBody"]>["content"]["application/json"];

export const divisionsQuery = (competitionId: string) =>
  queryOptions({
    queryKey: ["divisions", { competitionId }],
    queryFn: () => unwrap(api().GET("/divisions", { params: { query: { competition_id: competitionId } } })),
  });

const refresh = (client: QueryClient, competitionId: string) =>
  client.invalidateQueries({ queryKey: divisionsQuery(competitionId).queryKey });

export const createDivisionMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (body: Omit<DivisionCreate, "competition_id">) =>
      unwrap(api().POST("/divisions", { body: { competition_id: competitionId, ...body } })),
    onSuccess: (_data, _body, _result, { client }) => refresh(client, competitionId),
  });

export const updateDivisionMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: ({ id, ...body }: { id: string } & DivisionUpdate) =>
      unwrap(api().PATCH("/divisions/{id}", { params: { path: { id } }, body })),
    onSuccess: (_data, _vars, _result, { client }) => refresh(client, competitionId),
  });

export const deleteDivisionMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (id: string) => unwrap(api().DELETE("/divisions/{id}", { params: { path: { id } } })),
    onSuccess: (_data, _id, _result, { client }) => refresh(client, competitionId),
  });

export type Division = operations["divisions.list"]["responses"][200]["content"]["application/json"][number];
