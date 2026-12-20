import * as Schema from "effect/Schema";

export const ContactSheetPreset = Schema.Literals([
  "classic",
  "a3",
  "305x425",
  "a4",
  "editorial_4x5",
  "landscape_3x2",
  "square_1x1",
  "wide_16x9",
  "custom",
]);

export type ContactSheetPreset = typeof ContactSheetPreset.Type;

export const ContactSheetFitMode = Schema.Literals(["fit", "fill", "mat"]);

export type ContactSheetFitMode = typeof ContactSheetFitMode.Type;

export const ContactSheetCellAspect = Schema.Literals(["auto", "square", "photo_3x2", "portrait_4x5"]);

export type ContactSheetCellAspect = typeof ContactSheetCellAspect.Type;

export const ContactSheetCropAnchor = Schema.Literals(["top", "center", "bottom"]);

export type ContactSheetCropAnchor = typeof ContactSheetCropAnchor.Type;

export const ContactSheetHorizontalAlign = Schema.Literals(["left", "center", "right"]);

export type ContactSheetHorizontalAlign = typeof ContactSheetHorizontalAlign.Type;

export const ContactSheetVerticalAlign = Schema.Literals(["top", "center", "bottom"]);

export type ContactSheetVerticalAlign = typeof ContactSheetVerticalAlign.Type;

export const ContactSheetPaperColor = Schema.Literals(["white", "warm_paper", "stone", "charcoal", "obsidian"]);

export type ContactSheetPaperColor = typeof ContactSheetPaperColor.Type;

export const ContactSheetFontFamily = Schema.Literals(["sans", "mono"]);

export type ContactSheetFontFamily = typeof ContactSheetFontFamily.Type;

export const ContactSheetSponsorPlacement = Schema.Literals(["none", "footer", "cell"]);

export type ContactSheetSponsorPlacement = typeof ContactSheetSponsorPlacement.Type;

export const ContactSheetSponsorCellPosition = Schema.Literals([
  "bottom-right",
  "bottom-left",
  "top-right",
  "top-left",
  "center",
]);

export type ContactSheetSponsorCellPosition = typeof ContactSheetSponsorCellPosition.Type;

export const FONT_WEIGHT_OPTIONS: ReadonlyArray<{ readonly value: number; readonly label: string }> = [
  { value: 100, label: "Thin" },
  { value: 200, label: "ExtraLight" },
  { value: 300, label: "Light" },
  { value: 400, label: "Regular" },
  { value: 500, label: "Medium" },
  { value: 600, label: "Semibold" },
  { value: 700, label: "Bold" },
  { value: 800, label: "ExtraBold" },
];

export const fontWeightLabel = (weight: number): string =>
  FONT_WEIGHT_OPTIONS.find((entry) => entry.value === weight)?.label ?? String(weight);

export const ContactSheetConfig = Schema.Struct({
  preset: ContactSheetPreset,
  landscape: Schema.Boolean,
  custom_width: Schema.Int.check(Schema.isBetween({ minimum: 400, maximum: 8000 })),
  custom_height: Schema.Int.check(Schema.isBetween({ minimum: 400, maximum: 8000 })),
  columns: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 8 }))),
  max_photos: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 64 }))),
  margin: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 300 })),
  gap: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 160 })),
  corner_radius: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 64 })),
  fit_mode: ContactSheetFitMode,
  cell_aspect: ContactSheetCellAspect,
  crop_anchor: ContactSheetCropAnchor,
  fit_align_x: ContactSheetHorizontalAlign,
  fit_align_y: ContactSheetVerticalAlign,
  paper: ContactSheetPaperColor,
  label_font_family: ContactSheetFontFamily,
  label_font_size: Schema.Finite.check(Schema.isBetween({ minimum: 4, maximum: 18 })),
  label_font_weight: Schema.Int.check(Schema.isBetween({ minimum: 100, maximum: 800 })),
  reference_font_family: ContactSheetFontFamily,
  reference_font_size: Schema.Finite.check(Schema.isBetween({ minimum: 12, maximum: 64 })),
  reference_font_weight: Schema.Int.check(Schema.isBetween({ minimum: 100, maximum: 800 })),
  show_labels: Schema.Boolean,
  show_reference: Schema.Boolean,
  sponsor_placement: ContactSheetSponsorPlacement,
  sponsor_cell_position: ContactSheetSponsorCellPosition,
}).annotate({ identifier: "ContactSheetConfig" });

