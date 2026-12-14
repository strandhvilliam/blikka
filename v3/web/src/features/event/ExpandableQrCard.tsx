import { IconArrowsMaximize, IconCheck, IconCopy, IconExternalLink, IconX } from "@tabler/icons-react";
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

export function ExpandableQrCard({
  eventName,
  subtitle,
  path,
  statusBadge,
  label = "Join & upload",
  className = "",
}: {
  eventName: string;
  subtitle?: string;
  path: string;
  statusBadge?: string;
  label?: string;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useBrowserValue(() => window.location.origin, "");
  const fullUrl = origin ? `${origin}${path}` : path;
  const displayUrl = origin ? `${origin.replace(/^https?:\/\//, "")}${path}` : path;

  useEffect(
    () => () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      toast.success("Event link copied");

      if (timer.current !== null) {
        clearTimeout(timer.current);
      }

      timer.current = setTimeout(() => {
        timer.current = null;
        setCopied(false);
      }, 1500);
    } catch {
      toast.error("Couldn't copy the event link.");
    }
  };

  return (
    <>
      <div
        className={`flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 ${className}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs font-medium text-muted-foreground">{label}</span>
            <span className="truncate font-mono text-xs text-foreground">{displayUrl}</span>
          </div>
          <Button
            data-variant="ghost"
            aria-label="Expand QR code"
            className="h-7 shrink-0 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setExpanded(true)}
          >
            <IconArrowsMaximize aria-hidden size={14} />
            Expand
          </Button>
        </div>

        <div className="flex items-center gap-4">
          <button
            type="button"
            aria-label="Expand QR code for screen"
            onClick={() => setExpanded(true)}
            className="group relative grid size-24 shrink-0 cursor-pointer place-items-center rounded-xl border border-border/80 bg-white p-2 transition-[transform,box-shadow] duration-150 ease-out hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.98]"
          >
            <QRCodeSVG value={fullUrl} size={80} marginSize={0} title={`${eventName} QR code`} />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100"
            >
              <IconArrowsMaximize size={18} />
            </span>
          </button>

          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-xs leading-relaxed text-muted-foreground">
              Click the code to show it full screen on a projector or TV.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button className="h-7 px-2.5 text-xs" onClick={() => void copy()}>
                {copied ? <IconCheck aria-hidden size={13} /> : <IconCopy aria-hidden size={13} />}
                {copied ? "Copied" : "Copy link"}
              </Button>
              <Button
                data-variant="ghost"
                className="h-7 px-2 text-xs text-muted-foreground no-underline hover:text-foreground"
                render={<a href={path} target="_blank" rel="noreferrer" />}
              >
                Open
                <IconExternalLink aria-hidden size={12} />
              </Button>
            </div>
          </div>
        </div>
      </div>

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogBackdrop className="bg-background/60! backdrop-blur-md" />
        <DialogContent className="grain-card m-auto! flex max-h-[calc(100dvh-2rem)]! w-[min(32rem,calc(100%-2rem))]! flex-col items-center gap-6 overflow-y-auto rounded-3xl! border-0! p-8 text-center shadow-(--grain-panel-shadow)! [corner-shape:squircle] sm:p-10">
          <DialogClose
            data-variant="ghost"
            aria-label="Close expanded QR code"
            className="absolute top-4 end-4 size-9 rounded-full p-0 text-muted-foreground hover:text-foreground"
          >
            <IconX aria-hidden size={18} />
          </DialogClose>

          <div className="flex flex-col items-center gap-1.5">
            <span className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">{label}</span>
            <DialogTitle className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">{eventName}</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              {subtitle ?? "Scan with your phone camera to open the event page."}
            </DialogDescription>
          </div>

          <div className="grid place-items-center rounded-2xl border border-black/10 bg-white p-5 shadow-sm">
            <QRCodeSVG
              value={fullUrl}
              size={280}
              marginSize={1}
              className="size-56 sm:size-72"
              title={`${eventName} full-screen QR code`}
            />
          </div>

          <div className="flex flex-col items-center gap-2">
            <p className="rounded-full bg-muted px-4 py-1.5 font-mono text-sm font-medium text-foreground sm:text-base">
              {displayUrl}
            </p>
            {statusBadge && <span className="font-mono text-xs text-muted-foreground">{statusBadge}</span>}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button className="h-9 px-4 text-sm" onClick={() => void copy()}>
              {copied ? <IconCheck aria-hidden size={15} /> : <IconCopy aria-hidden size={15} />}
              {copied ? "Copied" : "Copy link"}
            </Button>
            <DialogClose data-variant="solid" className="h-9 px-4 text-sm">
              Done
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
