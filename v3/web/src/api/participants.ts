import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { operations } from "@/api.gen.ts";
import { api, unwrap } from "./client.ts";
import { topicsQuery } from "./topics.ts";

type ListQuery = operations["participants.list"]["parameters"]["query"];

export const PAGE_SIZE = 50;

export type ParticipantSearch = Omit<ListQuery, "competition_id" | "page" | "limit"> & { page?: number };

// Every key starts with the event, so invalidating participantsQuery(competitionId) refreshes every page of it.
export const participantsQuery = (competitionId: string, search: ParticipantSearch = {}) =>
  queryOptions({
    queryKey: ["participants", { competitionId, ...search }],
    queryFn: () =>
      unwrap(
        api().GET("/participants", {
          params: {
            query: {
              ...search,
              competition_id: competitionId,
              page: search.page === undefined ? undefined : String(search.page),
              limit: String(PAGE_SIZE),
            },
          },
        }),
      ),
  });

export const participantQuery = (id: string) =>
  queryOptions({
    queryKey: ["participant", id],
    queryFn: () => unwrap(api().GET("/participants/{id}", { params: { path: { id } } })),
  });

export const submissionsQuery = (participantId: string) =>
  queryOptions({
    queryKey: ["submissions", { participantId }],
    queryFn: () => unwrap(api().GET("/submissions", { params: { query: { participant_id: participantId } } })),
  });

export type ParticipantCreate = operations["participants.create"]["requestBody"]["content"]["application/json"];

export const createParticipantMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (body: Omit<ParticipantCreate, "competition_id">) =>
      unwrap(api().POST("/participants", { body: { ...body, competition_id: competitionId } })),
    onSuccess: (_data, _body, _result, { client }) =>
      client.invalidateQueries({ queryKey: participantsQuery(competitionId).queryKey }),
  });

export const updateParticipantMutation = (competitionId: string, id: string) =>
  mutationOptions({
    mutationFn: (body: { reference: number }) =>
      unwrap(api().PATCH("/participants/{id}", { params: { path: { id } }, body })),
    onSuccess: (_data, _body, _result, { client }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: participantQuery(id).queryKey }),
        client.invalidateQueries({ queryKey: participantsQuery(competitionId).queryKey }),
      ]),
  });

export const deleteParticipantMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (id: string) => unwrap(api().DELETE("/participants/{id}", { params: { path: { id } } })),
    onSuccess: (_data, id, _result, { client }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: participantsQuery(competitionId).queryKey }),
        client.invalidateQueries({ queryKey: topicsQuery(competitionId).queryKey }),
        client.invalidateQueries({ queryKey: participantQuery(id).queryKey, refetchType: "none" }),
      ]),
  });

export type ParticipantList = operations["participants.list"]["responses"][200]["content"]["application/json"];

export type Participant = ParticipantList["items"][number];

export type ParticipantStatus = Participant["status"];

export type ParticipantSorting = NonNullable<ListQuery["sorting"]>;

export type Submission = operations["submissions.list"]["responses"][200]["content"]["application/json"][number];
