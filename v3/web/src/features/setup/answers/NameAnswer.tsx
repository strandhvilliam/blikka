import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { errorText } from "@/api/client.ts";
import { updateCompetitionMutation } from "@/api/competitions.ts";
import { EventNameStep } from "../EventNameStep.tsx";
import type { StepProps } from "./stepProps.ts";

export function NameAnswer({ competition, draft, frame, next }: StepProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [name, setName] = useState(competition.name);

  return (
    <EventNameStep
      {...frame}
      value={name}
      onChange={setName}
      draft={draft}
      submit={async () => {
        if (name.trim() !== competition.name) {
          try {
            await update.mutateAsync({ name: name.trim() });
          } catch (error) {
            return errorText(
              error,
              { CompetitionNameTaken: "That name is taken. Try another." },
              "Couldn't save the name. Try again.",
            );
          }
        }

        await next();
      }}
    />
  );
}
