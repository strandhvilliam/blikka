import { IconArrowLeft, IconDots, IconListNumbers, IconPhotoOff } from "@tabler/icons-react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import {
  deleteParticipantMutation,
  participantKey,
  participantQuery,
  type Submission,
  submissionsQuery,
} from "@/api/participants.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { FormDialog } from "@/components/FormDialog.tsx";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { whileLive } from "@/lib/live.ts";
import { formatReference } from "@/lib/reference.ts";
import { useCompetition } from "@/lib/useCompetition.ts";
import { useNow } from "@/lib/useNow.ts";
import { useCan } from "@/lib/useOrganization.ts";
import { ChangeNumberForm } from "./ChangeNumber.tsx";
import { exifFor, type Viewing } from "./exif.ts";
import { EmptyCard, PhotoCard, PhotoView } from "./ParticipantPhotos.tsx";
import { ParticipantRail } from "./ParticipantRail.tsx";
import { fullName } from "@/lib/names.ts";

const route = getRouteApi("/dashboard/$organizationId/events/$competitionId/participants_/$participantId");

export function ParticipantPage() {
  const competition = useCompetition();
  const { participantId } = route.useParams();
  const refetchInterval = () => whileLive(competition);

  const { data: participant } = useSuspenseQuery({
    ...participantQuery(competition.id, participantId),
    refetchInterval,
  });

  const { data: submissions } = useSuspenseQuery({
    ...submissionsQuery(competition.id, participantId),
    refetchInterval,
  });

  const { data: allTopics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const inClass = classes.find((entry) => entry.id === participant.class_id);
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const division = divisions.find((entry) => entry.id === participant.division_id);
  const offset = inClass ? inClass.first_position - 1 : 0;
  const topics = inClass ? allTopics.slice(offset, offset + inClass.topic_count) : allTopics;
  const remove = useMutation(deleteParticipantMutation(competition.id));
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [changingNumber, setChangingNumber] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  // The photo in view outlives the dialog's open state, so it stays rendered while the dialog closes.
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const [viewOpen, setViewOpen] = useState(false);
  // shortcut: accepting a flag is kept in memory, until the Api has it.
  const [accepted, setAccepted] = useState<ReadonlyArray<number>>([]);
  const opensAt = competition.opens_at ? new Date(competition.opens_at) : null;
  const canWrite = useCan("participants:write");
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const submissionFor = new Map(submissions.map((submission) => [submission.topic_id, submission]));
  const now = useNow();
  const name = fullName(participant) || participant.email;
  const done = participant.topics.filter((status) => status === "done").length;
  const open = participant.topics.filter((status) => status === "open").length;
  // Someone who never registered has every topic past its window, but they didn't miss them.
  const missed = participant.registered_at ? participant.topics.filter((status) => status === "missed").length : 0;
  // The soonest deadline belongs to every open topic only when there is one, as in a sequence.
  const until = open === 1 && participant.open_until ? new Date(participant.open_until) : null;

  const openPhoto = (position: number, topicName: string, submission: Submission) => {
    setViewing({ position, name: topicName, submission });
    setViewOpen(true);
  };

  const issues = topics.flatMap((topic, index) => {
    const submission = submissionFor.get(topic.id);
    const exif = submission ? exifFor(submission) : null;

    // shortcut: the 15 MB limit is made up so some of the stand-in photos have something to flag, until events set rules.
    const text =
      exif && opensAt && exif.takenAt < opensAt
        ? "Taken before start"
        : exif && Number.parseFloat(exif.size) > 15
          ? `Over the 15 MB limit (${exif.size})`
          : null;

    const position = offset + index + 1;

    return submission && text && !accepted.includes(position)
      ? [{ position, topic: topic.name, text, submission }]
      : [];
  });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center gap-3">
        <Link
          to="/dashboard/$organizationId/events/$competitionId/participants"
          params={params}
          aria-label="Back to participants"
          className="-ms-2 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <IconArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="flex min-w-0 flex-1 items-baseline gap-3 text-[1.375rem] leading-7 font-semibold tracking-[-0.02em]">
          <span className="shrink-0 font-mono text-lg font-medium text-muted-foreground">
            {formatReference(competition, participant.reference)}
          </span>
          <span className="min-w-0 truncate">{name}</span>
        </h1>
        {canWrite && (
          <>
            <Menu>
              <MenuTrigger
                ref={menuTrigger}
                aria-label={`Actions for ${name}`}
                className="size-9 p-0 text-muted-foreground hover:text-foreground"
              >
                <IconDots aria-hidden />
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onSelect={() => setChangingNumber(true)}>Change number</MenuItem>
                <MenuItem destructive onSelect={() => setConfirming(true)}>
                  Remove participant
                </MenuItem>
              </MenuContent>
            </Menu>
            <FormDialog
              open={changingNumber}
              onOpenChange={setChangingNumber}
              title="Change number"
              description={`Give ${name} the number on their card or bib. New participants carry on from the highest number.`}
              finalFocus={() => menuTrigger.current}
            >
              <ChangeNumberForm
                participant={participant}
                format={competition}
                onDone={() => setChangingNumber(false)}
              />
            </FormDialog>
          </>
        )}
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label="Photos" className="flex flex-col gap-3">
          {/* Events run 8, 12 or 24 topics, so 2 and 4 columns always end on a full row. */}
          {topics.length === 0 ? (
            <Card>
              <EmptyState icon={IconListNumbers} title="No topics yet" description="Add topics to the event first." />
            </Card>
          ) : !participant.registered_at ? (
            <Card>
              <EmptyState
                icon={IconPhotoOff}
                title="Not registered yet"
                description="Their photos show here once they register and start uploading."
              />
            </Card>
          ) : (
            <ol className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4">
              {topics.map((topic, index) => {
                const position = offset + index + 1;
                const submission = submissionFor.get(topic.id);

                return (
                  <li key={topic.id} className="flex min-w-0">
                    {submission ? (
                      <PhotoCard
                        position={position}
                        name={topic.name}
                        submission={submission}
                        flag={issues.find((issue) => issue.position === position)?.text ?? null}
                        timeZone={competition.time_zone}
                        onOpen={() => openPhoto(position, topic.name, submission)}
                      />
                    ) : (
                      <EmptyCard
                        position={position}
                        name={topic.name}
                        status={participant.topics[index] ?? "locked"}
                        until={until}
                        now={now}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
        <ParticipantRail
          participant={participant}
          topics={topics}
          offset={offset}
          done={done}
          missed={missed}
          until={until}
          now={now}
          live={competitionStatus(competition, now) === "Live"}
          timeZone={competition.time_zone}
          competitionClass={inClass?.name ?? null}
          division={division?.name ?? null}
          cameras={[...new Set(submissions.map((submission) => exifFor(submission).camera))]}
          issues={issues}
          onAccept={(position) => setAccepted((list) => [...list, position])}
          onOpenPhoto={openPhoto}
        />
      </div>
      <PhotoView
        viewing={viewing}
        open={viewOpen}
        onOpenChange={setViewOpen}
        opensAt={opensAt}
        timeZone={competition.time_zone}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove ${name}?`}
        description="They're removed from the event and their submissions stop counting. They can register again with the same email."
        action="Remove participant"
        // Their own queries are dropped only once this page is gone: dropped sooner, it would ask for them again.
        onConfirm={async () => {
          await remove.mutateAsync(participant.id);
          await navigate({ to: "/dashboard/$organizationId/events/$competitionId/participants", params });
          queryClient.removeQueries({ queryKey: participantKey(competition.id, participant.id) });
        }}
        failure="Couldn't remove the participant. Try again."
        finalFocus={() => menuTrigger.current}
      />
    </div>
  );
}
