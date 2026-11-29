import { useSuspenseQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { organizationQuery, type Permission } from "./organizations.ts";

export function useOrganization() {
  const { organizationId = "" } = useParams({ strict: false });

  return useSuspenseQuery(organizationQuery(organizationId)).data;
}

export function useCan(permission: Permission) {
  return useOrganization().permissions.includes(permission);
}
