import { describe, expect, it } from "bun:test";
import {
  buildReadinessChecks,
  deriveClockReadout,
  deriveOverviewPhase,
  formatClockParts,
  formatMultiDaySpan,
} from "./OverviewIslands.logic.ts";

const now = new Date("2026-06-14T12:00:00Z");
const stamp = "2026-06-01T08:00:00Z";

const baseComp = {
  published_at: stamp,
  opens_at: "2026-06-14T08:00:00Z",
  closes_at: "2026-06-14T16:00:00Z",
  time_zone: "Europe/Stockholm",
};

describe("formatClockParts", () => {
  it("formats hours, minutes, and seconds with leading zeros", () => {
    expect(formatClockParts((6 * 3600 + 42 * 60 + 8) * 1000)).toEqual({
      hours: "06",
      minutes: "42",
      seconds: "08",
    });
  });

  it("clamps negative durations to zero", () => {
    expect(formatClockParts(-5000)).toEqual({
      hours: "00",
      minutes: "00",
      seconds: "00",
    });
  });
});

describe("formatMultiDaySpan", () => {
  it("formats spans over 48 hours cleanly into days and hours", () => {
    expect(formatMultiDaySpan((3 * 24 + 4) * 3600 * 1000)).toBe("3 days 4h");
    expect(formatMultiDaySpan(2 * 24 * 3600 * 1000)).toBe("2 days");
  });
});

describe("deriveOverviewPhase", () => {
  it("maps draft, upcoming, live, and closed cleanly", () => {
    expect(deriveOverviewPhase({ ...baseComp, published_at: null }, now)).toBe("draft");
    expect(deriveOverviewPhase({ ...baseComp, opens_at: "2026-06-15T08:00:00Z" }, now)).toBe("upcoming");
    expect(deriveOverviewPhase(baseComp, now)).toBe("live");
    expect(deriveOverviewPhase({ ...baseComp, closes_at: "2026-06-14T11:00:00Z" }, now)).toBe("closed");
  });
});

describe("deriveClockReadout", () => {
  it("computes remaining countdown and elapsed window progress while live", () => {
    const readout = deriveClockReadout({
      competition: baseComp,
      phase: "live",
      now,
      mode: "operations",
      sample: false,
      hasOpenRounds: false,
    });

    expect(readout.statusTone).toBe("live");
    expect(readout.parts).toEqual({ hours: "04", minutes: "00", seconds: "00" });
    expect(readout.progress?.pct).toBe(50);
    expect(readout.closesSoon).toBe(true);
  });

  it("falls back to elapsed time when live with no closing deadline", () => {
    const readout = deriveClockReadout({
      competition: { ...baseComp, closes_at: null },
      phase: "live",
      now,
      mode: "operations",
      sample: false,
      hasOpenRounds: false,
    });

    expect(readout.label).toBe("Elapsed");
    expect(readout.parts).toEqual({ hours: "04", minutes: "00", seconds: "00" });
    expect(readout.progress).toBeNull();
  });

  it("switches to Judging label when closed with open rounds", () => {
    const readout = deriveClockReadout({
      competition: { ...baseComp, closes_at: "2026-06-14T11:00:00Z" },
      phase: "closed",
      now,
      mode: "operations",
      sample: false,
      hasOpenRounds: true,
    });

    expect(readout.statusLabel).toBe("Judging");
    expect(readout.headline).toBe("Judging open");
  });
});

describe("buildReadinessChecks", () => {
  it("omits classes check for room mode and marks missing topics incomplete", () => {
    const checks = buildReadinessChecks({
      phase: "draft",
      mode: "room",
      topicsCount: 0,
      classesCount: 0,
      hasSchedule: false,
      published: false,
    });

    expect(checks.map((c) => c.id)).toEqual(["topics", "window", "publish"]);
    expect(checks[0]?.done).toBe(false);
    expect(checks[0]?.required).toBe(true);
  });
});
