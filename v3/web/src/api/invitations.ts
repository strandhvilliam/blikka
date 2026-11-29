import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, type ResponseOf, unwrap, unwrapItems } from "./client.ts";
import { membersQuery } from "./members.ts";
import { organizationKey, organizationsQuery } from "./organizations.ts";

export type ReceivedInvitations = ResponseOf<"invitations.received">["items"];

export type Invitation = ResponseOf<"invitations.list">["items"][number];

export const invitationsQuery = (organizationId: string) =>
  queryOptions({
    queryKey: [...organizationKey(organizationId), "invitations"],
    queryFn: () => unwrapItems(api().GET("/invitations", { params: { query: { organization_id: organizationId } } })),
  });

export const receivedInvitationsQuery = queryOptions({
  queryKey: ["invitations", "received"],
  queryFn: () => unwrapItems(api().GET("/invitations/received")),
});

export const invitedBy = ({ invited_by: { name, email } }: ReceivedInvitations[number]) =>
  `Invited by ${name ? `${name} (${email})` : email}`;

export const createInvitationMutation = (organizationId: string) =>
  mutationOptions({
    mutationFn: (email: string) =>
      unwrap(api().POST("/invitations", { body: { organization_id: organizationId, email } })),
    onSettled: (_data, _error, _email, _result, { client }) => refetchMembership(client, organizationId),
  });

export const revokeInvitationMutation = (organizationId: string) =>
  mutationOptions({
    mutationFn: (id: string) => unwrap(api().DELETE("/invitations/{id}", { params: { path: { id } } })),
    onSettled: (_data, _error, _id, _result, { client }) => refetchMembership(client, organizationId),
  });

const refetchMembership = (client: QueryClient, organizationId: string) =>
  Promise.all([
    client.invalidateQueries({ queryKey: invitationsQuery(organizationId).queryKey }),
    client.invalidateQueries({ queryKey: membersQuery(organizationId).queryKey }),
  ]);

export const acceptInvitationMutation = mutationOptions({
  mutationFn: (id: string) => unwrap(api().POST("/invitations/{id}/accept", { params: { path: { id } } })),
  onSuccess: (_data, _id, _result, { client }) => client.invalidateQueries({ queryKey: organizationsQuery.queryKey }),
  onSettled: (_data, _error, _id, _result, { client }) =>
    client.invalidateQueries({ queryKey: receivedInvitationsQuery.queryKey }),
});
