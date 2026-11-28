import type { Competition } from "@/api/competitions.ts";
import type { Topic } from "@/api/topics.ts";
import type { SetupDraft } from "@/features/setup/SetupPreview.tsx";
import type { SetupFrameProps } from "../SetupFrame.tsx";
import type { Answers } from "../setup.logic.ts";

// What every step of the setup gets: the event as saved, the preview drawn from it, the frame's navigation, and
// next, which moves on once the step has saved, with its answers when they change which steps follow.
export type StepProps = {
  competition: Competition;
  topics: Array<Topic>;
  saved: Answers;
  draft: SetupDraft;
  frame: Pick<SetupFrameProps, "progress" | "exit" | "direction" | "back" | "skip" | "action">;
  next: (answers?: Answers) => Promise<void>;
};
