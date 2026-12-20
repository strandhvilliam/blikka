import { describe, expect, test } from "bun:test";
import {
  computeContactSheetLayout,
  configFingerprint,
  DEFAULT_CONTACT_SHEET_CONFIG,
  resolveContactSheetConfig,
  sheetDimensionsOf,
  splitTopicNote,
} from "./contactSheet.ts";

describe("photos/contactSheet", () => {
  test("resolves v2 and editorial preset dimensions with orientation flip", () => {
    expect(sheetDimensionsOf(DEFAULT_CONTACT_SHEET_CONFIG)).toEqual({ width: 3986, height: 2657 });

    expect(sheetDimensionsOf({ ...DEFAULT_CONTACT_SHEET_CONFIG, landscape: false })).toEqual({
      width: 2657,
      height: 3986,
    });

    expect(sheetDimensionsOf({ ...DEFAULT_CONTACT_SHEET_CONFIG, preset: "a3", landscape: true })).toEqual({
      width: 4961,
      height: 3508,
    });

    expect(sheetDimensionsOf({ ...DEFAULT_CONTACT_SHEET_CONFIG, preset: "305x425", landscape: true })).toEqual({
      width: 5020,
      height: 3602,
    });

    expect(
      sheetDimensionsOf({
        ...DEFAULT_CONTACT_SHEET_CONFIG,
        preset: "custom",
        custom_width: 2000,
        custom_height: 3000,
      }),
    ).toEqual({ width: 2000, height: 3000 });
  });

  test("computes 5x5 single-page layout for 24 frames with footnote extraction", () => {
    const frames = Array.from({ length: 24 }, (_, idx) => ({
      position: idx + 1,
      topicName: idx === 14 ? "Bita i det sura äpplet (bite the bullet)" : `Topic ${idx + 1}`,
    }));

    const layout = computeContactSheetLayout(DEFAULT_CONTACT_SHEET_CONFIG, frames, "0042");

    expect(layout.cols).toBe(5);
    expect(layout.rows).toBe(5);
    expect(layout.pages).toHaveLength(1);
    expect(layout.pages[0]!.cells).toHaveLength(24);
    expect(layout.pages[0]!.cells[14]!.label).toBe("15 - Bita i det sura äpplet *");
    expect(layout.pages[0]!.footnotes).toHaveLength(1);
    expect(layout.pages[0]!.footnotes[0]!.text).toBe("* 15 - bite the bullet");
  });

  test("paginates when max_photos is set and applies mat padding in mat mode", () => {
    const frames = Array.from({ length: 12 }, (_, idx) => ({
      position: idx + 1,
      topicName: `Topic ${idx + 1}`,
    }));

    const layout = computeContactSheetLayout(
      {
        ...DEFAULT_CONTACT_SHEET_CONFIG,
        columns: 3,
        max_photos: 6,
        fit_mode: "mat",
        cell_aspect: "square",
      },
      frames,
      "SFM-0001",
    );

    expect(layout.pages).toHaveLength(2);
    expect(layout.pages[0]!.cells).toHaveLength(6);
    expect(layout.pages[1]!.cells).toHaveLength(6);

    const firstCell = layout.pages[0]!.cells[0]!;
    expect(Math.abs(firstCell.frameRect.w - firstCell.frameRect.h)).toBeLessThan(1);
    expect(firstCell.matPadding).toBeGreaterThan(0);
    expect(firstCell.imageBox.w).toBeCloseTo(firstCell.frameRect.w - firstCell.matPadding * 2, 1);
  });

  test("scales label and reference typography independently and backfills legacy configs", () => {
    const frames = Array.from({ length: 12 }, (_, idx) => ({
      position: idx + 1,
      topicName: `Topic ${idx + 1}`,
    }));

    const smallLabel = computeContactSheetLayout(
      { ...DEFAULT_CONTACT_SHEET_CONFIG, label_font_size: 5, reference_font_size: 48 },
      frames,
      "0042",
    );

    const largeLabel = computeContactSheetLayout(
      { ...DEFAULT_CONTACT_SHEET_CONFIG, label_font_size: 14, reference_font_size: 16 },
      frames,
      "0042",
    );

    expect(smallLabel.labelFontSize).toBeLessThan(largeLabel.labelFontSize);
    expect(smallLabel.referenceFontSize).toBeGreaterThan(largeLabel.referenceFontSize);

    const legacy = resolveContactSheetConfig({ preset: "a3", paper: "charcoal" });
    expect(legacy.label_font_family).toBe("sans");
    expect(legacy.label_font_size).toBe(7);
    expect(legacy.label_font_weight).toBe(500);
    expect(legacy.reference_font_family).toBe("sans");
    expect(legacy.reference_font_size).toBe(31);
    expect(legacy.reference_font_weight).toBe(700);
    expect(legacy.fit_align_x).toBe("center");
    expect(legacy.fit_align_y).toBe("center");
  });

  test("produces deterministic config fingerprints that change when any option changes", () => {
    const a = configFingerprint(DEFAULT_CONTACT_SHEET_CONFIG);
    const b = configFingerprint({ ...DEFAULT_CONTACT_SHEET_CONFIG });
    const c = configFingerprint({ ...DEFAULT_CONTACT_SHEET_CONFIG, paper: "charcoal" });
    const d = configFingerprint({ ...DEFAULT_CONTACT_SHEET_CONFIG, label_font_family: "mono" });
    const e = configFingerprint({ ...DEFAULT_CONTACT_SHEET_CONFIG, reference_font_weight: 300 });
    const f = configFingerprint({ ...DEFAULT_CONTACT_SHEET_CONFIG, fit_align_x: "left", fit_align_y: "bottom" });

    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toBe(d);
    expect(a).not.toBe(e);
    expect(a).not.toBe(f);
    expect(splitTopicNote("Shadows")).toEqual({ caption: "Shadows", note: null });
    expect(splitTopicNote("Äpplet (the apple)")).toEqual({ caption: "Äpplet", note: "the apple" });

    const withSponsorHash = configFingerprint(DEFAULT_CONTACT_SHEET_CONFIG, "sponsor-1:etag-a:");
    const withUpdatedLogo = configFingerprint(DEFAULT_CONTACT_SHEET_CONFIG, "sponsor-1:etag-b:");

    const withCellMode = configFingerprint(
      { ...DEFAULT_CONTACT_SHEET_CONFIG, sponsor_placement: "cell" },
      "sponsor-1:etag-a:",
    );

    expect(a).not.toBe(withSponsorHash);
    expect(withSponsorHash).not.toBe(withUpdatedLogo);
    expect(withSponsorHash).not.toBe(withCellMode);
  });

  test("places sponsor in a reserved grid cell or footer strip and leaves layout untouched when disabled", () => {
    const eightFrames = Array.from({ length: 8 }, (_, idx) => ({
      position: idx + 1,
      topicName: `Topic ${idx + 1}`,
    }));

    const cellLayout = computeContactSheetLayout(
      { ...DEFAULT_CONTACT_SHEET_CONFIG, sponsor_placement: "cell", sponsor_cell_position: "center" },
      eightFrames,
      "0042",
      { sponsorCount: 1 },
    );

    expect(cellLayout.cols).toBe(3);
    expect(cellLayout.rows).toBe(3);
    expect(cellLayout.pages[0]!.cells).toHaveLength(8);
    expect(cellLayout.pages[0]!.sponsorCell).not.toBeNull();
    expect(cellLayout.pages[0]!.sponsorFooter).toBeNull();

    // Center cell (row 1, col 1) must not overlap any photo frame.
    const centerBox = cellLayout.pages[0]!.sponsorCell!;

    for (const cell of cellLayout.pages[0]!.cells) {
      const overlaps =
        cell.frameRect.x < centerBox.x + centerBox.w &&
        cell.frameRect.x + cell.frameRect.w > centerBox.x &&
        cell.frameRect.y < centerBox.y + centerBox.h &&
        cell.frameRect.y + cell.frameRect.h > centerBox.y;

      expect(overlaps).toBe(false);
    }

    const footerLayout = computeContactSheetLayout(
      { ...DEFAULT_CONTACT_SHEET_CONFIG, sponsor_placement: "footer" },
      [{ position: 1, topicName: "Bita i det sura äpplet (bite the bullet)" }, ...eightFrames.slice(1)],
      "0042",
      { sponsorCount: 2 },
    );

    expect(footerLayout.pages[0]!.sponsorCell).toBeNull();
    expect(footerLayout.pages[0]!.sponsorFooter).not.toBeNull();
    expect(footerLayout.pages[0]!.footnotes).toHaveLength(1);
    expect(footerLayout.pages[0]!.footnotes[0]!.top).toBeLessThan(footerLayout.pages[0]!.sponsorFooter!.y);

    const disabledLayout = computeContactSheetLayout(
      { ...DEFAULT_CONTACT_SHEET_CONFIG, sponsor_placement: "none" },
      eightFrames,
      "0042",
      { sponsorCount: 2 },
    );

    expect(disabledLayout.pages[0]!.sponsorCell).toBeNull();
    expect(disabledLayout.pages[0]!.sponsorFooter).toBeNull();
  });
});
