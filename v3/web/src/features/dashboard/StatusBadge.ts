import type * as Html from "effect/ui/html/Html";
import { StatusPill, type StatusTone } from "@/components/StatusPill.ts";
import type { CompetitionStatus } from "@/lib/competitionStatus.ts";

const tones: Readonly<Record<CompetitionStatus, StatusTone>> = {
  Live: "live",
  Upcoming: "upcoming",
  Draft: "draft",
  Ended: "closed",
};

export const StatusBadge = <M>(
  h: Html.H<M>,
  opts: {
    readonly status: CompetitionStatus;
    readonly class?: string | undefined;
  },
) =>
  StatusPill(h, {
    tone: tones[opts.status],
    children: opts.status,
    class: opts.class,
  });
