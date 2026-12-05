import { IconLink } from "@tabler/icons-react";
import { Input } from "@ui-sdk/react/input";
import { slugOf } from "@/lib/slug.ts";
import { SetupFrame, type SetupFrameProps } from "./SetupFrame.tsx";

export function EventNameStep({
  value,
  onChange,
  submit,
  question = "What's the event called?",
  hint = "Participants see it, and the event's link is made from it.",
  placeholder = "Summer Photo Walk",
  ...frame
}: Pick<SetupFrameProps, "progress" | "exit" | "direction" | "back" | "submit"> & {
  value: string;
  onChange: (name: string) => void;
  question?: string;
  hint?: string;
  placeholder?: string;
}) {
  return (
    <SetupFrame {...frame} question={question} hint={hint} complete={!!value.trim()} submit={submit}>
      {(labelId) => (
        <div className="flex flex-col gap-2">
          <Input
            aria-labelledby={labelId}
            autoFocus
            autoComplete="off"
            placeholder={placeholder}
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
