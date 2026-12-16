import { describe, expect, test } from "bun:test";
import { DIVISION_ICONS, nextDefaultDivisionIcon } from "./divisionIcons.ts";

describe("nextDefaultDivisionIcon", () => {
  test("starts with camera and picks a different default for the second division", () => {
    const first = nextDefaultDivisionIcon([]);
    const second = nextDefaultDivisionIcon([first]);

    expect(first).toBe("camera");
    expect(second).toBe("smartphone");
    expect(second).not.toBe(first);
  });

  test("skips icons already chosen by the organizer", () => {
    expect(nextDefaultDivisionIcon(["smartphone"])).toBe("camera");
    expect(nextDefaultDivisionIcon(["camera", "smartphone"])).toBe("film");
    expect(nextDefaultDivisionIcon(["camera", "film"])).toBe("smartphone");
  });

  test("wraps around without repeating the last icon once all icons are used", () => {
    const next = nextDefaultDivisionIcon(DIVISION_ICONS);
    expect(next).not.toBe(DIVISION_ICONS[DIVISION_ICONS.length - 1]);
  });
});
