import { IconLink } from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { api, errorText, unwrap } from "@/api/client.ts";
import { createCompetitionMutation, refreshEvent } from "@/api/competitions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { useOrganization } from "@/api/useOrganization.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { type SetupTemplate, setupQuestions } from "@/lib/setupQuestions.ts";
import { slugOf } from "@/lib/slug.ts";
import { EventNameStep } from "./EventNameStep.tsx";
import { SetupFrame } from "./SetupFrame.tsx";

type TemplateChoice = SetupTemplate | "custom";

const marathonArt = (
  <svg viewBox="0 0 104 48" className="h-12 w-26" fill="currentColor">
    {[0, 1].map((row) =>
      [0, 1, 2, 3].map((col) => (
        <rect
          key={`${row}-${col}`}
          x={col * 27}
          y={row * 25}
          width={23}
          height={20}
          rx={2}
          data-accent={row === 0 && col === 0 ? "" : undefined}
        />
      )),
    )}
  </svg>
);

const byCameraArt = (
  <svg viewBox="0 0 104 48" className="h-12 w-26" fill="currentColor">
    <rect x={22} y={4} width={60} height={40} rx={3} data-accent="" />
    <path
      d="M12 12V4h8M92 12V4h-8M12 36v8h8M92 36v8h-8"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeOpacity={0.45}
      strokeLinecap="round"
    />
  </svg>
);

const customArt = (
  <svg viewBox="0 0 104 48" className="h-12 w-26" fill="currentColor">
    <rect x={0} y={8} width={104} height={4} rx={2} fillOpacity={0.35} />
    <circle cx={30} cy={10} r={5} data-accent="" />
    <rect x={0} y={22} width={104} height={4} rx={2} fillOpacity={0.35} />
    <circle cx={72} cy={24} r={5} />
    <rect x={0} y={36} width={104} height={4} rx={2} fillOpacity={0.35} />
    <circle cx={48} cy={38} r={5} />
  </svg>
);

const templateOptions = [
  {
    value: "marathon",
    label: "Photo marathon",
    description:
      "Multiple topics open together, classes set how many each participant shoots, and participants enter their own number.",
    art: marathonArt,
  },
  {
    value: "by-camera",
    label: "By-camera",
    description: "One theme where everyone gets an automatic number, uploads a photo, and votes on each other's work.",
    art: byCameraArt,
  },
  {
    value: "custom",
    label: "Start from scratch",
    description: "Walk through every setting yourself, including sequential or scheduled topics.",
    art: customArt,
  },
] as const;

