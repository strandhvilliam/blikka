import morningDoorway from "@/assets/contact-sheet/01-morning-doorway.jpg";
import wallShadow from "@/assets/contact-sheet/02-wall-shadow.jpg";
import plazaTram from "@/assets/contact-sheet/03-plaza-tram.jpg";
import bridgeWalker from "@/assets/contact-sheet/04-bridge-walker.jpg";
import mistyBoats from "@/assets/contact-sheet/05-misty-boats.jpg";
import cafeAwning from "@/assets/contact-sheet/06-cafe-awning.jpg";
import canalStreet from "@/assets/contact-sheet/07-canal-street.jpg";
import coffeeCamera from "@/assets/contact-sheet/08-coffee-camera.jpg";
import cityTram from "@/assets/contact-sheet/09-city-tram.jpg";
import coastalMeadow from "@/assets/contact-sheet/10-coastal-meadow.jpg";
import townSquare from "@/assets/contact-sheet/11-town-square.jpg";
import calmJetty from "@/assets/contact-sheet/12-calm-jetty.jpg";
import type { Topic } from "@/api/topics.ts";

export type PreviewFrame = {
  readonly position: number;
  readonly topicName: string;
  readonly photoUrl: string | null;
};

const SAMPLE_PHOTOS: ReadonlyArray<string> = [
  morningDoorway,
  wallShadow,
  plazaTram,
  bridgeWalker,
  mistyBoats,
  cafeAwning,
  canalStreet,
  coffeeCamera,
  cityTram,
  coastalMeadow,
  townSquare,
  calmJetty,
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
