import { IconLink } from "@tabler/icons-react";
import { Input } from "@ui-sdk/react/input";
import { type SetupDraft, SetupPreview } from "@/features/setup/SetupPreview.tsx";
import { slugOf } from "@/lib/slug.ts";
import { SetupFrame, type SetupFrameProps } from "./SetupFrame.tsx";

export function EventNameStep({
  value,
  onChange,
  draft,
  submit,
  ...frame
}: Pick<SetupFrameProps, "progress" | "exit" | "direction" | "submit"> & {
  value: string;
  onChange: (name: string) => void;
  draft: SetupDraft;
}) {
  return (
    <SetupFrame
      {...frame}
      question="What's the event called?"
      hint="Participants see it, and the event's link is made from it."
      complete={!!value.trim()}
      submit={submit}
      preview={<SetupPreview draft={{ ...draft, name: value }} />}
    >
      {(labelId) => (
        <div className="flex flex-col gap-2">
          <Input
            aria-labelledby={labelId}
            autoFocus
            autoComplete="off"
            placeholder="Summer Photo Walk"
            required
            maxLength={100}
            data-event-name-input
            className="py-3 text-lg"
            value={value}
            onValueChange={onChange}
          />
          <p className="flex min-h-5 min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            {value.trim() && (
              <>
                <IconLink aria-hidden className="size-4 shrink-0" />
                <span className="sr-only">Link:</span>
                <span className="truncate font-mono text-xs">/e/{slugOf(value)}</span>
              </>
            )}
          </p>
        </div>
      )}
    </SetupFrame>
  );
}
