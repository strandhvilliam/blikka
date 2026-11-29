import { useSuspenseQuery } from "@tanstack/react-query";
import { topicsQuery } from "@/api/topics.ts";
import { useCompetition } from "@/api/useCompetition.ts";
import { useCan } from "@/api/useOrganization.ts";
import { PageHeader } from "@/components/PageHeader.tsx";
import { whileLive } from "@/lib/live.ts";
import { DraftOverview } from "./DraftOverview.tsx";
import { PublishedOverview } from "./PublishedOverview.tsx";

export function OverviewPage() {
  const competition = useCompetition();
  const canWrite = useCan("competitions:write");

  const { data: topics } = useSuspenseQuery({
    ...topicsQuery(competition.id),
    refetchInterval: () => whileLive(competition),
  });

  return (
    <>
      <PageHeader title="Overview" />
      {competition.published_at ? (
        <PublishedOverview competition={competition} topics={topics} />
      ) : (
        <DraftOverview competition={competition} topics={topics} canWrite={canWrite} />
      )}
    </>
  );
}
