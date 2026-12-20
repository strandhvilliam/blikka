import * as Schema from "effect/Schema";

export const MIN_UPLOAD_SWEEP_MS = 520;
export const MIN_UPLOAD_COMMIT_MS = 240;
export const CONFIRMED_HOLD_MS = 680;
export const LEAVING_TRANSITION_MS = 210;

export const FocusUploadPhaseSchema = Schema.Literals(["uploading", "committing", "confirmed", "leaving"]);

export type FocusUploadPhase = Schema.Schema.Type<typeof FocusUploadPhaseSchema>;

export const FocusUploadStateSchema = Schema.Struct({
  phase: FocusUploadPhaseSchema,
  actualPercent: Schema.Number,
  displayPercent: Schema.Number,
  startedAt: Schema.Number,
  commitStartedAt: Schema.NullOr(Schema.Number),
  serverCommitting: Schema.Boolean,
  committed: Schema.Boolean,
});

export type FocusUploadState = Schema.Schema.Type<typeof FocusUploadStateSchema>;

export const startFocusUpload = (now: number): FocusUploadState => ({
  phase: "uploading",
  actualPercent: 0,
  displayPercent: 0,
  startedAt: now,
  commitStartedAt: null,
  serverCommitting: false,
  committed: false,
});

export const easeUploadSweep = (progress: number): number => {
  const clamped = Math.max(0, Math.min(1, progress));

  return 1 - (1 - clamped) ** 1.8;
};

export const recordUploadProgress = (state: FocusUploadState, percent: number): FocusUploadState => {
  if (state.phase !== "uploading") {
    return state;
  }

  return {
    ...state,
    actualPercent: Math.max(state.actualPercent, Math.min(100, percent)),
  };
};

export const recordUploadCommitting = (state: FocusUploadState, now: number): FocusUploadState => {
  if (state.phase !== "uploading") {
    return state;
  }

  const sweepElapsed = Math.max(0, now - state.startedAt);

  if (sweepElapsed >= MIN_UPLOAD_SWEEP_MS) {
    return {
      ...state,
      phase: "committing",
      actualPercent: 100,
      displayPercent: 100,
      serverCommitting: true,
      commitStartedAt: now,
    };
  }

  return {
    ...state,
    actualPercent: 100,
    serverCommitting: true,
  };
};

export type CommitTransition = {
  readonly state: FocusUploadState;
  readonly delayToConfirmMs: number | null;
  readonly confirmedNow: boolean;
};

export type SweepTickResult = {
  readonly state: FocusUploadState;
  readonly delayToConfirmMs: number | null;
};

export const recordUploadCommitted = (state: FocusUploadState, now: number): CommitTransition => {
  if (state.phase === "confirmed" || state.phase === "leaving") {
    return { state, delayToConfirmMs: null, confirmedNow: false };
  }

  if (state.phase === "uploading") {
    const sweepElapsed = Math.max(0, now - state.startedAt);

    if (sweepElapsed >= MIN_UPLOAD_SWEEP_MS) {
      return {
        state: {
          ...state,
          phase: "committing",
          actualPercent: 100,
          displayPercent: 100,
          serverCommitting: true,
          committed: true,
          commitStartedAt: now,
        },
        delayToConfirmMs: MIN_UPLOAD_COMMIT_MS,
        confirmedNow: false,
      };
    }

    return {
      state: {
        ...state,
        actualPercent: 100,
        serverCommitting: true,
        committed: true,
      },
      delayToConfirmMs: null,
      confirmedNow: false,
    };
  }

  const commitElapsed = state.commitStartedAt !== null ? Math.max(0, now - state.commitStartedAt) : 0;
  const remaining = Math.max(0, MIN_UPLOAD_COMMIT_MS - commitElapsed);

  if (remaining === 0) {
    return {
      state: {
        ...state,
        phase: "confirmed",
        actualPercent: 100,
        displayPercent: 100,
        serverCommitting: true,
        committed: true,
      },
      delayToConfirmMs: null,
      confirmedNow: true,
    };
  }

  return {
    state: {
      ...state,
      actualPercent: 100,
      displayPercent: 100,
      serverCommitting: true,
      committed: true,
    },
    delayToConfirmMs: remaining,
    confirmedNow: false,
  };
};

export const tickUploadSweep = (state: FocusUploadState, now: number): SweepTickResult => {
  if (state.phase !== "uploading") {
    return { state, delayToConfirmMs: null };
  }

  const elapsed = Math.max(0, now - state.startedAt);
  const ratio = Math.min(1, elapsed / MIN_UPLOAD_SWEEP_MS);
  const sweepCap = easeUploadSweep(ratio) * 100;
  const target = state.committed ? 100 : state.actualPercent;
  const rawDisplay = target >= 100 && ratio >= 1 ? 100 : Math.min(target, sweepCap);
  const displayPercent = Math.max(state.displayPercent, rawDisplay);

  if (displayPercent >= 100 && (state.serverCommitting || state.committed)) {
    return {
      state: {
        ...state,
        phase: "committing",
        displayPercent: 100,
        commitStartedAt: now,
      },
      delayToConfirmMs: state.committed ? MIN_UPLOAD_COMMIT_MS : null,
    };
  }

  return {
    state: {
      ...state,
      displayPercent,
    },
    delayToConfirmMs: null,
  };
};
