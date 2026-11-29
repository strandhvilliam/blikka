import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, type ResponseOf, unwrap, unwrapItems } from "./client.ts";

export type Organization = ResponseOf<"organizations.get">;

export type Permission = Organization["permissions"][number];

// An organization's members, invitations and events are cached under its key.
export const organizationKey = (id: string) => ["organizations", id] as const;

export const organizationsQuery = queryOptions({
  queryKey: ["organizations", "list"],
  queryFn: () => unwrapItems(api().GET("/organizations")),
});

export const organizationQuery = (id: string) =>
  queryOptions({
    queryKey: [...organizationKey(id), "detail"],
    queryFn: () => unwrap(api().GET("/organizations/{id}", { params: { path: { id } } })),
  });

export const refreshOrganization = (client: QueryClient, id: string) =>
  Promise.all([
    client.invalidateQueries({ queryKey: organizationQuery(id).queryKey }),
    client.invalidateQueries({ queryKey: organizationsQuery.queryKey }),
  ]);

export const createOrganizationMutation = mutationOptions({
  mutationFn: (name: string) => unwrap(api().POST("/organizations", { body: { name } })),
  onSuccess: (_data, _name, _result, { client }) => client.invalidateQueries({ queryKey: organizationsQuery.queryKey }),
});

export const renameOrganizationMutation = (id: string) =>
  mutationOptions({
    mutationFn: (name: string) =>
      unwrap(api().PATCH("/organizations/{id}", { params: { path: { id } }, body: { name } })),
    onSuccess: (_data, _name, _result, { client }) => refreshOrganization(client, id),
  });

// The organization's own queries stay cached: dropped while its page is still up, the page would ask for them again
// and get a 404. The page drops them after it has navigated away.
export const deleteOrganizationMutation = (id: string) =>
  mutationOptions({
    mutationFn: () => unwrap(api().DELETE("/organizations/{id}", { params: { path: { id } } })),
    onSuccess: (_data, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: organizationsQuery.queryKey }),
  });
