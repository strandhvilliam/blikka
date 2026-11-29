import { useSuspenseQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { competitionQuery } from "./competitions.ts";

export function useCompetition() {
  const { competitionId = "" } = useParams({ strict: false });

  return useSuspenseQuery(competitionQuery(competitionId)).data;
}