export type ContactSheetConfig = typeof ContactSheetConfig.Type;

export const DEFAULT_CONTACT_SHEET_CONFIG: ContactSheetConfig = {
  preset: "classic",
  landscape: true,
  custom_width: 3986,
  custom_height: 2657,
  columns: null,
  max_photos: null,
  margin: 40,
  gap: 32,
  corner_radius: 0,
  fit_mode: "fit",
  cell_aspect: "auto",
  crop_anchor: "center",
  fit_align_x: "center",
  fit_align_y: "center",
  paper: "white",
  label_font_family: "sans",
  label_font_size: 7,
  label_font_weight: 500,
  reference_font_family: "sans",
  reference_font_size: 31,
  reference_font_weight: 700,
  show_labels: true,
  show_reference: true,
  sponsor_placement: "footer",
  sponsor_cell_position: "bottom-right",
};

export const resolveContactSheetConfig = (
  config: Partial<ContactSheetConfig> | null | undefined,
): ContactSheetConfig => {
  if (!config) {
    return DEFAULT_CONTACT_SHEET_CONFIG;
  }

  return {
    preset: config.preset ?? DEFAULT_CONTACT_SHEET_CONFIG.preset,
    landscape: config.landscape ?? DEFAULT_CONTACT_SHEET_CONFIG.landscape,
    custom_width: config.custom_width ?? DEFAULT_CONTACT_SHEET_CONFIG.custom_width,
    custom_height: config.custom_height ?? DEFAULT_CONTACT_SHEET_CONFIG.custom_height,
    columns: config.columns !== undefined ? config.columns : DEFAULT_CONTACT_SHEET_CONFIG.columns,
    max_photos: config.max_photos !== undefined ? config.max_photos : DEFAULT_CONTACT_SHEET_CONFIG.max_photos,
    margin: config.margin ?? DEFAULT_CONTACT_SHEET_CONFIG.margin,
    gap: config.gap ?? DEFAULT_CONTACT_SHEET_CONFIG.gap,
    corner_radius: config.corner_radius ?? DEFAULT_CONTACT_SHEET_CONFIG.corner_radius,
    fit_mode: config.fit_mode ?? DEFAULT_CONTACT_SHEET_CONFIG.fit_mode,
    cell_aspect: config.cell_aspect ?? DEFAULT_CONTACT_SHEET_CONFIG.cell_aspect,
    crop_anchor: config.crop_anchor ?? DEFAULT_CONTACT_SHEET_CONFIG.crop_anchor,
    fit_align_x: config.fit_align_x ?? DEFAULT_CONTACT_SHEET_CONFIG.fit_align_x,
    fit_align_y: config.fit_align_y ?? DEFAULT_CONTACT_SHEET_CONFIG.fit_align_y,
    paper: config.paper ?? DEFAULT_CONTACT_SHEET_CONFIG.paper,
    label_font_family: config.label_font_family ?? DEFAULT_CONTACT_SHEET_CONFIG.label_font_family,
    label_font_size: config.label_font_size ?? DEFAULT_CONTACT_SHEET_CONFIG.label_font_size,
    label_font_weight: config.label_font_weight ?? DEFAULT_CONTACT_SHEET_CONFIG.label_font_weight,
    reference_font_family: config.reference_font_family ?? DEFAULT_CONTACT_SHEET_CONFIG.reference_font_family,
    reference_font_size: config.reference_font_size ?? DEFAULT_CONTACT_SHEET_CONFIG.reference_font_size,
    reference_font_weight: config.reference_font_weight ?? DEFAULT_CONTACT_SHEET_CONFIG.reference_font_weight,
    show_labels: config.show_labels ?? DEFAULT_CONTACT_SHEET_CONFIG.show_labels,
    show_reference: config.show_reference ?? DEFAULT_CONTACT_SHEET_CONFIG.show_reference,
    sponsor_placement: config.sponsor_placement ?? DEFAULT_CONTACT_SHEET_CONFIG.sponsor_placement,
    sponsor_cell_position: config.sponsor_cell_position ?? DEFAULT_CONTACT_SHEET_CONFIG.sponsor_cell_position,
  };
};

