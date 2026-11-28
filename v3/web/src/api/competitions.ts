import { mutationOptions, queryOptions, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { api, type BodyOf, type ResponseOf, unwrap } from "./client.ts";

export type Competition = ResponseOf<"competitions.get">;

export type CompetitionUpdate = BodyOf<"competitions.update">;

export type CompetitionCreate = BodyOf<"competitions.create">;

// Everything in an event is cached under the event's key: its topics, classes, divisions, participants and rounds.
export const eventKey = (id: string) => ["competitions", id] as const;

// After a change inside an event: what the page is showing (own) is fetched again now, and the rest of the event is
// marked old, so a page opened later doesn't show what the change made wrong, such as a class's participant count.
export const refreshEvent = (client: QueryClient, id: string, own: QueryKey) =>
  Promise.all([
    client.invalidateQueries({ queryKey: eventKey(id), refetchType: "none" }),
    client.invalidateQueries({ queryKey: own }),
  ]);

export const competitionsQuery = (organizationId: string) =>
  queryOptions({
    queryKey: ["organizations", organizationId, "competitions"],
    queryFn: () => unwrap(api().GET("/competitions", { params: { query: { organization_id: organizationId } } })),
  });

export const competitionQuery = (id: string) =>
  queryOptions({
    queryKey: [...eventKey(id), "detail"],
    queryFn: () => unwrap(api().GET("/competitions/{id}", { params: { path: { id } } })),
  });

export const updateCompetitionMutation = (id: string) =>
  mutationOptions({
    mutationFn: (body: CompetitionUpdate) =>
      unwrap(api().PATCH("/competitions/{id}", { params: { path: { id } }, body })),
    onSuccess: (competition, _body, _result, { client }) => {
      client.setQueryData(competitionQuery(id).queryKey, competition);

      return Promise.all([
        client.invalidateQueries({ queryKey: eventKey(id), refetchType: "none" }),
        client.invalidateQueries({ queryKey: competitionsQuery(competition.organization_id).queryKey }),
      ]);
    },
  });

// The event's own queries stay cached: dropped while its page is still up, the page would ask for them again and
// get a 404. The page drops them after it has navigated away.
export const deleteCompetitionMutation = (competition: { id: string; organization_id: string }) =>
  mutationOptions({
    mutationFn: () => unwrap(api().DELETE("/competitions/{id}", { params: { path: { id: competition.id } } })),
    onSuccess: (_data, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: competitionsQuery(competition.organization_id).queryKey }),
  });

export const createCompetitionMutation = (organizationId: string) =>
  mutationOptions({
    mutationFn: (body: Omit<CompetitionCreate, "organization_id">) =>
      unwrap(api().POST("/competitions", { body: { ...body, organization_id: organizationId } })),
    onSuccess: (_data, _body, _result, { client }) =>
      client.invalidateQueries({ queryKey: competitionsQuery(organizationId).queryKey }),
  });
