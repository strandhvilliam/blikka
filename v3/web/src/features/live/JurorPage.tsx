import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { ballotQuery, ballotsQuery } from "@/api/ballots.ts";
import { jurorCaller } from "@/api/caller.ts";
import { BallotView } from "./BallotView.tsx";

const route = getRouteApi("/judge/$token");

export function JurorPage() {
  const { token } = route.useParams();
  const caller = jurorCaller(token);
  const { data: ballots } = useQuery(ballotsQuery(caller));
  const ballot = ballots?.[0];
  const { data: detail } = useQuery({ ...ballotQuery(caller, ballot?.id ?? ""), enabled: !!ballot });

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-5xl flex-col gap-6 px-4 py-8 md:px-8">
      {ballots && !ballot && (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <h1 className="text-xl font-semibold">This link doesn't work</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            It may have been replaced or removed. Ask the organizer for a new link.
          </p>
        </div>
      )}
      {detail && <BallotView caller={caller} detail={detail} />}
    </main>
  );
}
