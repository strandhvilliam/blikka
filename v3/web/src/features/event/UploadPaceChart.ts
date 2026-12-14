import { defineChart } from "@tanstack/charts";
import { areaY } from "@tanstack/charts/area";
import { barY } from "@tanstack/charts/bar";
import { mountChart } from "@tanstack/charts/dom";
import { lineY } from "@tanstack/charts/line";
import { ruleX, ruleY } from "@tanstack/charts/rule";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scalePoint } from "@tanstack/charts/scales/point";
import { tooltip } from "@tanstack/charts/tooltip";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { UiSegmentedControl } from "@/components/ui/kit.ts";
import { plural } from "@/lib/format.ts";
import type { UploadPaceBucket } from "./overviewMock.ts";

export type PaceChartMode = "uploads" | "cumulative" | "errors";

const PaceChartModeSchema = Schema.Literals(["uploads", "cumulative", "errors"]);

const UploadPaceBucketSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  uploads: Schema.Number,
  cumulative: Schema.NullOr(Schema.Number),
  errors: Schema.Number,
  state: Schema.Literals(["past", "current", "future"]),
});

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

const chartAriaLabels: Readonly<Record<PaceChartMode, string>> = {
  cumulative: "Cumulative photo uploads against expected target",
  errors: "Validation errors per 30-minute window",
  uploads: "Photo uploads per 30-minute window",
};

const chartAriaLabel = (mode: PaceChartMode) => chartAriaLabels[mode];

const MountUploadPaceChart = Mount.makeStream(
  "event/MountUploadPaceChart",
  {
    args: {
      pace: Schema.Array(UploadPaceBucketSchema),
      expectedPhotos: Schema.Number,
      mode: PaceChartModeSchema,
      height: Schema.Number,
    },
  },
  (container: HTMLDivElement, initialArgs, changes) =>
    Stream.callback<UploadPaceBucket | null>((queue) =>
      Effect.gen(function* () {
        let lastFocusedId: string | null = null;

        const onFocusChange = (point: { datum: UploadPaceBucket } | null) => {
          const next = point ? point.datum : null;
          const nextId = next?.id ?? null;

          if (lastFocusedId === nextId) {
            return;
          }

          lastFocusedId = nextId;
          Queue.offerUnsafe(queue, next);
        };

        const toOptions = (args: {
          readonly pace: ReadonlyArray<UploadPaceBucket>;
          readonly expectedPhotos: number;
          readonly mode: PaceChartMode;
          readonly height: number;
        }) => ({
          definition: buildUploadPaceDefinition({
            pace: args.pace,
            mode: args.mode,
            expectedPhotos: args.expectedPhotos,
          }),
          height: args.height,
          ariaLabel: chartAriaLabel(args.mode),
          onFocusChange,
        });

        const host = yield* Effect.acquireRelease(
          Effect.sync(() => mountChart(container, toOptions(initialArgs))),
          (mounted) => Effect.sync(() => mounted.destroy()),
        );

        yield* Stream.runForEach(changes, (nextArgs) => Effect.sync(() => host.update(toOptions(nextArgs)))).pipe(
          Effect.forkScoped,
        );
      }),
    ),
);

export const UploadPaceCanvas = <M>(
  h: Html.H<M>,
  opts: {
    readonly pace: ReadonlyArray<UploadPaceBucket>;
    readonly expectedPhotos: number;
    readonly mode: PaceChartMode;
    readonly height?: number | undefined;
    readonly onFocusBucket?: ((bucket: UploadPaceBucket | null) => M) | undefined;
  },
) => {
  const mount = MountUploadPaceChart({
    pace: opts.pace,
    expectedPhotos: opts.expectedPhotos,
    mode: opts.mode,
    height: opts.height ?? 180,
  });

  const onFocus = opts.onFocusBucket;

  return h.div
    .class("min-w-0 font-mono text-[11px]")
    .children(h.div.onMount(onFocus ? mount.pipe(Mount.map(onFocus)) : mount.pipe(Mount.map(() => Component.noop))));
};

export const PaceModeSwitch = <M>(
  h: Html.H<M>,
  opts: {
    readonly value: PaceChartMode;
    readonly onChange: (next: PaceChartMode) => M;
  },
) =>
  UiSegmentedControl<M, PaceChartMode>(h, {
    "aria-label": "Chart metric",
    value: opts.value,
    class: "h-7 text-xs",
    itemClass: "px-2.5 text-xs",
    options: [
      { value: "uploads", label: "Uploads" },
      { value: "cumulative", label: "Total" },
      { value: "errors", label: "Errors" },
    ],
    onChange: opts.onChange,
  });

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

const UploadPaceChartMessage = UiSchema.TaggedEnum({
  ChangedMode: { mode: PaceChartModeSchema },
  FocusedBucket: { bucket: Schema.NullOr(UploadPaceBucketSchema) },
});

const initialPaceMode: PaceChartMode = "uploads";

export const UploadPaceChart = Html.component({
  name: "UploadPaceChart",
  props: Schema.Struct({
    pace: Schema.Array(UploadPaceBucketSchema),
    expectedPhotos: Schema.Number,
    height: Schema.optional(Schema.Number),
  }),
  model: Schema.Struct({
    mode: PaceChartModeSchema,
    focused: Schema.NullOr(UploadPaceBucketSchema),
  }),
  message: UploadPaceChartMessage,
}).make({
  init: () => ({
    mode: initialPaceMode,
    focused: null,
  }),
  update: {
    ChangedMode: ($, { mode }) => $.evolve({ mode }),
    FocusedBucket: ($, { bucket }) => $.evolve({ focused: bucket }),
  },
  view: (h, model) => {
    const { pace, expectedPhotos } = h.props;
    const height = h.props.height ?? 180;
    const active = model.focused ?? pace.find((bucket) => bucket.state === "current") ?? pace[0];
    const readout = formatPaceReadout(active, model.mode, expectedPhotos);

    return h.div.class("flex min-w-0 flex-col gap-3").children(
      h.div.class("flex flex-wrap items-center justify-between gap-2").children(
        h.span.class("font-mono text-xs text-muted-foreground tabular-nums").children(readout),
        PaceModeSwitch(h, {
          value: model.mode,
          onChange: (mode) => UploadPaceChartMessage.ChangedMode({ mode }),
        }),
      ),
      UploadPaceCanvas(h, {
        pace,
        expectedPhotos,
        mode: model.mode,
        height,
        onFocusBucket: (bucket) => UploadPaceChartMessage.FocusedBucket({ bucket }),
      }),
    );
  },
});