export type ContactSheetPresetMeta = {
  readonly value: ContactSheetPreset;
  readonly label: string;
  readonly baseWidth: number;
  readonly baseHeight: number;
  readonly defaultLandscape: boolean;
};

export const CONTACT_SHEET_PRESETS: ReadonlyArray<ContactSheetPresetMeta> = [
  { value: "classic", label: "Classic", baseWidth: 3986, baseHeight: 2657, defaultLandscape: true },
  { value: "a3", label: "A3", baseWidth: 4961, baseHeight: 3508, defaultLandscape: true },
  { value: "305x425", label: "305×425", baseWidth: 5020, baseHeight: 3602, defaultLandscape: true },
  { value: "a4", label: "A4", baseWidth: 2480, baseHeight: 3508, defaultLandscape: false },
  { value: "editorial_4x5", label: "4:5", baseWidth: 2400, baseHeight: 3000, defaultLandscape: false },
  { value: "landscape_3x2", label: "3:2", baseWidth: 3000, baseHeight: 2000, defaultLandscape: true },
  { value: "square_1x1", label: "1:1", baseWidth: 2400, baseHeight: 2400, defaultLandscape: false },
  { value: "wide_16x9", label: "16:9", baseWidth: 3840, baseHeight: 2160, defaultLandscape: true },
  { value: "custom", label: "Custom", baseWidth: 3986, baseHeight: 2657, defaultLandscape: true },
];

export const presetMetaOf = (preset: ContactSheetPreset): ContactSheetPresetMeta =>
  CONTACT_SHEET_PRESETS.find((entry) => entry.value === preset) ?? CONTACT_SHEET_PRESETS[0]!;

export type PaperPalette = {
  readonly value: ContactSheetPaperColor;
  readonly label: string;
  readonly fill: string;
  readonly mat: string;
  readonly matBorder: string;
  readonly caption: string;
  readonly mutedCaption: string;
  readonly reference: string;
  readonly isDark: boolean;
};

export const PAPER_PALETTES: Readonly<Record<ContactSheetPaperColor, PaperPalette>> = {
  white: {
    value: "white",
    label: "White",
    fill: "#ffffff",
    mat: "#f7f7f5",
    matBorder: "#e8e8e5",
    caption: "#111111",
    mutedCaption: "#9a9892",
    reference: "#000000",
    isDark: false,
  },
  warm_paper: {
    value: "warm_paper",
    label: "Warm paper",
    fill: "#f6f4ef",
    mat: "#eeebe4",
    matBorder: "#dfdbd2",
    caption: "#22201d",
    mutedCaption: "#8f8b82",
    reference: "#161513",
    isDark: false,
  },
  stone: {
    value: "stone",
    label: "Stone",
    fill: "#e8e7e3",
    mat: "#deddd8",
    matBorder: "#cdccc6",
    caption: "#22211e",
    mutedCaption: "#828078",
    reference: "#161513",
    isDark: false,
  },
  charcoal: {
    value: "charcoal",
    label: "Charcoal",
    fill: "#18181a",
    mat: "#202023",
    matBorder: "#2e2e32",
    caption: "#d4d4da",
    mutedCaption: "#7c7c86",
    reference: "#f4f4f6",
    isDark: true,
  },
  obsidian: {
    value: "obsidian",
    label: "Black",
    fill: "#0a0a0b",
    mat: "#131315",
    matBorder: "#222226",
    caption: "#cfcfd6",
    mutedCaption: "#72727c",
    reference: "#ffffff",
    isDark: true,
  },
};

export const PAPER_PALETTE_LIST: ReadonlyArray<PaperPalette> = [
  PAPER_PALETTES.white,
  PAPER_PALETTES.warm_paper,
  PAPER_PALETTES.stone,
  PAPER_PALETTES.charcoal,
  PAPER_PALETTES.obsidian,
];

export type SheetDimensions = {
  readonly width: number;
  readonly height: number;
};

