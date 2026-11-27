import {
  IconAlertTriangle,
  IconArrowLeft,
  IconDots,
  IconClock,
  IconListNumbers,
  IconLock,
  IconPhotoOff,
} from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { classesQuery } from "@/api/classes.ts";
import { isApiError } from "@/api/client.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import {
  deleteParticipantMutation,
  type Participant,
  participantQuery,
  type Submission,
  submissionsQuery,
  updateParticipantMutation,
} from "@/api/participants.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { ParticipantRail } from "@/components/ParticipantRail.tsx";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { StatusPill } from "@/components/StatusPill.tsx";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { formatReference, parseReference, type ReferenceFormat } from "@/lib/reference.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { useNow } from "@/lib/useNow.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/participants_/$participantId")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(participantQuery(params.participantId)),
      context.queryClient.ensureQueryData(submissionsQuery(params.participantId)),
      context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(classesQuery(params.competitionId)),
      context.queryClient.ensureQueryData(divisionsQuery(params.competitionId)),
    ]),
  component: ParticipantDetail,
});

function ParticipantDetail() {
  const { competition, organization } = Route.useRouteContext();
  const { participantId } = Route.useParams();
  const refetchInterval = competitionStatus(competition) === "Live" ? 30_000 : false;
  const { data: participant } = useSuspenseQuery({ ...participantQuery(participantId), refetchInterval });
  const { data: submissions } = useSuspenseQuery({ ...submissionsQuery(participantId), refetchInterval });
  const { data: allTopics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const inClass = classes.find((entry) => entry.id === participant.class_id);
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const division = divisions.find((entry) => entry.id === participant.division_id);
  const offset = inClass ? inClass.first_position - 1 : 0;
  const topics = inClass ? allTopics.slice(offset, offset + inClass.topic_count) : allTopics;
  const remove = useMutation(deleteParticipantMutation(competition.id));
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
  const canWrite = organization.permissions.includes("participants:write");
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const submissionFor = new Map(submissions.map((submission) => [submission.topic_id, submission]));
  const now = useNow();
  const name = participant.name || participant.email;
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
            <ChangeNumber
              participant={participant}
              format={competition}
              name={name}
              open={changingNumber}
              onOpenChange={setChangingNumber}
              finalFocus={() => menuTrigger.current}
            />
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
            <ol className="grid grid-cols-2 gap-3 md:grid-cols-4">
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
          live={competitionStatus(competition) === "Live"}
          timeZone={competition.time_zone}
          competitionClass={inClass?.name ?? null}
          division={division?.name ?? null}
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
        onConfirm={() =>
          remove
            .mutateAsync(participant.id)
            .then(() => navigate({ to: "/dashboard/$organizationId/events/$competitionId/participants", params }))
        }
        failure="Couldn't remove the participant. Try again."
        finalFocus={() => menuTrigger.current}
      />
    </div>
  );
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="text-end">{children}</dd>
    </>
  );
}

function Time({ at, timeZone }: { at: string; timeZone: string }) {
  return (
    <time dateTime={at} className="font-mono text-xs">
      {formatIn(new Date(at), timeZone)}
    </time>
  );
}

function ChangeNumber({
  participant,
  format,
  name,
  open,
  onOpenChange,
  finalFocus,
}: {
  participant: Participant;
  format: ReferenceFormat;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: () => HTMLElement | null;
}) {
  const prefix = format.reference_prefix;
  const update = useMutation(updateParticipantMutation(participant.competition_id, participant.id));
  const [text, setText] = useState(String(participant.reference));
  const reference = parseReference(prefix, text);
  const tried = update.variables?.reference;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);

        if (!next) {
          setText(String(participant.reference));
          update.reset();
        }
      }}
    >
      <DialogBackdrop />
      <DialogContent finalFocus={finalFocus}>
        <DialogTitle>Change number</DialogTitle>
        <DialogDescription>
          Give {name} the number on their card or bib. New participants carry on from the highest number.
        </DialogDescription>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();

            if (reference !== null) {
              update.mutate({ reference }, { onSuccess: () => onOpenChange(false) });
            }
          }}
        >
          <Field invalid={update.isError || (text !== "" && reference === null) ? true : undefined}>
            <FieldLabel>Participant number</FieldLabel>
            <ReferenceInput
              autoFocus
              prefix={prefix}
              value={text}
              onChange={(value) => {
                setText(value);

                if (update.isError) {
                  update.reset();
                }
              }}
            />
            {update.isError ? (
              <FieldError>
                {isApiError(update.error, "ReferenceTaken") && tried !== undefined
                  ? `Another participant has ${formatReference(format, tried)}.`
                  : "Couldn't change the number. Try again."}
              </FieldError>
            ) : text !== "" && reference === null ? (
              <FieldError>Numbers start at 1.</FieldError>
            ) : null}
          </Field>
          <Button
            type="submit"
            data-variant="solid"
            className="self-end"
            disabled={update.isPending || reference === null || reference === participant.reference}
          >
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const timeLeft = (until: Date, now: Date) => {
  const minutes = Math.max(0, Math.ceil((until.getTime() - now.getTime()) / 60_000));

  return minutes < 60 ? `${minutes} min left` : `${Math.floor(minutes / 60)} h ${minutes % 60} min left`;
};

// Where a topic has no photo, the frame says why, in the colors the topic bar on the list uses.
const empty = {
  open: { label: "Open", icon: IconClock, className: "border-blue-hour/50 bg-blue-hour/6 text-blue-hour-ink" },
  locked: { label: "Not open yet", icon: IconLock, className: "border-border text-muted-foreground" },
  missed: { label: "Missed", icon: IconPhotoOff, className: "border-burn/40 bg-burn/6 text-burn" },
  done: { label: "No photo", icon: IconPhotoOff, className: "border-border text-muted-foreground" },
};

