import { useSuspenseQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { competitionQuery } from "@/api/competitions.ts";

// The event in the URL. The route's beforeLoad has loaded it, so this never suspends on a first render, and it
// follows the cache: a saved setting shows everywhere without the router loading again.
export function useCompetition() {
  const { competitionId = "" } = useParams({ strict: false });

  return useSuspenseQuery(competitionQuery(competitionId)).data;
}
