import { IconArrowLeft } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { ballotQuery, ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { useNow } from "@/lib/useNow.ts";
import { m } from "@/paraglide/messages.js";
import { nextOpenBallot } from "./BallotFinished.logic.ts";
import { BallotView } from "./BallotView.tsx";

const route = getRouteApi("/e/$slug/vote/$ballotId");

export function VotePage() {
  const competition = route.useLoaderData();
  const { slug, ballotId } = route.useParams();
  const navigate = useNavigate();
  const caller = guestCaller(competition.id);
  const now = useNow();
  const { data: detail, isPending } = useQuery(ballotQuery(caller, ballotId));
  const { data: ballots } = useQuery(ballotsQuery(caller, competition.id));
  const nextBallot = detail && ballots ? nextOpenBallot(ballots, detail.ballot.id, now) : null;

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-[90rem] flex-col gap-3.5 px-4 py-4 lg:h-dvh lg:overflow-hidden lg:px-6">
      <div className="flex shrink-0 items-center justify-between gap-4">
        <Link
          to="/e/$slug"
          params={{ slug }}
          className="flex w-fit items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-sm font-medium text-foreground no-underline ring-1 ring-foreground/[0.06] transition-[scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-card/80"
        >
          <IconArrowLeft aria-hidden className="size-4 text-muted-foreground" />
          {competition.name}
        </Link>
        <LanguageSelect />
      </div>
      {detail && (
        <BallotView
          key={detail.ballot.id}
          caller={caller}
          detail={detail}
          showNotes={false}
          onBack={() => void navigate({ to: "/e/$slug/live", params: { slug } })}
          nextBallot={nextBallot}
          onNextBallot={(next) => void navigate({ to: "/e/$slug/vote/$ballotId", params: { slug, ballotId: next.id } })}
          onOpenPortal={() => void navigate({ to: "/portal/$slug", params: { slug } })}
        />
      )}
      {!isPending && !detail && (
        <div className="relative mx-auto my-auto flex w-full max-w-md flex-col items-center gap-2 px-6 py-10 text-center">
          <span aria-hidden className="absolute top-0 left-0 size-3.5 border-t border-l border-foreground/20" />
          <span aria-hidden className="absolute top-0 right-0 size-3.5 border-t border-r border-foreground/20" />
          <span aria-hidden className="absolute bottom-0 left-0 size-3.5 border-b border-l border-foreground/20" />
          <span aria-hidden className="absolute right-0 bottom-0 size-3.5 border-r border-b border-foreground/20" />
          <p className="text-sm text-balance text-muted-foreground">{m.vote_not_open()}</p>
        </div>
      )}
    </main>
  );
}
