import { IconPlus } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { DialogTrigger } from "@ui-sdk/react/dialog";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { NumberInput, NumberInputControl, NumberInputGroup } from "@ui-sdk/react/number-input";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import { createRoundMutation, type Round, type RoundRules, type RoundTarget } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { FormDialog } from "@/components/FormDialog.tsx";
import { FormError } from "@/components/FormError.tsx";

const methods = ["stars5", "stars10", "pick"] as const;

type Method = (typeof methods)[number];

const ALL = "all";

function PoolSelect({
  label,
  all,
  items,
  value,
  onValueChange,
}: {
  label: string;
  all: string;
  items: ReadonlyArray<{ value: string; label: string }>;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const options = [{ value: ALL, label: all }, ...items];

  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select items={options} value={value} onValueChange={(next) => onValueChange(next ?? ALL)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

type Pools = {
  topics: ReadonlyArray<Topic>;
  classes: ReadonlyArray<Class>;
  divisions: ReadonlyArray<Division>;
};

export function NewRound({ competition, ...pools }: Pools & { competition: Competition }) {
  const [open, setOpen] = useState(false);

  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <DialogTrigger data-variant="solid">
          <IconPlus aria-hidden />
          New round
        </DialogTrigger>
      }
      title="New round"
      description="The entries are fixed when you open the round."
      className="max-w-lg"
    >
      <NewRoundForm competition={competition} {...pools} />
    </FormDialog>
  );
}

function NewRoundForm({ competition, topics, classes, divisions }: Pools & { competition: Competition }) {
  const create = useMutation(createRoundMutation(competition.id));
  const navigate = useNavigate();
  const id = useId();
  const [name, setName] = useState("");
  const [target, setTarget] = useState<RoundTarget>("photo");
  const [voters, setVoters] = useState<Round["voters"]>("jury");
  const [method, setMethod] = useState<Method>("pick");
  const [maxVotes, setMaxVotes] = useState<number | null>(10);
  const [favorite, setFavorite] = useState(true);
  const [topicId, setTopicId] = useState(ALL);
  const [classId, setClassId] = useState(ALL);
  const [divisionId, setDivisionId] = useState(ALL);

  const rules: RoundRules =
    method === "pick"
      ? { method, max_votes: maxVotes ?? 1, favorite }
      : { method: "rating", scale: method === "stars10" ? 10 : 5, favorite };

  const chosen = (value: string) => (value === ALL ? null : value);
  const isSeries = target === "series";

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate(
          {
            name: name.trim(),
            target,
            voters,
            rules,
            topic_id: isSeries ? null : chosen(topicId),
            class_id: chosen(classId),
            division_id: chosen(divisionId),
          },
          {
            onSuccess: (round) =>
              navigate({
                to: "/dashboard/$organizationId/events/$competitionId/judging/$roundId",
                params: {
                  organizationId: competition.organization_id,
                  competitionId: competition.id,
                  roundId: round.id,
                },
              }),
          },
        );
      }}
    >
      <Field>
        <FieldLabel>Name</FieldLabel>
        <Input
          autoFocus
          required
          maxLength={100}
          placeholder={isSeries ? "8 hours series" : "Jury round"}
          value={name}
          onValueChange={setName}
        />
      </Field>
      <FieldSet className="flex flex-col gap-3">
        <FieldLegend id={`${id}-target`} className="mb-3 text-sm font-medium">
          What are they judging?
        </FieldLegend>
        <RadioGroup
          aria-labelledby={`${id}-target`}
          value={target}
          onValueChange={(value) => setTarget(value === "series" ? "series" : "photo")}
          className="flex flex-col gap-3"
        >
          <label data-slot="label" className="flex items-center gap-2">
            <Radio value="photo">
              <RadioIndicator />
            </Radio>
            Individual photos
          </label>
          <label data-slot="label" className="flex items-center gap-2">
            <Radio value="series">
              <RadioIndicator />
            </Radio>
            Participant series (contact sheet)
          </label>
        </RadioGroup>
      </FieldSet>
      <FieldSet className="flex flex-col gap-3">
        <FieldLegend id={`${id}-voters`} className="mb-3 text-sm font-medium">
          Who votes?
        </FieldLegend>
        <RadioGroup
          aria-labelledby={`${id}-voters`}
          value={voters}
          onValueChange={(value) => setVoters(value === "participants" ? "participants" : "jury")}
          className="flex flex-col gap-3"
        >
          <label data-slot="label" className="flex items-center gap-2">
            <Radio value="jury">
              <RadioIndicator />
            </Radio>
            A jury you invite by email
          </label>
          <label data-slot="label" className="flex items-center gap-2">
            <Radio value="participants">
              <RadioIndicator />
            </Radio>
            {isSeries ? "The participants, on everyone else's series" : "The participants, on everyone else's photos"}
          </label>
        </RadioGroup>
      </FieldSet>
      <FieldSet className="flex flex-col gap-3">
        <FieldLegend id={`${id}-method`} className="mb-3 text-sm font-medium">
          How do they vote?
        </FieldLegend>
        <RadioGroup
          aria-labelledby={`${id}-method`}
          value={method}
          onValueChange={(value) => setMethod(methods.find((m) => m === value) ?? "pick")}
          className="flex flex-col gap-3"
        >
          <label data-slot="label" className="flex items-center gap-2">
            <Radio value="pick">
              <RadioIndicator />
            </Radio>
            Pick a shortlist
          </label>
          <label data-slot="label" className="flex items-center gap-2">
            <Radio value="stars5">
              <RadioIndicator />
            </Radio>
            Rate every {isSeries ? "series" : "photo"}, 1 to 5 stars
          </label>
          <label data-slot="label" className="flex items-center gap-2">
            <Radio value="stars10">
              <RadioIndicator />
            </Radio>
            Rate every {isSeries ? "series" : "photo"}, 1 to 10 stars
          </label>
        </RadioGroup>
        {method === "pick" && (
          <div className="ms-6 flex flex-col gap-3">
            <label data-slot="label" className="flex items-center gap-3">
              Picks per voter
              <NumberInput value={maxVotes} onValueChange={setMaxVotes} min={1} max={100} step={1}>
                <NumberInputGroup className="w-24">
                  <NumberInputControl aria-label="Picks per voter" />
                </NumberInputGroup>
              </NumberInput>
            </label>
          </div>
        )}
        <label data-slot="label" className="flex items-center gap-3">
          <Switch checked={favorite} onCheckedChange={setFavorite}>
            <SwitchThumb />
          </Switch>
          Each voter also marks one favorite
        </label>
      </FieldSet>
      {(!isSeries || classes.length > 0 || divisions.length > 0) && (
        <FieldSet className="flex flex-col gap-3">
          <FieldLegend className="mb-3 text-sm font-medium">{isSeries ? "Which series?" : "Which photos?"}</FieldLegend>
          {!isSeries && (
            <PoolSelect
              label="Topic"
              all="All topics"
              items={topics.map((topic) => ({ value: topic.id, label: `${topic.position}. ${topic.name}` }))}
              value={topicId}
              onValueChange={setTopicId}
            />
          )}
          {classes.length > 0 && (
            <PoolSelect
              label="Class"
              all="All classes"
              items={classes.map((entry) => ({ value: entry.id, label: entry.name }))}
              value={classId}
              onValueChange={setClassId}
            />
          )}
          {divisions.length > 0 && (
            <PoolSelect
              label="Division"
              all="All divisions"
              items={divisions.map((entry) => ({ value: entry.id, label: entry.name }))}
              value={divisionId}
              onValueChange={setDivisionId}
            />
          )}
        </FieldSet>
      )}
      <FormError>{create.isError && "Couldn't create the round. Try again."}</FormError>
      <Button
        type="submit"
        data-variant="solid"
        className="self-end"
        disabled={create.isPending || !name.trim() || (method === "pick" && !maxVotes)}
      >
        Create round
      </Button>
    </form>
  );
}
