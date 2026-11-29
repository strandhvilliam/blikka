import { IconCheck, IconCopy, IconExternalLink, IconQrcode, IconX } from "@tabler/icons-react";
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
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { toast } from "@ui-sdk/react/toast";
import type { Competition } from "@/api/competitions.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";

const iconButton = "size-8 p-0 text-muted-foreground hover:text-foreground";

export function EventLinks({ competition }: { competition: Competition }) {
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const path = `/e/${competition.slug}`;
  const origin = useBrowserValue(() => window.location.origin, "");

  useEffect(
    () => () => {
      if (resetTimer.current !== null) {
        clearTimeout(resetTimer.current);
      }
    },
    [],
  );

  if (!competition.published_at) {
    return null;
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + path);
      setCopied(true);
      toast.success("Event link copied");

      if (resetTimer.current !== null) {
        clearTimeout(resetTimer.current);
      }

      resetTimer.current = setTimeout(() => {
        resetTimer.current = null;
        setCopied(false);
      }, 1500);
    } catch {
      toast.error("Couldn't copy the event link.");
    }
  };

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        data-variant="ghost"
        className="h-8 no-underline max-sm:hidden"
        render={<a href={path} target="_blank" rel="noreferrer" />}
      >
        Event page
        <IconExternalLink aria-hidden className="text-muted-foreground" />
      </Button>
      <Button
        data-variant="ghost"
        aria-label="Copy event link"
        title="Copy event link"
        className={iconButton}
        onClick={() => void copyLink()}
      >
        {copied ? <IconCheck aria-hidden /> : <IconCopy aria-hidden />}
      </Button>
      <Dialog>
        <DialogTrigger data-variant="ghost" aria-label="Event QR code" title="Event QR code" className={iconButton}>
          <IconQrcode aria-hidden />
        </DialogTrigger>
        <DialogBackdrop />
        <DialogContent className="items-start">
          <DialogClose
            data-variant="ghost"
            aria-label="Close"
            className="absolute top-3 end-3 size-8 p-0 text-muted-foreground hover:text-foreground"
          >
            <IconX aria-hidden size={18} />
          </DialogClose>
          <DialogTitle className="pe-8">Event QR code</DialogTitle>
          <DialogDescription>Participants scan it to open the event page.</DialogDescription>
          <QRCodeSVG value={origin + path} size={240} marginSize={2} className="size-60 shrink-0 self-center" />
          <p className="self-center font-mono text-xs wrap-anywhere text-muted-foreground">
            {origin.replace(/^https?:\/\//, "")}
            {path}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
