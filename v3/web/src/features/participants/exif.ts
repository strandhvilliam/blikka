import type { Submission } from "@/api/participants.ts";

// The photo in the lightbox: its topic's place and name, and the submission.
export type Viewing = { position: number; name: string; submission: Submission };

const pick = <T>(items: ReadonlyArray<T>, seed: number): T =>
  // SAFETY: the index is the seed modulo the length, and every list passed here is non-empty.
  items[seed % items.length] as T;

const hash = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);

// shortcut: EXIF made up from the submission id stands in for the real thing, until uploads read it from the file
export function exifFor(submission: Submission) {
  const seed = hash(submission.id);

  return {
    // A participant shoots the day on one camera, so the stand-in keeps theirs.
    camera: pick(
      ["Fujifilm X-T5", "Sony A7 IV", "Canon EOS R6", "iPhone 15 Pro", "Nikon Z6 II", "Ricoh GR III"],
      hash(submission.participant_id),
    ),
    focal: pick([23, 24, 28, 35, 50, 85], seed >>> 3),
    aperture: pick(["1.8", "2", "2.8", "4", "5.6", "8"], seed >>> 6),
    shutter: pick(["1/30", "1/60", "1/125", "1/250", "1/500", "1/1000"], seed >>> 9),
    iso: pick([100, 200, 400, 800, 1600, 3200], seed >>> 12),
    takenAt: new Date(new Date(submission.created_at).getTime() - (((seed >>> 15) % 40) + 2) * 60_000),
    size: `${(6 + ((seed >>> 18) % 140) / 10).toFixed(1)} MB`,
  };
}
