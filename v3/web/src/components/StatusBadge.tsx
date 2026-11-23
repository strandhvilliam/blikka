import { StatusPill, type StatusTone } from "@/components/StatusPill.tsx";
import type { CompetitionStatus } from "@/lib/competitionStatus.ts";

const tones: Record<CompetitionStatus, StatusTone> = {
  Live: "live",
  Upcoming: "upcoming",
  Draft: "draft",
  Ended: "closed",
};

export function StatusBadge({ status, className }: { status: CompetitionStatus; className?: string }) {
  return (
    <StatusPill tone={tones[status]} className={className}>
      {status}
    </StatusPill>
  );
}
