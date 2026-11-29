import { IconArrowLeft } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link, getRouteApi } from "@tanstack/react-router";
import { ballotQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { m } from "@/paraglide/messages.js";
import { BallotView } from "./BallotView.tsx";

const route = getRouteApi("/e/$slug/vote/$ballotId");

export function VotePage() {
  const competition = route.useLoaderData();
  const { slug, ballotId } = route.useParams();
  const caller = guestCaller(competition.id);
  const { data: detail, isPending } = useQuery(ballotQuery(caller, ballotId));

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-5xl flex-col gap-6 px-4 py-8 md:px-8">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/e/$slug"
          params={{ slug }}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground no-underline hover:text-foreground"
        >
          <IconArrowLeft aria-hidden className="size-4" />
          {competition.name}
        </Link>
        <LanguageSelect />
      </div>
      {detail && <BallotView caller={caller} detail={detail} />}
      {!isPending && !detail && <p className="text-sm text-muted-foreground">{m.vote_not_open()}</p>}
    </main>
  );
}