export const sheetDimensionsOf = (config: ContactSheetConfig): SheetDimensions => {
  if (config.preset === "custom") {
    return {
      width: Math.max(400, Math.min(8000, Math.round(config.custom_width))),
      height: Math.max(400, Math.min(8000, Math.round(config.custom_height))),
    };
  }

  const meta = presetMetaOf(config.preset);

  if (config.preset === "square_1x1") {
    return { width: meta.baseWidth, height: meta.baseHeight };
  }

  const longSide = Math.max(meta.baseWidth, meta.baseHeight);
  const shortSide = Math.min(meta.baseWidth, meta.baseHeight);

  return config.landscape ? { width: longSide, height: shortSide } : { width: shortSide, height: longSide };
};

export const cellAspectRatioOf = (aspect: ContactSheetCellAspect): number | null => {
  if (aspect === "square") {
    return 1;
  }

  if (aspect === "photo_3x2") {
    return 1.5;
  }

  if (aspect === "portrait_4x5") {
    return 0.8;
  }

  return null;
};

export const configFingerprint = (config: ContactSheetConfig, sponsorFingerprint = ""): string => {
  const canonical = JSON.stringify({
    preset: config.preset,
    landscape: config.landscape,
    custom_width: config.custom_width,
    custom_height: config.custom_height,
    columns: config.columns,
    max_photos: config.max_photos,
    margin: config.margin,
    gap: config.gap,
    corner_radius: config.corner_radius,
    fit_mode: config.fit_mode,
    cell_aspect: config.cell_aspect,
    crop_anchor: config.crop_anchor,
    fit_align_x: config.fit_align_x,
    fit_align_y: config.fit_align_y,
    paper: config.paper,
    label_font_family: config.label_font_family,
    label_font_size: config.label_font_size,
    label_font_weight: config.label_font_weight,
    reference_font_family: config.reference_font_family,
    reference_font_size: config.reference_font_size,
    reference_font_weight: config.reference_font_weight,
    show_labels: config.show_labels,
    show_reference: config.show_reference,
    sponsor_placement: config.sponsor_placement,
    sponsor_cell_position: config.sponsor_cell_position,
    sponsor_fingerprint: sponsorFingerprint,
  });

  // 64-bit FNV-1a split into two 32-bit lanes for a clean 16-char hex fingerprint.
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;

  for (let index = 0; index < canonical.length; index += 1) {
    const code = canonical.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 0x01000193);
    h2 = Math.imul(h2 ^ (code + index), 0x01000193);
  }

  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
};

const TRAILING_PARENTHETICAL = /^(.*\S)\s*\(([^()]+)\)$/;
const FOOTNOTE_MARKER = "*";
const FOOTNOTE_COLUMNS = 2;
const FOOTNOTE_LINE_HEIGHT_FACTOR = 1.35;
const FOOTNOTE_COLUMN_GUTTER_EM = 2;

export type TopicNoteSplit = {
  readonly caption: string;
  readonly note: string | null;
};

export const splitTopicNote = (name: string): TopicNoteSplit => {
  const trimmed = name.trim();
  const match = TRAILING_PARENTHETICAL.exec(trimmed);
  const caption = match?.[1];
  const note = match?.[2]?.trim();

  if (!caption || !note) {
    return { caption: trimmed, note: null };
  }

  return { caption, note };
};

const estimateEmWidth = (text: string, mono: boolean): number => {
  if (mono) {
    return text.length * 0.62;
  }

  let em = 0;

  for (const character of text) {
    if (/[\p{Lu}\d]/u.test(character)) {
      em += 0.62;
    } else if (/\p{Ll}/u.test(character)) {
      em += 0.5;
    } else {
      em += 0.3;
    }
  }

  return em;
};

const PX_PER_PT = 300 / 72;

export const RectF = Schema.Struct({
  x: Schema.Finite,
  y: Schema.Finite,
  w: Schema.Finite,
  h: Schema.Finite,
});

export type RectF = typeof RectF.Type;

export const ComputedFootnote = Schema.Struct({
  left: Schema.Finite,
  top: Schema.Finite,
  text: Schema.String,
});

export type ComputedFootnote = typeof ComputedFootnote.Type;

