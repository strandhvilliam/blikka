import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { api, ApiError, unwrap } from "./client.ts";
import { organizationKey, organizationsQuery, refreshOrganization } from "./organizations.ts";

export const membersQuery = (organizationId: string) =>
  queryOptions({
    queryKey: [...organizationKey(organizationId), "members"],
    queryFn: () => unwrap(api().GET("/members", { params: { query: { organization_id: organizationId } } })),
  });

export const transferOwnershipMutation = (organizationId: string) =>
  mutationOptions({
    mutationFn: (userId: string) =>
      unwrap(
        api().PATCH("/members/{user_id}", {
          params: { path: { user_id: userId }, query: { organization_id: organizationId } },
          body: { role: "owner" },
        }),
      ),
    // The caller's own role and permissions changed with it.
    onSuccess: (_data, _userId, _result, { client }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: membersQuery(organizationId).queryKey }),
        refreshOrganization(client, organizationId),
      ]),
  });

export const removeMemberMutation = (organizationId: string) =>
  mutationOptions({
    mutationFn: (userId: string) => removeMember(organizationId, userId),
    onSuccess: (_data, _userId, _result, { client }) =>
      client.invalidateQueries({ queryKey: membersQuery(organizationId).queryKey }),
  });

// The organization's own queries stay cached until the page that left it has navigated away.
export const leaveOrganizationMutation = (organizationId: string) =>
  mutationOptions({
    mutationFn: (userId: string) => removeMember(organizationId, userId),
    onSuccess: (_data, _userId, _result, { client }) =>
      client.invalidateQueries({ queryKey: organizationsQuery.queryKey }),
  });

async function removeMember(organizationId: string, userId: string) {
  const { response } = await api().DELETE("/members/{user_id}", {
    params: { path: { user_id: userId }, query: { organization_id: organizationId } },
  });

  if (!response.ok && response.status !== 404) {
    throw new ApiError(response);
  }
}
