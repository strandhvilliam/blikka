import eventBycamera from "@/assets/landing/event-bycamera.jpg";
import eventFotomaraton from "@/assets/landing/event-fotomaraton.jpg";
import eventFujikina from "@/assets/landing/event-fujikina.jpg";
import heroCamera from "@/assets/landing/hero-camera.jpg";
import sampleArches from "@/assets/landing/sample-arches.jpg";
import sampleFacade from "@/assets/landing/sample-facade.jpg";
import sampleStreet from "@/assets/landing/sample-street.jpg";
import sampleTram from "@/assets/landing/sample-tram.jpg";
import type { Topic } from "@/api/topics.ts";

export type PreviewFrame = {
  readonly position: number;
  readonly topicName: string;
  readonly photoUrl: string | null;
};

const SAMPLE_PHOTOS: ReadonlyArray<string> = [
  sampleArches,
  sampleFacade,
  sampleStreet,
  sampleTram,
  eventFotomaraton,
  heroCamera,
  eventBycamera,
  eventFujikina,
];

const DEFAULT_SAMPLE_TOPICS: ReadonlyArray<string> = [
  "Morgonljus",
  "Skuggspel",
  "Rörelse",
  "Kontrast",
  "Spegling",
  "Gyllene timmen (Golden hour)",
  "Arkitektur",
  "Stilla stund",
  "Färgklick",
  "Linjer",
  "Möte",
  "Kvällsro",
];

export const buildSampleFrames = (topics: ReadonlyArray<Topic>): ReadonlyArray<PreviewFrame> => {
  const names = topics.length > 0 ? topics.map((topic) => topic.name) : DEFAULT_SAMPLE_TOPICS;

  return names.map((topicName, index) => ({
    position: index + 1,
    topicName,
    photoUrl: SAMPLE_PHOTOS[index % SAMPLE_PHOTOS.length] ?? null,
  }));
};
