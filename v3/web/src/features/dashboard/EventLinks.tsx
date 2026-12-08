import { IconCheck, IconCopy, IconExternalLink, IconLink, IconQrcode, IconX } from "@tabler/icons-react";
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
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import { toast } from "@ui-sdk/react/toast";
import type { Competition } from "@/api/competitions.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";

const iconButton =
  "size-7 rounded-md p-0 text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground data-open:bg-foreground/[0.08] data-open:text-foreground";

export function EventLinks({ competition, align = "start" }: { competition: Competition; align?: "start" | "end" }) {
  const [linkOpen, setLinkOpen] = useState(false);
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
    <div className="flex shrink-0 items-center gap-0.5">
      <Popover open={linkOpen} onOpenChange={setLinkOpen}>
        <PopoverTrigger
          data-variant="ghost"
          aria-label="Event page link"
          title="Event page link"
          className={iconButton}
        >
          <IconLink aria-hidden size={15} />
        </PopoverTrigger>
        <PopoverContent align={align} sideOffset={6} className="w-64 p-2">
          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-0.5 px-1.5 pt-0.5">
              <span className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                Event page
              </span>
              <span className="truncate font-mono text-xs text-foreground">
                {origin.replace(/^https?:\/\//, "")}
                {path}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 border-t border-border/80 pt-2">
              <Button className="h-8 text-xs" onClick={() => void copyLink()}>
                {copied ? <IconCheck aria-hidden size={14} /> : <IconCopy aria-hidden size={14} />}
                {copied ? "Copied" : "Copy link"}
              </Button>
              <Button
                data-variant="solid"
                className="h-8 text-xs no-underline"
                render={<a href={path} target="_blank" rel="noreferrer" onClick={() => setLinkOpen(false)} />}
              >
                Open
                <IconExternalLink aria-hidden size={13} />
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>

      <Dialog>
        <DialogTrigger data-variant="ghost" aria-label="Event QR code" title="Event QR code" className={iconButton}>
          <IconQrcode aria-hidden size={15} />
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
