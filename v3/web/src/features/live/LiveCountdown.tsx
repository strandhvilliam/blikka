import type { QueryKey } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { useRefetchAt } from "@/lib/live.ts";

const hour = 60 * 60 * 1000;

// setTimeout fires at once for a wait longer than this.
const longestTimeout = 2 ** 31 - 1;

// Hands its children the time left once it's under an hour, ticking by the second, and null before. The topics are
// fetched again when the moment arrives, since the Api is what opens and closes them.
export function Countdown({
  at,
  queryKey,
  children,
}: {
  at: string;
  queryKey: QueryKey;
  children: (left: number | null) => ReactNode;
}) {
  const [now, setNow] = useState(() => Date.now());
  const left = Date.parse(at) - now;

  useRefetchAt(at, queryKey);

  useEffect(() => {
    if (left <= 0) {
      return;
    }

    const timer = setTimeout(() => setNow(Date.now()), left > hour ? Math.min(left - hour, longestTimeout) : 1000);

    return () => clearTimeout(timer);
  }, [left]);

  return children(left > hour ? null : left);
}

export function RefetchAt({ at, queryKey }: { at: string; queryKey: QueryKey }) {
  useRefetchAt(at, queryKey);

  return null;
}

// A time or countdown in the numbers' typeface. The server and the browser render it a moment apart, so a ticking
// value may differ between them.
export function Time({ at, className = "", children }: { at: string; className?: string; children: ReactNode }) {
  return (
    <time dateTime={at} suppressHydrationWarning className={`font-mono tabular-nums ${className}`}>
      {children}
    </time>
  );
}

export function Big({ children }: { children: ReactNode }) {
  return (
    <span
      suppressHydrationWarning
      className="font-mono text-[3rem] leading-none font-semibold tracking-tighter tabular-nums"
    >
      {children}
    </span>
  );
}
