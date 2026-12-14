import { defineChart } from "@tanstack/charts";
import { areaY } from "@tanstack/charts/area";
import { barY } from "@tanstack/charts/bar";
import { lineY } from "@tanstack/charts/line";
import { Chart } from "@tanstack/charts/react";
import { ruleX, ruleY } from "@tanstack/charts/rule";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scalePoint } from "@tanstack/charts/scales/point";
import { tooltip } from "@tanstack/charts/tooltip";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { plural } from "@/lib/format.ts";
import type { UploadPaceBucket } from "./overviewMock.ts";

export type PaceChartMode = "uploads" | "cumulative" | "errors";

const chartTheme = {
  foreground: "var(--ui-foreground)",
  muted: "var(--ui-muted-foreground)",
  grid: "color-mix(in oklab, var(--ui-border) 65%, transparent)",
  background: "var(--ui-card)",
  palette: ["var(--ui-foreground)", "var(--color-blue-hour)", "var(--color-burn)"],
} as const;

const compactTick = (value: number) =>
  value >= 1000 ? `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k` : `${value}`;

export function buildUploadPaceDefinition(input: {
  pace: ReadonlyArray<UploadPaceBucket>;
  mode: PaceChartMode;
  expectedPhotos: number;
}) {
  const { pace, mode, expectedPhotos } = input;
  const currentBucket = pace.find((bucket) => bucket.state === "current");
  const axisTickLabels: Array<string> = [];

  for (let index = 0; index < pace.length; index += 1) {
    if (index % 3 === 0 || index === pace.length - 1) {
      axisTickLabels.push(pace[index]!.label);
    }
  }

  if (mode === "cumulative") {
    const activeBuckets = pace.filter((bucket) => bucket.cumulative !== null);
    const domainLabels = pace.map((bucket) => bucket.label);

    return defineChart({
      marks: [
        ruleY([expectedPhotos], {
          id: "target-photos",
          stroke: "var(--ui-muted-foreground)",
          strokeDasharray: "3 4",
          strokeOpacity: 0.45,
        }),
        ...(currentBucket
          ? [
              ruleX([currentBucket.label], {
                id: "now-marker",
                stroke: "var(--color-blue-hour)",
                strokeDasharray: "2 3",
                strokeOpacity: 0.6,
              }),
            ]
          : []),
        areaY(activeBuckets, {
          id: "cumulative-area",
          x: "label",
          y: "cumulative",
          key: "id",
          fill: "var(--color-blue-hour)",
          fillOpacity: 0.12,
        }),
        lineY(activeBuckets, {
          id: "cumulative-line",
          x: "label",
          y: "cumulative",
          key: "id",
          stroke: "var(--color-blue-hour)",
          strokeWidth: 2,
          points: true,
        }),
      ],
      scales: {
        x: {
          scale: () => scalePoint<string>().domain(domainLabels).padding(0.25),
          axis: {
            ticks: { values: axisTickLabels },
          },
        },
        y: {
          scale: () => scaleLinear().domain([0, expectedPhotos]),
          nice: true,
          grid: true,
          axis: {
            ticks: { count: 3 },
            tickFormat: compactTick,
          },
        },
      },
      theme: chartTheme,
      focus: "nearest-x",
      svgAnimation: true,
      tooltip: {
        use: tooltip,
        format: (point) => `${point.datum.label} · ${(point.datum.cumulative ?? 0).toLocaleString()} total`,
      },
    });
  }

  const isErrors = mode === "errors";

  const maxActiveValue = pace.reduce(
    (max, bucket) => (bucket.state === "future" ? max : Math.max(max, isErrors ? bucket.errors : bucket.uploads)),
    0,
  );

  const futureStubValue = maxActiveValue > 0 ? Math.max(0.15, maxActiveValue * 0.025) : 0;

  return defineChart({
    marks: [
      ...(currentBucket
        ? [
            ruleX([currentBucket.label], {
              id: "now-marker",
              stroke: "var(--color-blue-hour)",
              strokeDasharray: "2 3",
              strokeOpacity: 0.6,
            }),
          ]
        : []),
      barY(pace, {
        id: isErrors ? "errors-bars" : "uploads-bars",
        x: "label",
        y: (bucket) => {
          if (bucket.state === "future") {
            return futureStubValue;
          }

          return isErrors ? bucket.errors : bucket.uploads;
        },
        key: "id",
        maxThickness: 26,
        radius: { end: 2 },
        fill: (bucket) => {
          if (bucket.state === "future") {
            return "color-mix(in oklab, var(--ui-border) 85%, transparent)";
          }

          if (isErrors) {
            return "var(--color-burn)";
          }

          return bucket.state === "current"
            ? "var(--color-blue-hour)"
            : "color-mix(in oklab, var(--ui-foreground) 72%, transparent)";
        },
      }),
    ],
    scales: {
      x: {
        scale: () => scaleBand<string>().padding(0.24),
        axis: {
          ticks: { values: axisTickLabels },
        },
      },
      y: {
        scale: scaleLinear,
        nice: true,
        grid: true,
        axis: {
          ticks: { count: 3 },
          tickFormat: compactTick,
        },
      },
    },
    theme: chartTheme,
    focus: "nearest-x",
    svgAnimation: true,
    tooltip: {
      use: tooltip,
      format: (point) =>
        point.datum.state === "future"
          ? `${point.datum.label} · upcoming`
          : `${point.datum.label} · ${point.datum.uploads.toLocaleString()} uploads · ${plural(point.datum.errors, "error")}`,
    },
  });
}

