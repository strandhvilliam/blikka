import { useSuspenseQuery } from "@tanstack/react-query";
import { topicsQuery } from "@/api/topics.ts";
import { useCompetition } from "@/api/useCompetition.ts";
import { useCan } from "@/api/useOrganization.ts";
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

  if (competition.published_at) {
    return <PublishedOverview competition={competition} topics={topics} canWrite={canWrite} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <h1 className="sr-only">Overview</h1>
      <DraftOverview competition={competition} topics={topics} canWrite={canWrite} />
    </div>
  );
}
