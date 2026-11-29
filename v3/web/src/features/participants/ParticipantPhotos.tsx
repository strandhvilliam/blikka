import { IconAlertTriangle, IconClock, IconLock, IconPhotoOff } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import type { Participant } from "@/api/participants.ts";
import { StatusPill } from "@/components/StatusPill.tsx";
import { position as padded } from "@/lib/format.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { exifFor, type Viewing } from "./exif.ts";
import { clock } from "@/lib/timeZone.ts";

function Caption({ position, name, children }: { position: number; name: string; children?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-baseline gap-2 text-sm">
      <span className="shrink-0 font-mono text-xs text-muted-foreground">{padded(position)}</span>
      <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
      {children}
    </span>
  );
}

export function PhotoCard({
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
          {exif.focal}mm · f/{exif.aperture} · {exif.shutter} · ISO {exif.iso}
        </span>
      </span>
    </button>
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

export function EmptyCard({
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

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="text-end">{children}</dd>
    </>
  );
}

// One photo at full size, with the rest of its EXIF.
export function PhotoView({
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
                  <span className="me-2 font-mono text-xs text-muted-foreground">{padded(viewing.position)}</span>
                  {viewing.name}
                </DialogTitle>
                <DialogDescription>Submitted {formatIn(viewing.submission.created_at, timeZone)}</DialogDescription>
              </div>
              {opensAt && exif.takenAt < opensAt && (
                <StatusPill tone="warning" className="self-start">
                  Taken before start
                </StatusPill>
              )}
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
                <Detail term="Taken">
                  <time dateTime={exif.takenAt.toISOString()} className="font-mono text-xs">
                    {formatIn(exif.takenAt, timeZone)}
                  </time>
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