export function UploadPaceCanvas({
  pace,
  expectedPhotos,
  mode,
  height = 180,
  onFocusBucket,
}: {
  pace: ReadonlyArray<UploadPaceBucket>;
  expectedPhotos: number;
  mode: PaceChartMode;
  height?: number;
  onFocusBucket?: (bucket: UploadPaceBucket | null) => void;
}) {
  const definition = useMemo(
    () => buildUploadPaceDefinition({ pace, mode, expectedPhotos }),
    [pace, mode, expectedPhotos],
  );

  const onFocusBucketRef = useRef(onFocusBucket);

  useEffect(() => {
    onFocusBucketRef.current = onFocusBucket;
  }, [onFocusBucket]);

  const lastFocusedIdRef = useRef<string | null>(null);

  const handleFocusChange = useCallback((point: { datum: UploadPaceBucket } | null) => {
    const next = point ? point.datum : null;
    const nextId = next?.id ?? null;

    if (lastFocusedIdRef.current === nextId) {
      return;
    }

    lastFocusedIdRef.current = nextId;
    onFocusBucketRef.current?.(next);
  }, []);

  return (
    <div className="min-w-0 font-mono text-[11px]">
      <Chart
        definition={definition}
        height={height}
        ariaLabel={
          mode === "cumulative"
            ? "Cumulative photo uploads against expected target"
            : mode === "errors"
              ? "Validation errors per 30-minute window"
              : "Photo uploads per 30-minute window"
        }
        onFocusChange={handleFocusChange}
      />
    </div>
  );
}

export function PaceModeSwitch({ value, onChange }: { value: PaceChartMode; onChange: (next: PaceChartMode) => void }) {
  return (
    <SegmentedControl
      aria-label="Chart metric"
      value={value}
      onValueChange={(next) => {
        if (next === "uploads" || next === "cumulative" || next === "errors") {
          onChange(next);
        }
      }}
      className="h-7 text-xs"
    >
      <SegmentedControlIndicator />
      <SegmentedControlItem value="uploads" className="px-2.5 text-xs">
        Uploads
      </SegmentedControlItem>
      <SegmentedControlItem value="cumulative" className="px-2.5 text-xs">
        Total
      </SegmentedControlItem>
      <SegmentedControlItem value="errors" className="px-2.5 text-xs">
        Errors
      </SegmentedControlItem>
    </SegmentedControl>
  );
}

export function formatPaceReadout(
  bucket: UploadPaceBucket | undefined,
  mode: PaceChartMode,
  expectedPhotos: number,
): string {
  if (!bucket) {
    return "";
  }

  const time = bucket.state === "current" ? `${bucket.label} (now)` : bucket.label;

  if (bucket.state === "future") {
    return `${time} · upcoming`;
  }

  if (mode === "cumulative") {
    return `${time} · ${(bucket.cumulative ?? 0).toLocaleString()} of ${expectedPhotos.toLocaleString()}`;
  }

  if (mode === "errors") {
    return `${time} · ${plural(bucket.errors, "error")}`;
  }

  return `${time} · ${bucket.uploads.toLocaleString()} uploads`;
}

export function UploadPaceChart({
  pace,
  expectedPhotos,
  height = 180,
}: {
  pace: ReadonlyArray<UploadPaceBucket>;
  expectedPhotos: number;
  height?: number;
}) {
  const [mode, setMode] = useState<PaceChartMode>("uploads");
  const [focused, setFocused] = useState<UploadPaceBucket | null>(null);
  const active = focused ?? pace.find((bucket) => bucket.state === "current") ?? pace[0];
  const readout = formatPaceReadout(active, mode, expectedPhotos);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs text-muted-foreground tabular-nums">{readout}</span>
        <PaceModeSwitch value={mode} onChange={setMode} />
      </div>
      <UploadPaceCanvas
        pace={pace}
        expectedPhotos={expectedPhotos}
        mode={mode}
        height={height}
        onFocusBucket={setFocused}
      />
    </div>
  );
}
