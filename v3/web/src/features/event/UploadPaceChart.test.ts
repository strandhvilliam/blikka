import { createChartScene } from "@tanstack/charts";
import { describe, expect, it } from "bun:test";
import { mockMarathonSnapshot } from "./overviewMock.ts";
import { buildUploadPaceDefinition } from "./UploadPaceChart.tsx";

const snapshot = mockMarathonSnapshot({
  competitionId: "comp-1",
  topics: [],
  classes: [],
});

describe("buildUploadPaceDefinition", () => {
  it("compiles a valid bar scene for uploads and errors modes", () => {
    const uploadsScene = createChartScene(
      buildUploadPaceDefinition({
        pace: snapshot.pace,
        mode: "uploads",
        expectedPhotos: snapshot.metrics.expectedPhotos,
      }),
      { width: 640, height: 204 },
    );

    const errorsScene = createChartScene(
      buildUploadPaceDefinition({
        pace: snapshot.pace,
        mode: "errors",
        expectedPhotos: snapshot.metrics.expectedPhotos,
      }),
      { width: 640, height: 204 },
    );

    expect(uploadsScene.points.length).toBe(snapshot.pace.length);
    expect(errorsScene.points.length).toBe(snapshot.pace.length);
  });

  it("compiles a valid cumulative area and line scene up to the current window", () => {
    const activeCount = snapshot.pace.filter((bucket) => bucket.cumulative !== null).length;

    const scene = createChartScene(
      buildUploadPaceDefinition({
        pace: snapshot.pace,
        mode: "cumulative",
        expectedPhotos: snapshot.metrics.expectedPhotos,
      }),
      { width: 640, height: 204 },
    );

    expect(scene.points.length).toBeGreaterThanOrEqual(activeCount);
  });
});
