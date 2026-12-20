import { describe, expect, it } from "bun:test";
import {
  MIN_UPLOAD_COMMIT_MS,
  MIN_UPLOAD_SWEEP_MS,
  recordUploadCommitted,
  recordUploadCommitting,
  recordUploadProgress,
  startFocusUpload,
  tickUploadSweep,
} from "./FocusUpload.logic.ts";

describe("FocusUpload pacing", () => {
  it("paces a fast upload to the minimum sweep before committing and confirming", () => {
    let state = startFocusUpload(1000);

    // Fast network finishes transfer and commit within 150ms
    state = recordUploadProgress(state, 100);
    state = recordUploadCommitting(state, 1090);

    const committed = recordUploadCommitted(state, 1150);
    state = committed.state;

    expect(state.phase).toBe("uploading");
    expect(committed.confirmedNow).toBe(false);
    expect(committed.delayToConfirmMs).toBeNull();

    // Mid-sweep: display percent lags smoothly behind 100%
    const mid = tickUploadSweep(state, 1000 + MIN_UPLOAD_SWEEP_MS / 2);
    state = mid.state;

    expect(state.phase).toBe("uploading");
    expect(state.displayPercent).toBeGreaterThan(40);
    expect(state.displayPercent).toBeLessThan(95);
    expect(mid.delayToConfirmMs).toBeNull();

    // End of minimum sweep: enters committing and schedules the legible commit beat
    const end = tickUploadSweep(state, 1000 + MIN_UPLOAD_SWEEP_MS);
    state = end.state;

    expect(state.phase).toBe("committing");
    expect(state.displayPercent).toBe(100);
    expect(end.delayToConfirmMs).toBe(MIN_UPLOAD_COMMIT_MS);
  });

  it("tracks real progress 1:1 on slow uploads without adding extra delay after a slow commit", () => {
    let state = startFocusUpload(0);

    // Slow upload: real progress trails the sweep cap
    state = recordUploadProgress(state, 18);
    state = tickUploadSweep(state, 300).state;
    expect(state.displayPercent).toBe(18);

    // After MIN_UPLOAD_SWEEP_MS, display follows actualPercent directly
    state = recordUploadProgress(state, 64);
    state = tickUploadSweep(state, 1200).state;
    expect(state.displayPercent).toBe(64);
    expect(state.phase).toBe("uploading");

    // Transfer finishes at 2200ms and server starts committing
    state = recordUploadCommitting(state, 2200);
    expect(state.phase).toBe("committing");
    expect(state.displayPercent).toBe(100);

    // Server commit takes 350ms (> MIN_UPLOAD_COMMIT_MS): confirms immediately with zero extra wait
    const committed = recordUploadCommitted(state, 2550);
    expect(committed.confirmedNow).toBe(true);
    expect(committed.delayToConfirmMs).toBeNull();
    expect(committed.state.phase).toBe("confirmed");
  });

  it("tops up the remaining commit beat when a slow upload has an instant server commit", () => {
    let state = startFocusUpload(0);

    state = recordUploadProgress(state, 100);
    state = recordUploadCommitting(state, 1800);
    expect(state.phase).toBe("committing");

    const committed = recordUploadCommitted(state, 1860);
    expect(committed.confirmedNow).toBe(false);
    expect(committed.delayToConfirmMs).toBe(MIN_UPLOAD_COMMIT_MS - 60);
    expect(committed.state.phase).toBe("committing");
  });

  it("never moves displayPercent backward when progress updates arrive out of order", () => {
    let state = startFocusUpload(0);

    state = recordUploadProgress(state, 50);
    state = tickUploadSweep(state, 600).state;
    expect(state.displayPercent).toBe(50);

    state = recordUploadProgress(state, 30);
    state = tickUploadSweep(state, 700).state;
    expect(state.displayPercent).toBe(50);
  });
});
