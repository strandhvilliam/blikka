import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleCheckFilled,
  IconCircleX,
  IconClock,
  IconPencil,
} from "@tabler/icons-react";
import type { ReactNode } from "react";

export type StatusTone = "draft" | "upcoming" | "live" | "closed" | "success" | "warning" | "failure";

// Every tone has its own mark, so the two reds (Live's pulsing dot, Failure's X) and the two checks
// (Closed outline, Success filled) still tell apart without color.
const tones = {
  draft: { icon: IconPencil, className: "border border-dashed border-muted-foreground/60 text-muted-foreground" },
  upcoming: { icon: IconClock, className: "bg-blue-hour/12 text-blue-hour-ink" },
  live: { icon: null, className: "bg-safelight/12 text-safelight-ink" },
  closed: { icon: IconCircleCheck, className: "bg-muted text-muted-foreground" },
  success: { icon: IconCircleCheckFilled, className: "bg-leaf/12 text-leaf-ink" },
  warning: { icon: IconAlertTriangle, className: "bg-golden-hour/14 text-golden-hour-ink" },
  failure: { icon: IconCircleX, className: "bg-burn/12 text-burn" },
};

export function StatusPill({
  tone,
  children,
  className = "",
}: {
  tone: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  const { icon: Icon, className: toneClassName } = tones[tone];

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${toneClassName} ${className}`}
    >
      {Icon ? (
        <Icon aria-hidden size={13} stroke={2.25} className="shrink-0" />
      ) : (
        <span aria-hidden className="grid size-[13px] shrink-0 place-items-center">
          <span data-live className="size-1.5 rounded-full bg-safelight" />
        </span>
      )}
      {children}
    </span>
  );
}
