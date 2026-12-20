import { DEFAULT_CONTACT_SHEET_CONFIG } from "@blikka/photos/contactSheet";
import { describe, expect, it } from "bun:test";
import {
  applyPreset,
  clampPageIndex,
  flipOrientation,
  isConfigDirty,
  parseClampedInt,
  parseDimensionInput,
  setOrientation,
  stepColumns,
  stepMaxPhotos,
} from "./ContactSheetsPage.logic.ts";

describe("ContactSheetsPage.logic", () => {
  it("applies preset default orientation without clobbering custom dimensions", () => {
    const a4 = applyPreset(DEFAULT_CONTACT_SHEET_CONFIG, "a4");
    expect(a4.preset).toBe("a4");
    expect(a4.landscape).toBe(false);

    const custom = applyPreset(a4, "custom");
    expect(custom.preset).toBe("custom");
    expect(custom.custom_width).toBe(DEFAULT_CONTACT_SHEET_CONFIG.custom_width);
    expect(custom.custom_height).toBe(DEFAULT_CONTACT_SHEET_CONFIG.custom_height);
  });

  it("flips orientation for standard presets and swaps custom dimensions", () => {
    const portraitClassic = flipOrientation(DEFAULT_CONTACT_SHEET_CONFIG);
    expect(portraitClassic.landscape).toBe(false);

    const square = applyPreset(DEFAULT_CONTACT_SHEET_CONFIG, "square_1x1");
    expect(flipOrientation(square)).toEqual(square);

    const custom = {
      ...DEFAULT_CONTACT_SHEET_CONFIG,
      preset: "custom" as const,
      custom_width: 3000,
      custom_height: 2000,
      landscape: true,
    };

    const flippedCustom = flipOrientation(custom);
    expect(flippedCustom.custom_width).toBe(2000);
    expect(flippedCustom.custom_height).toBe(3000);
    expect(flippedCustom.landscape).toBe(false);
  });

  it("steps columns and max_photos within bounds", () => {
    expect(stepColumns(DEFAULT_CONTACT_SHEET_CONFIG, 5, -1).columns).toBe(4);
    expect(stepColumns({ ...DEFAULT_CONTACT_SHEET_CONFIG, columns: 1 }, 1, -1).columns).toBe(1);
    expect(stepColumns({ ...DEFAULT_CONTACT_SHEET_CONFIG, columns: 8 }, 8, 1).columns).toBe(8);

    expect(stepMaxPhotos(DEFAULT_CONTACT_SHEET_CONFIG, 12, 1).max_photos).toBe(13);
    expect(stepMaxPhotos({ ...DEFAULT_CONTACT_SHEET_CONFIG, max_photos: 1 }, 12, -1).max_photos).toBe(1);
    expect(stepMaxPhotos({ ...DEFAULT_CONTACT_SHEET_CONFIG, max_photos: 64 }, 12, 1).max_photos).toBe(64);
  });

  it("parses custom dimensions with clamping and fallback", () => {
    expect(parseDimensionInput("2400", 3986)).toBe(2400);
    expect(parseDimensionInput("50", 3986)).toBe(400);
    expect(parseDimensionInput("99999", 3986)).toBe(8000);
    expect(parseDimensionInput("abc", 3986)).toBe(3986);
  });

  it("detects dirty state and clamps page indices", () => {
    expect(isConfigDirty(DEFAULT_CONTACT_SHEET_CONFIG, DEFAULT_CONTACT_SHEET_CONFIG)).toBe(false);
    expect(isConfigDirty({ ...DEFAULT_CONTACT_SHEET_CONFIG, paper: "charcoal" }, DEFAULT_CONTACT_SHEET_CONFIG)).toBe(
      true,
    );
    expect(clampPageIndex(3, 2)).toBe(1);
    expect(clampPageIndex(-1, 2)).toBe(0);
    expect(clampPageIndex(0, 0)).toBe(0);
  });

  it("sets orientation idempotently and clamps integer spacing inputs", () => {
    expect(setOrientation(DEFAULT_CONTACT_SHEET_CONFIG, true)).toBe(DEFAULT_CONTACT_SHEET_CONFIG);
    expect(setOrientation(DEFAULT_CONTACT_SHEET_CONFIG, false).landscape).toBe(false);

    const custom = {
      ...DEFAULT_CONTACT_SHEET_CONFIG,
      preset: "custom" as const,
      custom_width: 3000,
      custom_height: 2000,
      landscape: true,
    };

    expect(setOrientation(custom, true)).toBe(custom);
    const portraitCustom = setOrientation(custom, false);
    expect(portraitCustom.custom_width).toBe(2000);
    expect(portraitCustom.custom_height).toBe(3000);

    expect(parseClampedInt("48", 40, 0, 240)).toBe(48);
    expect(parseClampedInt("-10", 40, 0, 240)).toBe(0);
    expect(parseClampedInt("999", 40, 0, 240)).toBe(240);
    expect(parseClampedInt("", 40, 0, 240)).toBe(40);
  });
});