export const ComputedCell = Schema.Struct({
  frameIndex: Schema.Int,
  position: Schema.Int,
  frameRect: RectF,
  imageBox: RectF,
  matPadding: Schema.Finite,
  captionRect: Schema.NullOr(RectF),
  label: Schema.NullOr(Schema.String),
});

export type ComputedCell = typeof ComputedCell.Type;

export const ComputedPage = Schema.Struct({
  cells: Schema.Array(ComputedCell),
  footnotes: Schema.Array(ComputedFootnote),
  sponsorCell: Schema.NullOr(RectF),
  sponsorFooter: Schema.NullOr(RectF),
});

export type ComputedPage = typeof ComputedPage.Type;

export const ComputedContactSheetLayout = Schema.Struct({
  sheetWidth: Schema.Int,
  sheetHeight: Schema.Int,
  cols: Schema.Int,
  rows: Schema.Int,
  labelFontSize: Schema.Finite,
  referenceFontSize: Schema.Finite,
  referenceRightInset: Schema.Finite,
  referenceBottomInset: Schema.Finite,
  pages: Schema.Array(ComputedPage),
});

export type ComputedContactSheetLayout = typeof ComputedContactSheetLayout.Type;

export type LayoutFrameInput = {
  readonly position: number;
  readonly topicName: string;
};

export type ContactSheetLayoutOptions = {
  readonly sponsorCount?: number | undefined;
};

type GridSize = {
  readonly cols: number;
  readonly rows: number;
};

const autoGridFor = (count: number): GridSize => {
  if (count <= 9) {
    return { cols: 3, rows: 3 };
  }

  if (count <= 16) {
    return { cols: 4, rows: 4 };
  }

  return { cols: 5, rows: 5 };
};

type GridCoords = {
  readonly row: number;
  readonly col: number;
};

const sponsorCellCoords = (position: ContactSheetSponsorCellPosition, cols: number, rows: number): GridCoords => {
  switch (position) {
    case "top-left":
      return { row: 0, col: 0 };
    case "top-right":
      return { row: 0, col: Math.max(0, cols - 1) };
    case "center":
      return { row: Math.floor(Math.max(0, rows - 1) / 2), col: Math.floor(Math.max(0, cols - 1) / 2) };
    case "bottom-left":
      return { row: Math.max(0, rows - 1), col: 0 };
    case "bottom-right":
      return { row: Math.max(0, rows - 1), col: Math.max(0, cols - 1) };
  }
};

