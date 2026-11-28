import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { errorText } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { createTopicMutation, type Topic, updateTopicMutation } from "@/api/topics.ts";
import { WallClockInput } from "@/components/WallClockInput.tsx";
import { instantOf, wallClockOf, zoneName } from "@/lib/timeZone.ts";

export function NewTopicForm({ competitionId, onDone }: { competitionId: string; onDone: () => void }) {
  const create = useMutation(createTopicMutation(competitionId));
  const [name, setName] = useState("");

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate(name.trim(), { onSuccess: onDone });
      }}
      onChange={() => create.isError && create.reset()}
    >
      <Field invalid={create.isError ? true : undefined}>
        <FieldLabel>Name</FieldLabel>
        <Input
          autoFocus
          autoComplete="off"
          placeholder="Something red"
          required
          maxLength={100}
          value={name}
          onValueChange={setName}
        />
        {create.isError && <FieldError>Couldn't add the topic. Try again.</FieldError>}
      </Field>
      <Button type="submit" data-variant="solid" className="self-end" disabled={create.isPending || !name.trim()}>
        Add topic
      </Button>
    </form>
  );
}

export function EditTopicForm({
  topic,
  competition,
  opened,
  onDone,
}: {
  topic: Topic;
  competition: Competition;
  // Submissions have opened, so the name is fixed and only the times can change.
  opened: boolean;
  onDone: () => void;
}) {
  const update = useMutation(updateTopicMutation(competition.id));
  const zone = competition.time_zone;
  const [name, setName] = useState(topic.name);
  const [opens, setOpens] = useState(wallClockOf(topic.opens_at, zone));
  const [closes, setCloses] = useState(wallClockOf(topic.closes_at, zone));

  const unchanged =
    name.trim() === topic.name &&
    opens === wallClockOf(topic.opens_at, zone) &&
    closes === wallClockOf(topic.closes_at, zone);

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        update.mutate(
          { id: topic.id, name: name.trim(), opens_at: instantOf(opens, zone), closes_at: instantOf(closes, zone) },
          { onSuccess: onDone },
        );
      }}
      onChange={() => update.isError && update.reset()}
    >
      <Field invalid={update.isError ? true : undefined}>
        <FieldLabel>Name</FieldLabel>
        <Input
          autoFocus={!opened}
          autoComplete="off"
          required
          maxLength={100}
          value={name}
          onValueChange={setName}
          disabled={opened}
        />
      </Field>
      <WallClockInput label="Opens" value={opens} onChange={setOpens} />
      <WallClockInput label="Closes" value={closes} onChange={setCloses} />
      <p className="-mt-4 text-sm text-muted-foreground">
        {update.isError ? (
          <span role="alert" className="text-destructive">
            {errorText(
              update.error,
              { TopicWindowInvalid: "The topic has to close after it opens." },
              "Couldn't save the topic. Try again.",
            )}
          </span>
        ) : (
          <>
            Times in {zoneName(zone)}. Leave them empty to follow the event's, and the event's closing ends every topic.
          </>
        )}
      </p>
      <Button
        type="submit"
        data-variant="solid"
        className="self-end"
        disabled={update.isPending || !name.trim() || unchanged}
      >
        Save
      </Button>
    </form>
  );
}