const clock = (at: Date | string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, timeStyle: "short" }).format(new Date(at));

const pick = <T,>(items: ReadonlyArray<T>, seed: number): T =>
  // SAFETY: the index is the seed modulo the length, and every list passed here is non-empty.
  items[seed % items.length] as T;

// shortcut: EXIF made up from the submission id stands in for the real thing, until uploads read it from the file
function exifFor(submission: Submission) {
  const seed = [...submission.id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 7);

  return {
    camera: pick(["Fujifilm X-T5", "Sony A7 IV", "Canon EOS R6", "iPhone 15 Pro", "Nikon Z6 II", "Ricoh GR III"], seed),
    focal: pick([23, 24, 28, 35, 50, 85], seed >>> 3),
    aperture: pick(["1.8", "2", "2.8", "4", "5.6", "8"], seed >>> 6),
    shutter: pick(["1/30", "1/60", "1/125", "1/250", "1/500", "1/1000"], seed >>> 9),
    iso: pick([100, 200, 400, 800, 1600, 3200], seed >>> 12),
    takenAt: new Date(new Date(submission.created_at).getTime() - (((seed >>> 15) % 40) + 2) * 60_000),
    size: `${(6 + ((seed >>> 18) % 140) / 10).toFixed(1)} MB`,
  };
}

type Viewing = { position: number; name: string; submission: Submission };

function Caption({ position, name, children }: { position: number; name: string; children?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-baseline gap-2 text-sm">
      <span className="shrink-0 font-mono text-xs text-muted-foreground">{String(position).padStart(2, "0")}</span>
      <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
      {children}
    </span>
  );
}

function PhotoCard({
  position,
  name,
  submission,
  flag,
  timeZone,
  onOpen,
}: Viewing & { flag: string | null; timeZone: string; onOpen: () => void }) {
  const exif = exifFor(submission);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full min-w-0 cursor-pointer flex-col gap-2 rounded-lg text-start transition-[scale] duration-150 ease-out focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-ring)] active:scale-[0.98]"
    >
      <span className="relative block aspect-[4/3] overflow-hidden rounded-lg bg-muted">
        {/* shortcut: a seeded stock photo stands in for the upload, until submissions carry an image key */}
        <img
          src={`https://picsum.photos/seed/${submission.id}/800/600`}
          alt={name}
          loading="lazy"
          decoding="async"
          className="size-full object-cover transition-opacity duration-150 ease-out group-hover:opacity-90"
        />
        {flag && (
          <span
            title={flag}
            className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-golden-hour text-white shadow-sm"
          >
            <IconAlertTriangle aria-hidden size={13} stroke={2.5} />
            <span className="sr-only">{flag}</span>
          </span>
        )}
      </span>
      <span className="flex flex-col gap-0.5">
        <Caption position={position} name={name}>
          <time dateTime={submission.created_at} className="shrink-0 font-mono text-xs text-muted-foreground">
            {clock(submission.created_at, timeZone)}
          </time>
        </Caption>
        <span className="truncate text-xs text-muted-foreground">
          {exif.camera} · {exif.focal}mm
        </span>
      </span>
    </button>
  );
}

function EmptyCard({
  position,
  name,
  status,
  until,
  now,
}: {
  position: number;
  name: string;
  status: Participant["topics"][number];
  until: Date | null;
  now: Date;
}) {
  const frame = empty[status];

  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <div
        className={`flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed text-xs font-medium ${frame.className}`}
      >
        <frame.icon aria-hidden size={18} stroke={1.75} />
        {frame.label}
        {status === "open" && until && until > now && (
          <span className="font-normal text-muted-foreground">{timeLeft(until, now)}</span>
        )}
      </div>
      <Caption position={position} name={name} />
    </div>
  );
}

function PhotoView({
  viewing,
  open,
  onOpenChange,
  opensAt,
  timeZone,
}: {
  viewing: Viewing | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opensAt: Date | null;
  timeZone: string;
}) {
  const exif = viewing ? exifFor(viewing.submission) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop />
      <DialogContent className="w-[min(64rem,calc(100%-2rem))]">
        {viewing && exif && (
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_17rem]">
            <img
              src={`https://picsum.photos/seed/${viewing.submission.id}/1600/1200`}
              alt={viewing.name}
              className="max-h-[70dvh] w-full rounded-lg bg-muted object-contain"
            />
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <DialogTitle>
                  <span className="me-2 font-mono text-xs text-muted-foreground">
                    {String(viewing.position).padStart(2, "0")}
                  </span>
                  {viewing.name}
                </DialogTitle>
                <DialogDescription>
                  Submitted {formatIn(new Date(viewing.submission.created_at), timeZone)}
                </DialogDescription>
              </div>
              {opensAt && exif.takenAt < opensAt && (
                <StatusPill tone="warning" className="self-start">
                  Taken before start
                </StatusPill>
              )}
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
                <Detail term="Taken">
                  <Time at={exif.takenAt.toISOString()} timeZone={timeZone} />
                </Detail>
                <Detail term="Camera">{exif.camera}</Detail>
                <Detail term="Focal length">{exif.focal}mm</Detail>
                <Detail term="Aperture">f/{exif.aperture}</Detail>
                <Detail term="Shutter">{exif.shutter} s</Detail>
                <Detail term="ISO">{exif.iso}</Detail>
                <Detail term="File">JPEG · {exif.size}</Detail>
              </dl>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