export const computeContactSheetLayout = (
  config: ContactSheetConfig,
  frames: ReadonlyArray<LayoutFrameInput>,
  reference: string,
  options?: ContactSheetLayoutOptions,
): ComputedContactSheetLayout => {
  const { width: sheetWidth, height: sheetHeight } = sheetDimensionsOf(config);
  const minSide = Math.min(sheetWidth, sheetHeight);
  const margin = Math.min(config.margin, Math.round(minSide * 0.25));
  const gap = Math.min(config.gap, Math.round(minSide * 0.12));

  const hasSponsors = (options?.sponsorCount ?? 0) > 0 && config.sponsor_placement !== "none";
  const useSponsorCell = hasSponsors && config.sponsor_placement === "cell";
  const useSponsorFooter = hasSponsors && config.sponsor_placement === "footer";

  const maxAutoSlots = useSponsorCell ? 24 : 25;

  const perPage =
    config.max_photos !== null
      ? Math.max(1, config.max_photos)
      : config.columns === null && frames.length > maxAutoSlots
        ? maxAutoSlots
        : Math.max(1, frames.length);

  const pageCount = Math.max(1, Math.ceil(frames.length / perPage));
  const firstSliceLen = Math.min(frames.length, perPage);
  const firstSlotCount = firstSliceLen + (useSponsorCell ? 1 : 0);

  const { cols, rows } =
    config.columns !== null
      ? {
          cols: Math.max(1, Math.min(8, config.columns)),
          rows: Math.max(1, Math.ceil(Math.max(1, firstSlotCount) / Math.max(1, Math.min(8, config.columns)))),
        }
      : autoGridFor(firstSlotCount);

  const labelIsMono = config.label_font_family === "mono";
  const refIsMono = config.reference_font_family === "mono";
  const labelFontSize = Math.round(config.label_font_size * PX_PER_PT * 10) / 10;
  const captionGap = config.show_labels ? Math.max(6, Math.round(labelFontSize * 0.26)) : 0;
  const captionHeight = config.show_labels ? Math.round(labelFontSize * 1.45) : 0;
  const captionTotal = captionHeight + captionGap;

  const trimmedRef = config.show_reference ? reference.trim() : "";
  const hasRef = trimmedRef.length > 0;
  const refBottomInset = Math.max(24, Math.round(minSide * 0.014));
  const refRightInset = Math.max(margin, Math.round(sheetWidth * 0.016));
  const baseRefFontSize = Math.round(config.reference_font_size * PX_PER_PT * 10) / 10;
  const maxRefWidth = Math.round(sheetWidth * 0.45);
  const estRefWidth = Math.max(1, estimateEmWidth(trimmedRef, refIsMono)) * baseRefFontSize;

  const referenceFontSize =
    hasRef && estRefWidth > maxRefWidth
      ? Math.max(28, Math.floor((baseRefFontSize * maxRefWidth) / estRefWidth))
      : baseRefFontSize;

  const footnoteLineHeight = Math.round(labelFontSize * FOOTNOTE_LINE_HEIGHT_FACTOR);
  const sponsorFooterHeight = useSponsorFooter ? Math.round(Math.max(48, Math.min(140, minSide * 0.036))) : 0;
  const sponsorFooterGap = useSponsorFooter ? Math.round(Math.max(12, minSide * 0.006)) : 0;
  const pages: Array<ComputedPage> = [];

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const start = pageIndex * perPage;
    const end = Math.min(frames.length, start + perPage);
    const slice = frames.slice(start, end);

    const rawFootnotes: Array<{ readonly text: string }> = [];

    if (config.show_labels) {
      for (const frame of slice) {
        const { note } = splitTopicNote(frame.topicName);

        if (note) {
          rawFootnotes.push({ text: `${FOOTNOTE_MARKER} ${frame.position} - ${note}` });
        }
      }
    }

    const footnoteRows = rawFootnotes.length > 0 ? Math.ceil(rawFootnotes.length / FOOTNOTE_COLUMNS) : 0;
    const footnoteBlockHeight = footnoteRows * footnoteLineHeight;
    const refReserve = hasRef ? Math.round(referenceFontSize * 1.15) + refBottomInset : 0;

    const sponsorFooterReserve = useSponsorFooter ? sponsorFooterHeight + refBottomInset + sponsorFooterGap : 0;

    const footnoteReserve =
      footnoteBlockHeight > 0
        ? footnoteBlockHeight + refBottomInset + 16 + (useSponsorFooter ? sponsorFooterHeight + sponsorFooterGap : 0)
        : 0;

    const bottomReserve = Math.max(margin, refReserve, sponsorFooterReserve, footnoteReserve);

    const innerW = Math.max(64, sheetWidth - margin * 2);
    const innerH = Math.max(64, sheetHeight - margin - bottomReserve);

    const pageSlotCount = slice.length + (useSponsorCell ? 1 : 0);
    const pageRows = config.columns !== null ? Math.max(1, Math.ceil(Math.max(1, pageSlotCount) / cols)) : rows;
    const totalGapX = gap * Math.max(0, cols - 1);
    const totalGapY = gap * Math.max(0, pageRows - 1);
    const availW = Math.max(32, innerW - totalGapX);
    const availH = Math.max(32, innerH - totalGapY);

    const targetRatio = cellAspectRatioOf(config.cell_aspect);
    const maxCellW = availW / cols;
    const maxImgH = Math.max(24, availH / pageRows - captionTotal);

    let frameW: number;
    let frameH: number;

    if (targetRatio === null) {
      frameW = maxCellW;
      frameH = maxImgH;
    } else {
      const hFromW = maxCellW / targetRatio;

      if (hFromW <= maxImgH) {
        frameW = maxCellW;
        frameH = Math.max(24, hFromW);
      } else {
        frameW = Math.max(24, maxImgH * targetRatio);
        frameH = maxImgH;
      }
    }

    const cellH = frameH + captionTotal;
    const gridW = frameW * cols + totalGapX;
    const gridH = cellH * pageRows + totalGapY;
    const originX = (sheetWidth - gridW) * 0.5;
    const originY = margin + (innerH - gridH) * 0.5;

    const cells: Array<ComputedCell> = [];
    let sponsorCell: RectF | null = null;
    const sponsorTarget = useSponsorCell ? sponsorCellCoords(config.sponsor_cell_position, cols, pageRows) : null;
    let nextFrameSlot = 0;

    for (let r = 0; r < pageRows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const x = originX + c * (frameW + gap);
        const y = originY + r * (cellH + gap);

        if (sponsorTarget !== null && r === sponsorTarget.row && c === sponsorTarget.col) {
          sponsorCell = { x, y, w: frameW, h: frameH };
          continue;
        }

        if (nextFrameSlot >= slice.length) {
          continue;
        }

        const frame = slice[nextFrameSlot]!;
        const frameRect: RectF = { x, y, w: frameW, h: frameH };

        const matPadding =
          config.fit_mode === "mat" ? Math.round(Math.max(10, Math.min(48, Math.min(frameW, frameH) * 0.065))) : 0;

        const imageBox: RectF =
          matPadding > 0
            ? {
                x: x + matPadding,
                y: y + matPadding,
                w: Math.max(16, frameW - matPadding * 2),
                h: Math.max(16, frameH - matPadding * 2),
              }
            : frameRect;

        const { caption, note } = splitTopicNote(frame.topicName);
        const label = config.show_labels ? `${frame.position} - ${caption}${note ? ` ${FOOTNOTE_MARKER}` : ""}` : null;

        const captionRect: RectF | null = config.show_labels
          ? { x, y: y + frameH + captionGap, w: frameW, h: captionHeight }
          : null;

        cells.push({
          frameIndex: start + nextFrameSlot,
          position: frame.position,
          frameRect,
          imageBox,
          matPadding,
          captionRect,
          label,
        });

        nextFrameSlot += 1;
      }
    }

    const refSpaceW = hasRef ? Math.round(Math.max(estRefWidth + refRightInset + 32, sheetWidth * 0.2)) : 0;

    const sponsorFooter: RectF | null = useSponsorFooter
      ? {
          x: margin,
          y: sheetHeight - refBottomInset - sponsorFooterHeight,
          w: Math.max(120, sheetWidth - margin * 2 - refSpaceW),
          h: sponsorFooterHeight,
        }
      : null;

    const footnotes: Array<ComputedFootnote> = [];

    if (rawFootnotes.length > 0) {
      const totalFootW = Math.max(100, sheetWidth - refSpaceW - margin * 2);
      const colGutter = labelFontSize * FOOTNOTE_COLUMN_GUTTER_EM;
      const evenSplit = Math.floor((totalFootW - colGutter * (FOOTNOTE_COLUMNS - 1)) / FOOTNOTE_COLUMNS);

      let widest = 0;

      for (const note of rawFootnotes) {
        const w = Math.ceil(estimateEmWidth(note.text, labelIsMono) * labelFontSize);

        if (w > widest) {
          widest = w;
        }
      }

      const colW = Math.min(evenSplit, widest);

      const blockTop =
        sheetHeight -
        refBottomInset -
        footnoteBlockHeight -
        (useSponsorFooter ? sponsorFooterHeight + sponsorFooterGap : 0);

      for (let idx = 0; idx < rawFootnotes.length; idx += 1) {
        const col = Math.floor(idx / footnoteRows);
        const row = idx % footnoteRows;

        footnotes.push({
          left: margin + col * (colW + colGutter),
          top: blockTop + row * footnoteLineHeight,
          text: rawFootnotes[idx]!.text,
        });
      }
    }

    pages.push({ cells, footnotes, sponsorCell, sponsorFooter });
  }

  return {
    sheetWidth,
    sheetHeight,
    cols,
    rows,
    labelFontSize,
    referenceFontSize,
    referenceRightInset: refRightInset,
    referenceBottomInset: refBottomInset,
    pages,
  };
};
