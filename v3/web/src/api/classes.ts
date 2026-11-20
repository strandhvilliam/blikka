import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import type { operations, paths } from "@/api.gen.ts";
import { api, unwrap } from "./client.ts";

type ClassCreate = NonNullable<paths["/classes"]["post"]["requestBody"]>["content"]["application/json"];

type ClassUpdate = NonNullable<paths["/classes/{id}"]["patch"]["requestBody"]>["content"]["application/json"];

export const classesQuery = (competitionId: string) =>
  queryOptions({
    queryKey: ["classes", { competitionId }],
    queryFn: () => unwrap(api().GET("/classes", { params: { query: { competition_id: competitionId } } })),
  });

const refresh = (client: QueryClient, competitionId: string) =>
  client.invalidateQueries({ queryKey: classesQuery(competitionId).queryKey });

export const createClassMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (body: Omit<ClassCreate, "competition_id">) =>
      unwrap(api().POST("/classes", { body: { competition_id: competitionId, ...body } })),
    onSuccess: (_data, _body, _result, { client }) => refresh(client, competitionId),
  });

export const updateClassMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: ({ id, ...body }: { id: string } & ClassUpdate) =>
      unwrap(api().PATCH("/classes/{id}", { params: { path: { id } }, body })),
    onSuccess: (_data, _vars, _result, { client }) => refresh(client, competitionId),
  });

export const deleteClassMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (id: string) => unwrap(api().DELETE("/classes/{id}", { params: { path: { id } } })),
    onSuccess: (_data, _id, _result, { client }) => refresh(client, competitionId),
  });

export type Class = operations["classes.list"]["responses"][200]["content"]["application/json"][number];
