import * as Schema from "effect/Schema";

export const MAX_PHOTO_BYTES = 100 * 1024 * 1024;

export const PREFIX_BYTES = 131_072;
export const JPEG_EXTENDED_PREFIX_BYTES = 262_144;
export const SUFFIX_BYTES = 65_536;

export const DetectedImageType = Schema.Literals(["image/jpeg", "image/png", "image/webp", "image/heic"]);

export type DetectedImageType = typeof DetectedImageType.Type;

export const AllowedContentType = Schema.Literals([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export type AllowedContentType = typeof AllowedContentType.Type;

export const PhotoExif = Schema.Struct({
  // Camera & optics
  camera: Schema.NullOr(Schema.String),
  make: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
  lens: Schema.NullOr(Schema.String),
  lens_make: Schema.optionalKey(Schema.NullOr(Schema.String)),
  lens_spec: Schema.optionalKey(Schema.NullOr(Schema.String)),
  lens_serial_number: Schema.optionalKey(Schema.NullOr(Schema.String)),
  body_serial_number: Schema.optionalKey(Schema.NullOr(Schema.String)),

  // Exposure & focus
  focal_length: Schema.NullOr(Schema.Finite),
  focal_length_35mm: Schema.NullOr(Schema.Int),
  aperture: Schema.NullOr(Schema.Finite),
  max_aperture: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  shutter_speed: Schema.NullOr(Schema.String),
  iso: Schema.NullOr(Schema.Int),
  exposure_bias: Schema.NullOr(Schema.Finite),
  exposure_program: Schema.optionalKey(Schema.NullOr(Schema.String)),
  exposure_mode: Schema.optionalKey(Schema.NullOr(Schema.String)),
  metering_mode: Schema.optionalKey(Schema.NullOr(Schema.String)),
  flash: Schema.NullOr(Schema.String),
  flash_fired: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
  white_balance: Schema.NullOr(Schema.String),
  light_source: Schema.optionalKey(Schema.NullOr(Schema.String)),
  subject_distance_m: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  subject_distance_range: Schema.optionalKey(Schema.NullOr(Schema.String)),
  digital_zoom_ratio: Schema.optionalKey(Schema.NullOr(Schema.Finite)),

  // Color & in-camera rendering
  color_space: Schema.optionalKey(Schema.NullOr(Schema.String)),
  bit_depth: Schema.optionalKey(Schema.NullOr(Schema.Int)),
  scene_capture_type: Schema.optionalKey(Schema.NullOr(Schema.String)),
  custom_rendered: Schema.optionalKey(Schema.NullOr(Schema.String)),
  composite_image: Schema.optionalKey(Schema.NullOr(Schema.String)),
  contrast: Schema.optionalKey(Schema.NullOr(Schema.String)),
  saturation: Schema.optionalKey(Schema.NullOr(Schema.String)),
  sharpness: Schema.optionalKey(Schema.NullOr(Schema.String)),
  gain_control: Schema.optionalKey(Schema.NullOr(Schema.String)),

  // Timestamps
  taken_at: Schema.NullOr(Schema.String),
  raw_taken_at: Schema.NullOr(Schema.String),
  offset_time: Schema.optionalKey(Schema.NullOr(Schema.String)),
  modified_at: Schema.optionalKey(Schema.NullOr(Schema.String)),

  // Software & provenance
  software: Schema.NullOr(Schema.String),
  xmp_creator_tool: Schema.optionalKey(Schema.NullOr(Schema.String)),
  xmp_edited: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
  digital_source_type: Schema.optionalKey(Schema.NullOr(Schema.String)),

  // Creator & caption
  artist: Schema.optionalKey(Schema.NullOr(Schema.String)),
  copyright: Schema.optionalKey(Schema.NullOr(Schema.String)),
  description: Schema.optionalKey(Schema.NullOr(Schema.String)),

  // Dimensions & metadata
  width: Schema.NullOr(Schema.Int),
  height: Schema.NullOr(Schema.Int),
  exif_width: Schema.optionalKey(Schema.NullOr(Schema.Int)),
  exif_height: Schema.optionalKey(Schema.NullOr(Schema.Int)),
  orientation: Schema.NullOr(Schema.Int),
  exif_tag_count: Schema.optionalKey(Schema.NullOr(Schema.Int)),
}).annotate({ identifier: "PhotoExif" });

export type PhotoExif = typeof PhotoExif.Type;

export const hasCameraExif = (exif: PhotoExif | null): boolean =>
  exif !== null &&
  (exif.camera !== null ||
    exif.make !== null ||
    exif.model !== null ||
    exif.taken_at !== null ||
    exif.raw_taken_at !== null ||
    exif.focal_length !== null ||
    exif.aperture !== null ||
    exif.shutter_speed !== null ||
    exif.iso !== null);
