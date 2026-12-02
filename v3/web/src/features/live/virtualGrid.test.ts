import { describe, expect, test } from "bun:test";
import { columnsForWidth, rowOffsetForItem, visibleRowRange } from "./virtualGrid.ts";

describe("virtualGrid", () => {
  test("columnsForWidth picks highest matching breakpoint", () => {
    const bps = [
      { minWidth: 0, columns: 2 },
      { minWidth: 640, columns: 3 },
      { minWidth: 1024, columns: 4 },
      { minWidth: 1280, columns: 5 },
    ];

    expect(columnsForWidth(360, bps)).toBe(2);
    expect(columnsForWidth(700, bps)).toBe(3);
    expect(columnsForWidth(1100, bps)).toBe(4);
    expect(columnsForWidth(1400, bps)).toBe(5);
  });

  test("visibleRowRange bounds rendered rows even for 1000+ photos", () => {
    const range = visibleRowRange({
      itemCount: 1200,
      columns: 5,
      rowHeight: 200,
      gap: 12,
      scrollTop: 2120,
      viewportHeight: 800,
      overscan: 2,
    });

    expect(range.rowCount).toBe(240);
    expect(range.totalHeight).toBe(240 * 200 + 239 * 12);
    expect(range.startRow).toBe(8);
    expect(range.endRow).toBe(15);
    expect(range.endRow - range.startRow + 1).toBe(8);
  });

  test("visibleRowRange handles empty lists and initial unmeasured viewport", () => {
    expect(
      visibleRowRange({ itemCount: 0, columns: 3, rowHeight: 120, gap: 6, scrollTop: 0, viewportHeight: 600 }),
    ).toEqual({ rowCount: 0, totalHeight: 0, startRow: 0, endRow: -1, rowStep: 0 });

    const initial = visibleRowRange({
      itemCount: 500,
      columns: 3,
      rowHeight: 120,
      gap: 6,
      scrollTop: 0,
      viewportHeight: 0,
      overscan: 2,
    });

    expect(initial.startRow).toBe(0);
    expect(initial.endRow).toBe(4);
  });

  test("rowOffsetForItem computes scroll offset for jumping to an active entry", () => {
    expect(rowOffsetForItem(0, 3, 100, 6)).toBe(0);
    expect(rowOffsetForItem(7, 3, 100, 6)).toBe(2 * 106);
  });
});
