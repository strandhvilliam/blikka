import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import type { operations } from "@/api.gen.ts";
import { api, type BodyOf, type ResponseOf, unwrap, unwrapItems } from "./client.ts";
import { eventKey, refreshEvent } from "./competitions.ts";

type ListQuery = operations["participants.list"]["parameters"]["query"];

export type ParticipantList = ResponseOf<"participants.list">;

export type Participant = ParticipantList["items"][number];

export type ParticipantStatus = Participant["status"];

export type ParticipantSorting = NonNullable<ListQuery["sorting"]>;

export type ParticipantSearch = Omit<ListQuery, "competition_id" | "page" | "limit"> & { page?: number };

export type Submission = ResponseOf<"submissions.list">["items"][number];

export const PAGE_SIZE = 50;

// Every page of the list, and every participant's own page, is cached under this key.
const participantsKey = (competitionId: string) => [...eventKey(competitionId), "participants"] as const;

export const participantsQuery = (competitionId: string, search: ParticipantSearch = {}) =>
  queryOptions({
    queryKey: [...participantsKey(competitionId), "list", search],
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

export const participantKey = (competitionId: string, id: string) => [...participantsKey(competitionId), id] as const;

export const participantQuery = (competitionId: string, id: string) =>
  queryOptions({
    queryKey: [...participantKey(competitionId, id), "detail"],
    queryFn: () => unwrap(api().GET("/participants/{id}", { params: { path: { id } } })),
  });

export const submissionsQuery = (competitionId: string, participantId: string) =>
  queryOptions({
    queryKey: [...participantKey(competitionId, participantId), "submissions"],
    queryFn: () => unwrapItems(api().GET("/submissions", { params: { query: { participant_id: participantId } } })),
  });

const refresh = (client: QueryClient, competitionId: string) =>
  refreshEvent(client, competitionId, participantsKey(competitionId));

export const createParticipantMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (body: Omit<BodyOf<"participants.create">, "competition_id">) =>
      unwrap(api().POST("/participants", { body: { ...body, competition_id: competitionId } })),
    onSuccess: (_data, _body, _result, { client }) => refresh(client, competitionId),
  });

export const updateParticipantMutation = (competitionId: string, id: string) =>
  mutationOptions({
    mutationFn: (body: { reference: number }) =>
      unwrap(api().PATCH("/participants/{id}", { params: { path: { id } }, body })),
    onSuccess: (_data, _body, _result, { client }) => refresh(client, competitionId),
  });

// The participant's own queries stay cached: dropped while their page is still up, the page would ask for them
// again and get a 404. The page drops them after it has navigated away.
export const deleteParticipantMutation = (competitionId: string) =>
  mutationOptions({
    mutationFn: (id: string) => unwrap(api().DELETE("/participants/{id}", { params: { path: { id } } })),
    onSuccess: (_data, _id, _result, { client }) =>
      refreshEvent(client, competitionId, [...participantsKey(competitionId), "list"]),
  });
