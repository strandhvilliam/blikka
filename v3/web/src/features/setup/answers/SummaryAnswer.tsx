import { SetupPreview } from "@/components/SetupPreview.tsx";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

export function SummaryAnswer({ draft, frame, next }: StepProps) {
  return (
    <SetupFrame
      {...frame}
      question="Review your event"
      hint="Check the details to make sure everything looks right. You can still change anything later in Settings."
      preview={<SetupPreview draft={draft} showLabel={false} />}
      complete
      submit={() => next()}
    />
  );
}
