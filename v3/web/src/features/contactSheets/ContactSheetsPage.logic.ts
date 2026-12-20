import {
  type ContactSheetConfig,
  type ContactSheetPreset,
  configFingerprint,
  presetMetaOf,
} from "@blikka/photos/contactSheet";

export const clampInt = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, Math.round(value)));

export const applyPreset = (config: ContactSheetConfig, preset: ContactSheetPreset): ContactSheetConfig => {
  if (config.preset === preset) {
    return config;
  }

  const meta = presetMetaOf(preset);

  if (preset === "custom") {
    return {
      ...config,
      preset,
    };
  }

  return {
    ...config,
    preset,
    landscape: meta.defaultLandscape,
  };
};

export const flipOrientation = (config: ContactSheetConfig): ContactSheetConfig => {
  if (config.preset === "square_1x1") {
    return config;
  }

  if (config.preset === "custom") {
    return {
      ...config,
      custom_width: config.custom_height,
      custom_height: config.custom_width,
      landscape: config.custom_height >= config.custom_width,
    };
  }

  return {
    ...config,
    landscape: !config.landscape,
  };
};

export const setOrientation = (config: ContactSheetConfig, landscape: boolean): ContactSheetConfig => {
  if (config.preset === "square_1x1") {
    return config;
  }

  if (config.preset === "custom") {
    const currentlyLandscape = config.custom_width >= config.custom_height;

    if (currentlyLandscape === landscape) {
      return config;
    }

    return {
      ...config,
      custom_width: config.custom_height,
      custom_height: config.custom_width,
      landscape,
    };
  }

  if (config.landscape === landscape) {
    return config;
  }

  return {
    ...config,
    landscape,
  };
};

export const parseClampedInt = (raw: string, fallback: number, min: number, max: number): number => {
  const parsed = Number.parseInt(raw, 10);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return clampInt(parsed, min, max);
};

export const stepColumns = (config: ContactSheetConfig, currentCols: number, delta: -1 | 1): ContactSheetConfig => {
  const base = config.columns ?? currentCols;

  return {
    ...config,
    columns: clampInt(base + delta, 1, 8),
  };
};

export const stepMaxPhotos = (config: ContactSheetConfig, frameCount: number, delta: -1 | 1): ContactSheetConfig => {
  const base = config.max_photos ?? Math.max(1, Math.min(64, frameCount));

  return {
    ...config,
    max_photos: clampInt(base + delta, 1, 64),
  };
};

export const parseDimensionInput = (raw: string, fallback: number): number => {
  const parsed = Number.parseInt(raw, 10);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return clampInt(parsed, 400, 8000);
};

export const isConfigDirty = (draft: ContactSheetConfig, saved: ContactSheetConfig): boolean =>
  configFingerprint(draft) !== configFingerprint(saved);

export const clampPageIndex = (pageIndex: number, pageCount: number): number =>
  Math.max(0, Math.min(Math.max(0, pageCount - 1), pageIndex));
