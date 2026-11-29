import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { api, ApiError, unwrap, unwrapItems } from "./client.ts";
import { organizationKey, organizationsQuery, refreshOrganization } from "./organizations.ts";

export const membersQuery = (organizationId: string) =>
  queryOptions({
    queryKey: [...organizationKey(organizationId), "members"],
    queryFn: () => unwrapItems(api().GET("/members", { params: { query: { organization_id: organizationId } } })),
  });

export const transferOwnershipMutation = (organizationId: string) =>
  mutationOptions({
    mutationFn: (memberId: string) =>
      unwrap(
        api().POST("/organizations/{id}/transfer-ownership", {
          params: { path: { id: organizationId } },
          body: { member_id: memberId },
        }),
      ),
    // The caller's own role and permissions changed with it.
    onSuccess: (_data, _memberId, _result, { client }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: membersQuery(organizationId).queryKey }),
        refreshOrganization(client, organizationId),
      ]),
  });

export const removeMemberMutation = (organizationId: string) =>
  mutationOptions({
    mutationFn: (memberId: string) => removeMember(memberId),
    onSuccess: (_data, _memberId, _result, { client }) =>
      client.invalidateQueries({ queryKey: membersQuery(organizationId).queryKey }),
  });

// The organization's own queries stay cached until the page that left it has navigated away.
export const leaveOrganizationMutation = () =>
  mutationOptions({
    mutationFn: (memberId: string) => removeMember(memberId),
    onSuccess: (_data, _memberId, _result, { client }) =>
      client.invalidateQueries({ queryKey: organizationsQuery.queryKey }),
  });

async function removeMember(memberId: string) {
  const { response } = await api().DELETE("/members/{id}", {
    params: { path: { id: memberId } },
  });

  if (!response.ok && response.status !== 404) {
    throw new ApiError(response);
  }
}
