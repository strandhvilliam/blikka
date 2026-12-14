import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Mount from "effect/ui/Mount";

export type GridBreakpoint = {
  readonly minWidth: number;
  readonly columns: number;
};

export type VirtualGridRow = {
  readonly rowIndex: number;
  readonly top: number;
  readonly startIndex: number;
  readonly endIndex: number;
};

export type VirtualGridMetrics = {
  readonly width: number;
  readonly height: number;
  readonly scrollTop: number;
};

export const columnsForWidth = (width: number, breakpoints: ReadonlyArray<GridBreakpoint>): number => {
  let matched = breakpoints[0]?.columns ?? 1;

  for (const bp of breakpoints) {
    if (width >= bp.minWidth) {
      matched = bp.columns;
    }
  }

  return Math.max(1, matched);
};

export const visibleRowRange = (opts: {
  readonly itemCount: number;
  readonly columns: number;
  readonly rowHeight: number;
  readonly gap: number;
  readonly scrollTop: number;
  readonly viewportHeight: number;
  readonly overscan?: number | undefined;
}) => {
  const overscan = opts.overscan ?? 3;
  const cols = Math.max(1, opts.columns);
  const rowCount = Math.ceil(opts.itemCount / cols);
  const rowStep = opts.rowHeight + opts.gap;

  if (rowCount === 0 || rowStep <= 0) {
    return { rowCount: 0, totalHeight: 0, startRow: 0, endRow: -1, rowStep: 0 };
  }

  const totalHeight = rowCount * opts.rowHeight + (rowCount - 1) * opts.gap;

  if (opts.viewportHeight <= 0) {
    return {
      rowCount,
      totalHeight,
      startRow: 0,
      endRow: Math.min(rowCount - 1, Math.max(4, overscan * 2)),
      rowStep,
    };
  }

  const firstVisible = Math.floor(Math.max(0, opts.scrollTop) / rowStep);
  const lastVisible = Math.ceil((Math.max(0, opts.scrollTop) + opts.viewportHeight) / rowStep) - 1;

  return {
    rowCount,
    totalHeight,
    startRow: Math.max(0, firstVisible - overscan),
    endRow: Math.min(rowCount - 1, lastVisible + overscan),
    rowStep,
  };
};

export const rowOffsetForItem = (index: number, columns: number, rowHeight: number, gap: number): number => {
  if (index <= 0) {
    return 0;
  }

  return Math.floor(index / Math.max(1, columns)) * (rowHeight + gap);
};

export const computeVirtualGrid = (opts: {
  readonly itemCount: number;
  readonly breakpoints: ReadonlyArray<GridBreakpoint>;
  readonly gap: number;
  readonly estimateRowHeight: (columnWidth: number) => number;
  readonly metrics: VirtualGridMetrics;
  readonly overscan?: number | undefined;
}) => {
  const columns = columnsForWidth(opts.metrics.width, opts.breakpoints);
  const columnWidth = Math.max(1, (opts.metrics.width - opts.gap * (columns - 1)) / columns);
  const rowHeight = Math.max(1, Math.round(opts.estimateRowHeight(columnWidth)));

  const range = visibleRowRange({
    itemCount: opts.itemCount,
    columns,
    rowHeight,
    gap: opts.gap,
    scrollTop: opts.metrics.scrollTop,
    viewportHeight: opts.metrics.height,
    overscan: opts.overscan,
  });

  const rows: Array<VirtualGridRow> = [];

  for (let rowIndex = range.startRow; rowIndex <= range.endRow; rowIndex++) {
    const startIndex = rowIndex * columns;

    rows.push({
      rowIndex,
      top: rowIndex * range.rowStep,
      startIndex,
      endIndex: Math.min(opts.itemCount, startIndex + columns),
    });
  }

  return {
    columns,
    rowHeight,
    totalHeight: range.totalHeight,
    rows,
  };
};

export const ObserveVirtualGrid = Mount.makeStream(
  "ObserveVirtualGrid",
  {
    args: {
      fallbackWidth: Schema.Number,
      scrollToTop: Schema.NullOr(Schema.Number),
      scrollSeq: Schema.Number,
    },
  },
  (el: HTMLElement, initialArgs, changes) =>
    Stream.callback<VirtualGridMetrics>((queue) =>
      Effect.gen(function* () {
        let width = initialArgs.fallbackWidth;
        let height = 0;
        let scrollTop = el.scrollTop;
        let lastScrollSeq = initialArgs.scrollSeq;
        let frame = 0;

        const emit = () => {
          Queue.offerUnsafe(queue, { width, height, scrollTop });
        };

        const measure = () => {
          const style = window.getComputedStyle(el);
          const padX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
          const nextWidth = Math.max(1, el.clientWidth - padX);
          const nextHeight = el.clientHeight;

          if (nextWidth !== width || nextHeight !== height) {
            width = nextWidth;
            height = nextHeight;
            emit();
          }
        };

        const onScroll = () => {
          if (frame) {
            return;
          }

          frame = window.requestAnimationFrame(() => {
            frame = 0;
            scrollTop = el.scrollTop;
            emit();
          });
        };

        measure();
        el.addEventListener("scroll", onScroll, { passive: true });

        let observer: ResizeObserver | null = null;

        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(measure);
          observer.observe(el);
        }

        yield* Effect.forkScoped(
          Stream.runForEach(changes, ({ scrollToTop, scrollSeq }) =>
            Effect.sync(() => {
              if (scrollSeq !== lastScrollSeq) {
                lastScrollSeq = scrollSeq;

                if (scrollToTop !== null) {
                  const target = Math.max(0, scrollToTop);

                  el.scrollTop = target;
                  scrollTop = target;
                  emit();
                }
              }
            }),
          ),
        );

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            el.removeEventListener("scroll", onScroll);
            observer?.disconnect();

            if (frame) {
              window.cancelAnimationFrame(frame);
            }
          }),
        );
      }),
    ),
);
