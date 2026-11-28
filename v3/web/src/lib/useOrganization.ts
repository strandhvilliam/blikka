import { useSuspenseQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { organizationQuery, type Permission } from "@/api/organizations.ts";

// The organization in the URL. The route's beforeLoad has loaded it, so this never suspends on a first render, and
// it follows the cache: a rename shows everywhere without the router loading again.
export function useOrganization() {
  const { organizationId = "" } = useParams({ strict: false });

  return useSuspenseQuery(organizationQuery(organizationId)).data;
}

// Whether to show an action. The Api is what enforces it.
export function useCan(permission: Permission) {
  return useOrganization().permissions.includes(permission);
}
