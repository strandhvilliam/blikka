import { IconCheck, IconCopy, IconExternalLink, IconX } from "@tabler/icons-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { toast } from "@ui-sdk/react/toast";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import type { MockRoomPhoto } from "./overviewMock.ts";

export function EventQrDialog({
  open,
  onOpenChange,
  title,
  eventName,
  subtitle,
  path,
  statusText,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  eventName: string;
  subtitle: string;
  path: string;
  statusText?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useBrowserValue(() => window.location.origin, "");
  const fullUrl = origin ? `${origin}${path}` : path;
  const displayUrl = origin ? `${origin.replace(/^https?:\/\//, "")}${path}` : path;

  useEffect(
    () => () => {
      if (copyTimer.current !== null) {
        clearTimeout(copyTimer.current);
      }
    },
    [],
  );

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      toast.success("Event link copied");

      if (copyTimer.current !== null) {
        clearTimeout(copyTimer.current);
      }

      copyTimer.current = setTimeout(() => {
        copyTimer.current = null;
        setCopied(false);
      }, 1500);
    } catch {
      toast.error("Couldn't copy the event link.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop className="bg-background/65! backdrop-blur-md" />
      <DialogContent className="grain-card m-auto! flex max-h-[calc(100dvh-2rem)]! w-[min(32rem,calc(100%-2rem))]! flex-col items-center gap-6 overflow-y-auto rounded-3xl! border-0! p-8 text-center shadow-(--grain-panel-shadow)! [corner-shape:squircle] sm:p-10">
        <DialogClose
          data-variant="ghost"
          aria-label="Close QR code"
          className="absolute top-4 end-4 size-9 rounded-full p-0 text-muted-foreground hover:text-foreground"
        >
          <IconX aria-hidden size={18} />
        </DialogClose>

        <div className="flex flex-col items-center gap-1.5">
          <span className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">{title}</span>
          <DialogTitle className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">{eventName}</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">{subtitle}</DialogDescription>
        </div>

        <div className="grid place-items-center rounded-2xl border border-black/10 bg-white p-5 shadow-sm">
          <QRCodeSVG
            value={fullUrl}
            size={280}
            marginSize={1}
            className="size-56 sm:size-72"
            title={`${eventName} QR code`}
          />
        </div>

        <div className="flex flex-col items-center gap-2">
          <p className="rounded-full bg-muted px-4 py-1.5 font-mono text-sm font-medium text-foreground sm:text-base">
            {displayUrl}
          </p>
          {statusText && <span className="font-mono text-xs text-muted-foreground">{statusText}</span>}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button className="h-9 px-4 text-sm" onClick={() => void copyLink()}>
            {copied ? <IconCheck aria-hidden size={15} /> : <IconCopy aria-hidden size={15} />}
            {copied ? "Copied" : "Copy link"}
          </Button>
          <Button
            data-variant="ghost"
            className="h-9 px-3 text-sm no-underline"
            render={<a href={path} target="_blank" rel="noreferrer" />}
          >
            Open page <IconExternalLink aria-hidden size={14} />
          </Button>
          <DialogClose data-variant="solid" className="h-9 px-4 text-sm">
            Done
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RoomPhotoDialog({ photo, onClose }: { photo: MockRoomPhoto | null; onClose: () => void }) {
  return (
    <Dialog open={photo !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogBackdrop className="bg-black/65 backdrop-blur-xs" />
      <DialogContent className="w-[min(44rem,calc(100%-2rem))] gap-4 p-5">
        {photo && (
          <>
            <DialogClose
              data-variant="ghost"
              aria-label="Close preview"
              className="absolute top-3 end-3 size-8 p-0 text-muted-foreground hover:text-foreground"
            >
              <IconX aria-hidden size={18} />
            </DialogClose>
            <div className="flex flex-col gap-0.5 pe-8">
              <DialogTitle className="text-base font-semibold">
                #{photo.reference} · {photo.participantName}
              </DialogTitle>
              <DialogDescription className="font-mono text-xs text-muted-foreground">
                {photo.camera} · {photo.settings} · {photo.timeAgo}
              </DialogDescription>
            </div>
            <div className="overflow-hidden rounded-xl bg-muted">
              <img
                src={photo.fullUrl}
                alt={`Photo by ${photo.participantName}`}
                className="max-h-[65dvh] w-full object-contain"
              />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