export function NewEventPage() {
  const organization = useOrganization();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation(createCompetitionMutation(organization.id));
  const [stage, setStage] = useState<"template" | "name">("template");
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [choice, setChoice] = useState<TemplateChoice | null>("marathon");
  const [name, setName] = useState("");
  const [separateTopic, setSeparateTopic] = useState(false);
  const [topicName, setTopicName] = useState("");
  const [timeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);

  const template: SetupTemplate | undefined = choice === "marathon" || choice === "by-camera" ? choice : undefined;

  const questions =
    choice === "by-camera"
      ? setupQuestions({ topics: 1, order: "all" }, "by-camera")
      : choice === "marathon"
        ? setupQuestions({ topics: 8, order: "all" }, "marathon")
        : setupQuestions({ topics: 2, order: "sequence" });

  const exit = {
    label: "Cancel",
    link: <Link to="/dashboard/$organizationId" params={{ organizationId: organization.id }} />,
  };

  if (stage === "template") {
    return (
      <SetupFrame
        key="template"
        question="What kind of event is this?"
        hint="Pick a starting point. Every setting can be changed later."
        progress={[1, questions.length]}
        direction={direction}
        exit={exit}
        complete={choice !== null}
        submit={() => {
          setDirection("forward");
          setStage("name");
        }}
      >
        {(labelId) => (
          <ChoiceCards labelledBy={labelId} value={choice} onChange={setChoice} options={templateOptions} />
        )}
      </SetupFrame>
    );
  }

  const goBackToTemplate = () => {
    setDirection("back");
    setStage("template");
  };

  if (choice === "by-camera") {
    const trimmedName = name.trim();
    const effectiveTopic = separateTopic ? topicName.trim() : trimmedName;

    return (
      <SetupFrame
        key="by-camera-name"
        question="What's the theme?"
        hint="Used as both the event name and its topic. You can rename either or add more topics later."
        progress={[1, questions.length]}
        direction={direction}
        exit={exit}
        back={goBackToTemplate}
        complete={!!trimmedName && !!effectiveTopic}
        submit={async () => {
          try {
            const competition = await create.mutateAsync({ name: trimmedName, time_zone: timeZone });

            await unwrap(
              api().POST("/topics", {
                body: { competition_id: competition.id, name: effectiveTopic },
              }),
            );

            await refreshEvent(queryClient, competition.id, topicsQuery(competition.id).queryKey);

            await navigate({
              to: "/dashboard/$organizationId/events/$competitionId/setup/$step",
              params: { organizationId: organization.id, competitionId: competition.id, step: "window" },
              search: { template: "by-camera" },
            });
          } catch (error) {
            return errorText(
              error,
              { CompetitionNameTaken: "That name is taken. Try another." },
              "Couldn't create the event. Try again.",
            );
          }
        }}
      >
        {(labelId) => (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Input
                aria-labelledby={labelId}
                autoFocus
                autoComplete="off"
                placeholder="Golden Hour"
                required
                maxLength={100}
                data-event-name-input
                className="py-3 text-lg"
                value={name}
                onValueChange={setName}
              />
              <p className="flex min-h-5 min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                {trimmedName && (
                  <>
                    <IconLink aria-hidden className="size-4 shrink-0" />
                    <span className="sr-only">Link:</span>
                    <span className="truncate font-mono text-xs">/e/{slugOf(trimmedName)}</span>
                  </>
                )}
              </p>
            </div>

            <label data-slot="label" className="flex items-center gap-3 text-sm">
              <Switch
                checked={separateTopic}
                onCheckedChange={(checked) => {
                  setSeparateTopic(checked);

                  if (checked && !topicName.trim()) {
                    setTopicName(name);
                  }
                }}
              >
                <SwitchThumb />
              </Switch>
              Use a different topic name
            </label>

            {separateTopic && (
              <div data-slot="setup-reveal">
                <Field>
                  <FieldLabel>Topic name</FieldLabel>
                  <Input
                    autoComplete="off"
                    placeholder="Reflections"
                    required
                    maxLength={100}
                    value={topicName}
                    onValueChange={setTopicName}
                  />
                </Field>
              </div>
            )}
          </div>
        )}
      </SetupFrame>
    );
  }

  return (
    <EventNameStep
      value={name}
      onChange={setName}
      placeholder={choice === "marathon" ? "Stockholm Photo Marathon" : "Summer Photo Walk"}
      progress={[1, questions.length]}
      direction={direction}
      back={goBackToTemplate}
      exit={exit}
      submit={async () => {
        try {
          const competition = await create.mutateAsync({ name: name.trim(), time_zone: timeZone });

          if (choice === "marathon") {
            await unwrap(
              api().PATCH("/competitions/{id}", {
                params: { path: { id: competition.id } },
                body: { reference_mode: "typed" },
              }),
            );
          }

          await navigate({
            to: "/dashboard/$organizationId/events/$competitionId/setup/$step",
            params: { organizationId: organization.id, competitionId: competition.id, step: "topics" },
            search: template ? { template } : {},
          });
        } catch (error) {
          return errorText(
            error,
            { CompetitionNameTaken: "That name is taken. Try another." },
            "Couldn't create the event. Try again.",
          );
        }
      }}
    />
  );
}
