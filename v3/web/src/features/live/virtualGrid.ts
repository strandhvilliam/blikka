import { type RefObject, useCallback, useEffect, useLayoutEffect, useState } from "react";

export type GridBreakpoint = {
  readonly minWidth: number;
  readonly columns: number;
};

export function columnsForWidth(width: number, breakpoints: ReadonlyArray<GridBreakpoint>): number {
  let matched = breakpoints[0]?.columns ?? 1;

  for (const bp of breakpoints) {
    if (width >= bp.minWidth) {
      matched = bp.columns;
    }
  }

  return Math.max(1, matched);
}

export function visibleRowRange({
  itemCount,
  columns,
  rowHeight,
  gap,
  scrollTop,
  viewportHeight,
  overscan = 3,
}: {
  itemCount: number;
  columns: number;
  rowHeight: number;
  gap: number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}) {
  const cols = Math.max(1, columns);
  const rowCount = Math.ceil(itemCount / cols);
  const rowStep = rowHeight + gap;

  if (rowCount === 0 || rowStep <= 0) {
    return { rowCount: 0, totalHeight: 0, startRow: 0, endRow: -1, rowStep: 0 };
  }

  const totalHeight = rowCount * rowHeight + (rowCount - 1) * gap;

  if (viewportHeight <= 0) {
    return {
      rowCount,
      totalHeight,
      startRow: 0,
      endRow: Math.min(rowCount - 1, Math.max(4, overscan * 2)),
      rowStep,
    };
  }

  const firstVisible = Math.floor(Math.max(0, scrollTop) / rowStep);
  const lastVisible = Math.ceil((Math.max(0, scrollTop) + viewportHeight) / rowStep) - 1;

  return {
    rowCount,
    totalHeight,
    startRow: Math.max(0, firstVisible - overscan),
    endRow: Math.min(rowCount - 1, lastVisible + overscan),
    rowStep,
  };
}

export function rowOffsetForItem(index: number, columns: number, rowHeight: number, gap: number): number {
  if (index <= 0) {
    return 0;
  }

  return Math.floor(index / Math.max(1, columns)) * (rowHeight + gap);
}

export function useVirtualGrid({
  scrollRef,
  itemCount,
  breakpoints,
  gap,
  estimateRowHeight,
  fallbackWidth,
  overscan = 3,
}: {
  scrollRef: RefObject<HTMLDivElement | null>;
  itemCount: number;
  breakpoints: ReadonlyArray<GridBreakpoint>;
  gap: number;
  estimateRowHeight: (columnWidth: number) => number;
  fallbackWidth: number;
  overscan?: number;
}) {
  const [scrollTop, setScrollTop] = useState(0);
  const [size, setSize] = useState({ width: fallbackWidth, height: 0 });

  useLayoutEffect(() => {
    const el = scrollRef.current;

    if (!el) {
      return;
    }

    const measure = () => {
      const style = window.getComputedStyle(el);
      const padX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
      const width = Math.max(1, el.clientWidth - padX);
      const height = el.clientHeight;

      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };

    measure();

    if (typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(measure);

    observer.observe(el);

    return () => observer.disconnect();
  }, [scrollRef]);

  useEffect(() => {
    const el = scrollRef.current;

    if (!el) {
      return;
    }

    let frame = 0;

    const onScroll = () => {
      if (frame) {
        return;
      }

      frame = window.requestAnimationFrame(() => {
        frame = 0;
        setScrollTop(el.scrollTop);
      });
    };

    el.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      el.removeEventListener("scroll", onScroll);

      if (frame) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, [scrollRef]);

  const columns = columnsForWidth(size.width, breakpoints);
  const columnWidth = Math.max(1, (size.width - gap * (columns - 1)) / columns);
  const rowHeight = Math.max(1, Math.round(estimateRowHeight(columnWidth)));

  const range = visibleRowRange({
    itemCount,
    columns,
    rowHeight,
    gap,
    scrollTop,
    viewportHeight: size.height,
    overscan,
  });

  const rows: Array<{ rowIndex: number; top: number; startIndex: number; endIndex: number }> = [];

  for (let rowIndex = range.startRow; rowIndex <= range.endRow; rowIndex++) {
    const startIndex = rowIndex * columns;

    rows.push({
      rowIndex,
      top: rowIndex * range.rowStep,
      startIndex,
      endIndex: Math.min(itemCount, startIndex + columns),
    });
  }

  const scrollToItem = useCallback(
    (index: number) => {
      const el = scrollRef.current;

      if (!el) {
        return;
      }

      const top = Math.max(0, rowOffsetForItem(index, columns, rowHeight, gap) - rowHeight);

      el.scrollTop = top;
      setScrollTop(top);
    },
    [scrollRef, columns, rowHeight, gap],
  );

  return {
    columns,
    rowHeight,
    totalHeight: range.totalHeight,
    rows,
    scrollToItem,
  };
}
