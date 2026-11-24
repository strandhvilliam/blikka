import { IconPlus, IconX } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { classesQuery, createClassMutation, deleteClassMutation, updateClassMutation } from "@/api/classes.ts";
import { isApiError } from "@/api/client.ts";
import { type Competition, competitionQuery, updateCompetitionMutation } from "@/api/competitions.ts";
import {
  createDivisionMutation,
  deleteDivisionMutation,
  divisionsQuery,
  updateDivisionMutation,
} from "@/api/divisions.ts";
import {
  type Topic,
  createTopicMutation,
  deleteTopicMutation,
  topicsQuery,
  updateTopicMutation,
} from "@/api/topics.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { EventNameStep } from "@/components/EventNameStep.tsx";
import { SetupFrame, type SetupFrameProps } from "@/components/SetupFrame.tsx";
import { type SetupDraft, SetupPreview, draftOf } from "@/components/SetupPreview.tsx";
import { duration } from "@/components/SetupPreview.logic.ts";
import { TimeZoneCombobox } from "@/components/TimeZoneCombobox.tsx";
import { MinutesInput, type TopicOrder, topicOrder } from "@/components/TopicOrder.tsx";
import { WallClockInput } from "@/components/WallClockInput.tsx";
import { type ReferenceMode, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";
import { type SetupQuestion, isSetupQuestion, setupQuestions } from "@/lib/setupQuestions.ts";
import { fromWallClock, toWallClock } from "@/lib/timeZone.ts";

type SetupSearch = { from?: "overview" };

export const Route = createFileRoute("/dashboard/$organizationId_/events/$competitionId/setup/$step")({
  validateSearch: (search): SetupSearch => (search.from === "overview" ? { from: "overview" } : {}),
  beforeLoad: async ({ context, params }) => {
    const competition = await context.queryClient.ensureQueryData(competitionQuery(params.competitionId));

    if (!isSetupQuestion(params.step) || !competition || competition.organization_id !== params.organizationId) {
      throw notFound();
    }
  },
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(classesQuery(params.competitionId)),
      context.queryClient.ensureQueryData(divisionsQuery(params.competitionId)),
    ]),
  component: Setup,
});

type Answers = { topics: number; order: TopicOrder };

const sections: Partial<Record<SetupQuestion, number>> = { name: 0, classes: 2, divisions: 2, numbers: 2, window: 3 };

const section = (question: SetupQuestion) => sections[question] ?? 1;

const focuses = ["name", "topics", "registration", "submissions"] as const;

type StepProps = {
  competition: Competition;
  saved: Answers;
  draft: SetupDraft;
  frame: Pick<SetupFrameProps, "progress" | "exit" | "direction" | "back" | "skip" | "action">;
  next: (answers?: Answers) => Promise<void>;
};

function Setup() {
  const { organizationId, competitionId, step } = Route.useParams();
  const { from } = Route.useSearch();
  const navigate = useNavigate();
  const { data: competition } = useSuspenseQuery(competitionQuery(competitionId));
  const { data: topics } = useSuspenseQuery(topicsQuery(competitionId));
  const { data: classes } = useSuspenseQuery(classesQuery(competitionId));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competitionId));
  const [seen, setSeen] = useState<{ step: string; direction: "forward" | "back" }>({ step, direction: "forward" });

  if (!competition || !isSetupQuestion(step)) {
    return null;
  }

  const saved = {
    topics: topics.length,
    order: step === "topic-times" ? "separately" : topicOrder(competition, topics),
  } satisfies Answers;

  const questions = setupQuestions(saved);
  const index = questions.indexOf(step);

  // until the branching answers are in, count the longest path, so the total only ever shrinks
  const total =
    step === "name" || step === "topics" || step === "order"
      ? setupQuestions({ topics: Math.max(saved.topics, 2), order: "sequence" }).length
      : questions.length;

  const previous = questions[index - 1];

  if (seen.step !== step) {
    setSeen({
      step,
      direction: isSetupQuestion(seen.step) && index < questions.indexOf(seen.step) ? "back" : "forward",
    });
  }

  const draft = { ...draftOf(competition, topics, { classes, divisions }, saved.order), focus: focuses[section(step)] };

  const go = (to: SetupQuestion | undefined) =>
    to
      ? navigate({
          to: "/dashboard/$organizationId/events/$competitionId/setup/$step",
          params: { organizationId, competitionId, step: to },
          search: { from },
        })
      : navigate({ to: "/dashboard/$organizationId/events/$competitionId", params: { organizationId, competitionId } });

  const next = (answers = saved) => {
    const after = setupQuestions(answers);
    const following = after[after.indexOf(step) + 1];

    return go(from === "overview" && following && section(following) !== section(step) ? undefined : following);
  };

  const props: StepProps = {
    competition,
    saved,
    draft,
    next,
    frame: {
      progress: [index + 1, total],
      direction: seen.direction,
      exit: {
        label: "Close setup",
        link: <Link to="/dashboard/$organizationId/events/$competitionId" params={{ organizationId, competitionId }} />,
      },
      back: previous && (() => void go(previous)),
      skip: step === "name" ? undefined : () => void next(),
      action: index === questions.length - 1 ? "Finish" : "Continue",
    },
  };

  return (
    <main>
      {step === "name" ? (
        <NameAnswer key={step} {...props} />
      ) : step === "topics" ? (
        <TopicsAnswer key={step} {...props} topics={topics} />
      ) : step === "order" ? (
        <OrderAnswer key={step} {...props} topics={topics} />
      ) : step === "time-limit" ? (
        <TimeLimitAnswer key={step} {...props} />
      ) : step === "topic-times" ? (
        <TopicTimesAnswer key={step} {...props} topics={topics} />
      ) : step === "classes" ? (
        <ClassesAnswer key={step} {...props} topics={topics} />
      ) : step === "divisions" ? (
        <DivisionsAnswer key={step} {...props} />
      ) : step === "numbers" ? (
        <NumbersAnswer key={step} {...props} />
      ) : (
        <WindowAnswer key={step} {...props} />
      )}
    </main>
  );
}

function NameAnswer({ competition, draft, frame, next }: StepProps) {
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
            return isApiError(error, "CompetitionNameTaken")
              ? "That name is taken. Try another."
              : "Couldn't save the name. Try again.";
          }
        }

        await next();
      }}
    />
  );
}

const maxTopics = 100;

const newRow = () => ({ key: crypto.randomUUID(), id: null, name: "" });

function TopicsAnswer({ competition, saved, draft, frame, next, topics }: StepProps & { topics: Array<Topic> }) {
  const create = useMutation(createTopicMutation(competition.id));
  const update = useMutation(updateTopicMutation(competition.id));
  const remove = useMutation(deleteTopicMutation(competition.id));

  const [rows, setRows] = useState<Array<{ key: string; id: string | null; name: string }>>(() =>
    topics.length > 0 ? topics.map((topic) => ({ key: topic.id, id: topic.id, name: topic.name })) : [newRow()],
  );

  const [focused, setFocused] = useState(rows[0]?.key);
  const [initial] = useState(() => new Set(rows.map((row) => row.key)));
  const kept = rows.filter((row) => row.name.trim());

  const addAfter = (index: number) => {
    const row = newRow();
    setRows([...rows.slice(0, index + 1), row, ...rows.slice(index + 1)]);
    setFocused(row.key);
  };

  // the last row clears instead, so the remove column never comes and goes
  const removeRow = (key: string) => {
    const rest = rows.filter((other) => other.key !== key);

    if (rest.length > 0) {
      setRows(rest);

      return;
    }

    const row = newRow();
    setRows([row]);
    setFocused(row.key);
  };

  const save = async () => {
    for (const topic of topics) {
      if (!kept.some((row) => row.id === topic.id)) {
        await remove.mutateAsync(topic.id);
      }
    }

    for (const [index, row] of kept.entries()) {
      const position = index + 1;
      const name = row.name.trim();

      if (row.id === null) {
        const created = await create.mutateAsync(name);
        setRows((current) => current.map((other) => (other.key === row.key ? { ...other, id: created.id } : other)));

        if (created.position !== position) {
          await update.mutateAsync({ id: created.id, position });
        }

        continue;
      }

      const before = topics.find((topic) => topic.id === row.id);

      if (before?.name !== name || before.position !== position) {
        await update.mutateAsync({ id: row.id, name, position });
      }
    }
  };

  return (
    <SetupFrame
      {...frame}
      question="What will participants photograph?"
      hint="One topic is a single theme. For more, list them in the order participants get them. Enter starts the next one."
      preview={
        <SetupPreview
          draft={{
            ...draft,
            topics: rows.map((row) => ({
              key: row.key,
              name: row.name,
              opens: draft.topics.find((topic) => topic.key === row.id)?.opens ?? "",
              fresh: !initial.has(row.key),
            })),
          }}
        />
      }
      complete={kept.length > 0}
      submit={async () => {
        try {
          await save();
        } catch (error) {
          return isApiError(error, "CompetitionOpen")
            ? "Submissions have opened, so the topics are fixed."
            : "Couldn't save the topics. Try again.";
        }

        await next({ ...saved, topics: kept.length });
      }}
    >
      {(labelId) => (
        <div role="group" aria-labelledby={labelId} className="flex flex-col gap-2">
          <ol className="flex flex-col gap-2">
            {rows.map((row, index) => (
              <li key={row.key} className="flex items-center gap-2">
                <span aria-hidden className="w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <Input
                  aria-label={`Topic ${index + 1}`}
                  autoFocus={row.key === focused}
                  autoComplete="off"
                  maxLength={100}
                  className="min-w-0 flex-1"
                  value={row.name}
                  onValueChange={(name) =>
                    setRows(rows.map((other) => (other.key === row.key ? { ...other, name } : other)))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && row.name.trim() && rows.length < maxTopics) {
                      e.preventDefault();
                      addAfter(index);
                    }
                  }}
                />
                <Button
                  data-variant="ghost"
                  aria-label={`Remove topic ${index + 1}`}
                  onClick={() => removeRow(row.key)}
                >
                  <IconX aria-hidden />
                </Button>
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <span aria-hidden className="w-6 shrink-0" />
            <Button
              data-variant="ghost"
              className="-ms-2"
              disabled={rows.length >= maxTopics}
              onClick={() => addAfter(rows.length - 1)}
            >
              <IconPlus aria-hidden />
              Add topic
            </Button>
          </div>
        </div>
      )}
    </SetupFrame>
  );
}

const gantt = (bars: ReadonlyArray<[x: number, width: number, time?: string]>) => (
  <svg viewBox="0 0 104 48" className="h-12 w-26" fill="currentColor">
    {bars.map(([x, width, time], row) => (
      <g key={row}>
        {time && (
          <text x={x + width + 3} y={row * 13 + 5.5} fontSize={7} fontFamily="var(--ui-font-mono)" fillOpacity={0.55}>
            {time}
          </text>
        )}
        <rect x={x} y={row * 13} width={width} height={6} rx={1} data-accent={row === 0 ? "" : undefined} />
      </g>
    ))}
  </svg>
);

const orders = [
  {
    value: "all",
    label: "All at once",
    description: "Every topic opens together, and participants shoot them in any order.",
    art: gantt([
      [0, 104],
      [0, 104],
      [0, 104],
      [0, 104],
    ]),
  },
  {
    value: "sequence",
    label: "One after another",
    description: "The next topic unlocks when the previous one is done.",
    art: gantt([
      [0, 26],
      [26, 26],
      [52, 26],
      [78, 26],
    ]),
  },
  {
    value: "separately",
    label: "On a schedule",
    description: "Each topic opens and closes at its own time.",
    art: gantt([
      [0, 12, "10:00"],
      [20, 12, "12:00"],
      [40, 12, "14:00"],
      [60, 12, "16:00"],
    ]),
  },
] as const;

function OrderAnswer({ competition, saved, draft, frame, next, topics }: StepProps & { topics: Array<Topic> }) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const updateTopic = useMutation(updateTopicMutation(competition.id));
  const [order, setOrder] = useState(saved.order);

  return (
    <SetupFrame
      {...frame}
      question="How do the topics open?"
      hint="You can change it later in Settings."
      preview={<SetupPreview draft={{ ...draft, order }} />}
      complete
      submit={async () => {
        const inSequence = order === "sequence";

        try {
          if (inSequence !== competition.topics_in_sequence) {
            await update.mutateAsync({ topics_in_sequence: inSequence, minutes_per_topic: null });
          }

          if (order === "all") {
            for (const topic of topics) {
              if (topic.opens_at) {
                await updateTopic.mutateAsync({ id: topic.id, opens_at: null });
              }
            }
          }
        } catch {
          return "Couldn't save how the topics open. Try again.";
        }

        await next({ topics: topics.length, order });
      }}
    >
      {(labelId) => <ChoiceCards labelledBy={labelId} value={order} onChange={setOrder} options={orders} />}
    </SetupFrame>
  );
}

const presets = [15, 30, 60, 90];

function TimeLimitAnswer({ competition, draft, frame, next }: StepProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [minutes, setMinutes] = useState(competition.minutes_per_topic);
  const [custom, setCustom] = useState(minutes !== null && !presets.includes(minutes));
  const choice = custom ? "custom" : minutes === null ? "none" : String(minutes);
  const count = draft.topics.length;

  return (
    <SetupFrame
      {...frame}
      question="How long does each topic get?"
      hint="Counted from when a topic unlocks. When time runs out, the next one opens."
      preview={<SetupPreview draft={{ ...draft, minutes }} />}
      complete={!custom || minutes !== null}
      submit={async () => {
        if (minutes !== competition.minutes_per_topic) {
          try {
            await update.mutateAsync({ minutes_per_topic: minutes });
          } catch {
            return "Couldn't save the time limit. Try again.";
          }
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-4">
          <SegmentedControl
            aria-labelledby={labelId}
            value={choice}
            onValueChange={(next) => {
              if (next === "custom") {
                setCustom(true);
              } else if (next) {
                setCustom(false);
                setMinutes(next === "none" ? null : Number(next));
              }
            }}
            className="grid w-full grid-cols-3 @md:flex"
          >
            <SegmentedControlIndicator />
            {presets.map((preset) => (
              <SegmentedControlItem key={preset} value={String(preset)} className="font-mono text-xs uppercase">
                {preset} min
              </SegmentedControlItem>
            ))}
            <SegmentedControlItem value="custom" className="font-mono text-xs uppercase">
              Other
            </SegmentedControlItem>
            <SegmentedControlItem value="none" className="font-mono text-xs uppercase">
              No limit
            </SegmentedControlItem>
          </SegmentedControl>
          {custom && (
            <div data-slot="setup-reveal" className="flex items-center gap-3">
              <MinutesInput labelledBy={labelId} value={minutes} onChange={setMinutes} placeholder="" autoFocus />
              <span className="text-sm text-muted-foreground">minutes</span>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            {minutes
              ? `With ${count} ${count === 1 ? "topic" : "topics"}, a participant is done within ${duration(minutes * count)} of starting.`
              : custom
                ? "Enter how many minutes each topic gets."
                : "Without a limit, a topic stays open until it's done or submissions close."}
          </p>
        </div>
      )}
    </SetupFrame>
  );
}

function TopicTimesAnswer({ competition, draft, frame, next, topics }: StepProps & { topics: Array<Topic> }) {
  const updateTopic = useMutation(updateTopicMutation(competition.id));
  const zone = competition.time_zone;
  const wallClock = (iso: string | null) => (iso ? toWallClock(new Date(iso), zone) : "");
  const instant = (wallClock: string) => (wallClock ? fromWallClock(wallClock, zone).toISOString() : null);

  const [times, setTimes] = useState(() =>
    topics.map((topic) => ({ id: topic.id, opens: wallClock(topic.opens_at), closes: wallClock(topic.closes_at) })),
  );

  return (
    <SetupFrame
      {...frame}
      question="When does each topic open?"
      hint={`In ${zone.replaceAll("_", " ")}. A topic without times opens and closes with submissions. You can change them later on the Topics page.`}
      preview={
        <SetupPreview
          draft={{
            ...draft,
            topics: draft.topics.map((topic) => ({
              ...topic,
              opens: times.find((row) => row.id === topic.key)?.opens ?? "",
            })),
          }}
        />
      }
      complete
      submit={async () => {
        const wanted = times.map((topic) => ({
          id: topic.id,
          opens_at: instant(topic.opens),
          closes_at: instant(topic.closes),
        }));

        if (
          wanted.some(
            (topic) => topic.opens_at && topic.closes_at && new Date(topic.closes_at) <= new Date(topic.opens_at),
          )
        ) {
          return "A topic has to close after it opens.";
        }

        const same = (a: string | null | undefined, b: string | null) =>
          (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);

        try {
          for (const topic of wanted) {
            const before = topics.find((other) => other.id === topic.id);

            if (!same(before?.opens_at, topic.opens_at) || !same(before?.closes_at, topic.closes_at)) {
              await updateTopic.mutateAsync(topic);
            }
          }
        } catch {
          return "Couldn't save the times. Try again.";
        }

        await next();
      }}
    >
      {(labelId) => (
        <ol aria-labelledby={labelId} className="flex flex-col">
          {topics.map((topic, index) => {
            const row = times[index]!;

            const set = (change: Partial<typeof row>) =>
              setTimes(times.map((other) => (other.id === row.id ? { ...other, ...change } : other)));

            return (
              <li key={topic.id} className="flex flex-col gap-3 border-t border-border py-5 last:border-b">
                <p className="font-medium wrap-anywhere">
                  <span className="me-3 font-mono text-xs text-muted-foreground tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {topic.name}
                </p>
                <div className="grid gap-4 @lg:grid-cols-2">
                  <WallClockInput
                    label="Opens"
                    of={topic.name}
                    value={row.opens}
                    onChange={(opens) => set({ opens })}
                  />
                  <WallClockInput
                    label="Closes"
                    of={topic.name}
                    value={row.closes}
                    onChange={(closes) => set({ closes })}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </SetupFrame>
  );
}

const schedules = [
  {
    value: "dates",
    label: "At set times",
    description: "Submissions open and close on their own at the times you pick.",
  },
  {
    value: "by-hand",
    label: "By hand",
    description: "You open and close submissions from Settings when you're ready.",
  },
] as const;

function WindowAnswer({ competition, draft, frame, next }: StepProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [timeZone, setTimeZone] = useState(competition.time_zone);
  const [schedule, setSchedule] = useState<"dates" | "by-hand" | null>(competition.opens_at ? "dates" : null);
  const [opens, setOpens] = useState(draft.window.opens);
  const [closes, setCloses] = useState(draft.window.closes);
  const opensAt = schedule === "dates" && opens ? fromWallClock(opens, timeZone) : null;
  const closesAt = schedule === "dates" && closes ? fromWallClock(closes, timeZone) : null;

  return (
    <SetupFrame
      {...frame}
      question="When can photos be submitted?"
      hint="You can change it later in Settings."
      preview={
        <SetupPreview
          draft={{
            ...draft,
            timeZone,
            window:
              schedule === "dates"
                ? { opens, closes, byHand: false }
                : { opens: "", closes: "", byHand: schedule === "by-hand" },
          }}
        />
      }
      complete={schedule === "by-hand" || opensAt !== null}
      submit={async () => {
        if (opensAt && closesAt && closesAt <= opensAt) {
          return "Submissions have to close after they open.";
        }

        try {
          await update.mutateAsync({
            time_zone: timeZone,
            opens_at: opensAt?.toISOString() ?? null,
            closes_at: closesAt?.toISOString() ?? null,
          });
        } catch {
          return "Couldn't save the times. Try again.";
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-6">
          <ChoiceCards labelledBy={labelId} value={schedule} onChange={setSchedule} options={schedules} />
          {schedule === "dates" && (
            <div data-slot="setup-reveal" className="flex flex-col gap-4">
              <div className="grid gap-4 @lg:grid-cols-2">
                <WallClockInput label="Opens" value={opens} onChange={setOpens} />
                <WallClockInput label="Closes" value={closes} onChange={setCloses} />
              </div>
              <p className="text-sm text-muted-foreground">Leave closing empty for no deadline.</p>
              <TimeZoneCombobox value={timeZone} onChange={setTimeZone} />
            </div>
          )}
        </div>
      )}
    </SetupFrame>
  );
}

const classChoices = [
  {
    value: "none",
    label: "No",
    description: "Every participant gets every topic.",
  },
  {
    value: "classes",
    label: "Yes",
    description: "Participants pick a class when they register, and get only its range of topics.",
  },
] as const;

type ClassRow = { key: string; id: string | null; name: string };

function ClassesAnswer({ competition, draft, frame, next, topics }: StepProps & { topics: Array<Topic> }) {
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const create = useMutation(createClassMutation(competition.id));
  const update = useMutation(updateClassMutation(competition.id));
  const remove = useMutation(deleteClassMutation(competition.id));
  const [choice, setChoice] = useState<"none" | "classes" | null>(classes.length > 0 ? "classes" : null);
  const opened = hasOpened(competition);

  const newClass = (): ClassRow => ({ key: crypto.randomUUID(), id: null, name: "" });

  const [rows, setRows] = useState<Array<ClassRow>>(() =>
    classes.length > 0 ? classes.map((entry) => ({ key: entry.id, id: entry.id, name: entry.name })) : [newClass()],
  );

  const [focused, setFocused] = useState(rows[0]?.key);
  const kept = choice === "classes" ? rows.filter((row) => row.name.trim()) : [];

  const change = (key: string, patch: Partial<ClassRow>) =>
    setRows(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const addAfter = (index: number) => {
    const row = newClass();
    setRows([...rows.slice(0, index + 1), row, ...rows.slice(index + 1)]);
    setFocused(row.key);
  };

  // the last row clears instead, so the remove column never comes and goes
  const removeRow = (key: string) => {
    const rest = rows.filter((other) => other.key !== key);

    if (rest.length > 0) {
      setRows(rest);

      return;
    }

    const row = newClass();
    setRows([row]);
    setFocused(row.key);
  };

  const save = async () => {
    for (const entry of classes) {
      if (!kept.some((row) => row.id === entry.id)) {
        await remove.mutateAsync(entry.id);
      }
    }

    for (const row of kept) {
      const name = row.name.trim();

      if (row.id === null) {
        // shortcut: a new class gets every topic; its range is set under Classes & divisions
        const created = await create.mutateAsync({ name, first_position: 1, topic_count: topics.length });
        setRows((current) => current.map((other) => (other.key === row.key ? { ...other, id: created.id } : other)));
        continue;
      }

      if (classes.find((entry) => entry.id === row.id)?.name !== name) {
        await update.mutateAsync({ id: row.id, name });
      }
    }
  };

  return (
    <SetupFrame
      {...frame}
      question="Do participants pick a class?"
      hint="Such as youth and adult. Enter starts the next one. Set which topics each class gets later, under Classes & divisions."
      preview={
        <SetupPreview
          draft={{
            ...draft,
            classes: choice === "classes" ? rows.map((row) => row.name.trim()) : [],
          }}
        />
      }
      complete={choice === "none" || kept.length > 0}
      submit={async () => {
        try {
          await save();
        } catch (error) {
          if (isApiError(error, "CompetitionOpen")) {
            return "Submissions have opened, so the classes are fixed.";
          }

          if (isApiError(error, "ClassRangeInvalid")) {
            return "A class's topics have to be within the event's topics.";
          }

          return isApiError(error, "ClassHasParticipants")
            ? "Participants have registered in a class, so it can't be removed."
            : "Couldn't save the classes. Try again.";
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-6">
          <ChoiceCards labelledBy={labelId} value={choice} onChange={setChoice} options={classChoices} />
          {choice === "classes" && (
            <div
              role="group"
              data-slot="setup-reveal"
              aria-labelledby={`${labelId}-classes`}
              className="flex flex-col gap-2 border-t border-border pt-6"
            >
              <p id={`${labelId}-classes`} className="mb-1 text-sm font-medium">
                Classes
              </p>
              <ol className="flex flex-col gap-2">
                {rows.map((row, index) => (
                  <li key={row.key} className="flex items-center gap-2">
                    <Input
                      aria-label={`Class ${index + 1}`}
                      autoFocus={row.key === focused}
                      autoComplete="off"
                      placeholder={index === 0 ? "Youth" : undefined}
                      maxLength={100}
                      disabled={opened}
                      className="min-w-0 flex-1"
                      value={row.name}
                      onValueChange={(name) => change(row.key, { name })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && row.name.trim()) {
                          e.preventDefault();
                          addAfter(index);
                        }
                      }}
                    />
                    {!opened && (
                      <Button
                        data-variant="ghost"
                        aria-label={`Remove class ${index + 1}`}
                        onClick={() => removeRow(row.key)}
                      >
                        <IconX aria-hidden />
                      </Button>
                    )}
                  </li>
                ))}
              </ol>
              {opened ? (
                <p className="text-sm text-muted-foreground">Submissions have opened, so the classes are fixed.</p>
              ) : (
                <Button data-variant="ghost" className="-ms-2 self-start" onClick={() => addAfter(rows.length - 1)}>
                  <IconPlus aria-hidden />
                  Add class
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </SetupFrame>
  );
}

const divisionChoices = [
  {
    value: "none",
    label: "No",
    description: "Everyone competes together.",
  },
  {
    value: "divisions",
    label: "Yes",
    description: "Participants pick a division when they register, and judging and exports can split by it.",
  },
] as const;

const newDivision = () => ({ key: crypto.randomUUID(), id: null, name: "" });

function DivisionsAnswer({ competition, draft, frame, next }: StepProps) {
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const create = useMutation(createDivisionMutation(competition.id));
  const update = useMutation(updateDivisionMutation(competition.id));
  const remove = useMutation(deleteDivisionMutation(competition.id));
  const [choice, setChoice] = useState<"none" | "divisions" | null>(divisions.length > 0 ? "divisions" : null);
  const opened = hasOpened(competition);

  const [rows, setRows] = useState<Array<{ key: string; id: string | null; name: string }>>(() =>
    divisions.length > 0
      ? divisions.map((entry) => ({ key: entry.id, id: entry.id, name: entry.name }))
      : [newDivision()],
  );

  const [focused, setFocused] = useState(rows[0]?.key);
  const kept = choice === "divisions" ? rows.filter((row) => row.name.trim()) : [];

  const addAfter = (index: number) => {
    const row = newDivision();
    setRows([...rows.slice(0, index + 1), row, ...rows.slice(index + 1)]);
    setFocused(row.key);
  };

  // the last row clears instead, so the remove column never comes and goes
  const removeRow = (key: string) => {
    const rest = rows.filter((other) => other.key !== key);

    if (rest.length > 0) {
      setRows(rest);

      return;
    }

    const row = newDivision();
    setRows([row]);
    setFocused(row.key);
  };

  const save = async () => {
    for (const entry of divisions) {
      if (!kept.some((row) => row.id === entry.id)) {
        await remove.mutateAsync(entry.id);
      }
    }

    for (const row of kept) {
      const name = row.name.trim();

      if (row.id === null) {
        const created = await create.mutateAsync({ name });
        setRows((current) => current.map((other) => (other.key === row.key ? { ...other, id: created.id } : other)));
        continue;
      }

      if (divisions.find((entry) => entry.id === row.id)?.name !== name) {
        await update.mutateAsync({ id: row.id, name });
      }
    }
  };

  return (
    <SetupFrame
      {...frame}
      question="Do participants pick a division?"
      hint="Such as phone and camera, with the same topics for everyone. Enter starts the next one."
      preview={
        <SetupPreview
          draft={{ ...draft, divisions: choice === "divisions" ? rows.map((row) => row.name.trim()) : [] }}
        />
      }
      complete={choice === "none" || kept.length > 0}
      submit={async () => {
        try {
          await save();
        } catch (error) {
          if (isApiError(error, "CompetitionOpen")) {
            return "Submissions have opened, so the divisions are fixed.";
          }

          return isApiError(error, "DivisionHasParticipants")
            ? "Participants have registered in a division, so it can't be removed."
            : "Couldn't save the divisions. Try again.";
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-6">
          <ChoiceCards labelledBy={labelId} value={choice} onChange={setChoice} options={divisionChoices} />
          {choice === "divisions" && (
            <div
              role="group"
              data-slot="setup-reveal"
              aria-labelledby={`${labelId}-divisions`}
              className="flex flex-col gap-2 border-t border-border pt-6"
            >
              <p id={`${labelId}-divisions`} className="mb-1 text-sm font-medium">
                Divisions
              </p>
              <ol className="flex flex-col gap-2">
                {rows.map((row, index) => (
                  <li key={row.key} className="flex items-center gap-2">
                    <Input
                      aria-label={`Division ${index + 1}`}
                      autoFocus={row.key === focused}
                      autoComplete="off"
                      placeholder={index === 0 ? "Phone" : undefined}
                      maxLength={100}
                      disabled={opened}
                      className="min-w-0 flex-1"
                      value={row.name}
                      onValueChange={(name) =>
                        setRows(rows.map((other) => (other.key === row.key ? { ...other, name } : other)))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && row.name.trim()) {
                          e.preventDefault();
                          addAfter(index);
                        }
                      }}
                    />
                    {!opened && (
                      <Button
                        data-variant="ghost"
                        aria-label={`Remove division ${index + 1}`}
                        onClick={() => removeRow(row.key)}
                      >
                        <IconX aria-hidden />
                      </Button>
                    )}
                  </li>
                ))}
              </ol>
              {opened ? (
                <p className="text-sm text-muted-foreground">Submissions have opened, so the divisions are fixed.</p>
              ) : (
                <Button data-variant="ghost" className="-ms-2 self-start" onClick={() => addAfter(rows.length - 1)}>
                  <IconPlus aria-hidden />
                  Add division
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </SetupFrame>
  );
}

function NumbersAnswer({ competition, draft, frame, next }: StepProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [mode, setMode] = useState<ReferenceMode>(competition.reference_mode);
  const opened = hasOpened(competition);

  return (
    <SetupFrame
      {...frame}
      question={referenceModeQuestion}
      hint="Everyone gets a participant number. Set a prefix like SW- or leading zeros later, in Settings."
      preview={<SetupPreview draft={{ ...draft, numbers: { ...draft.numbers, mode } }} />}
      complete
      submit={async () => {
        if (mode !== competition.reference_mode) {
          try {
            await update.mutateAsync({ reference_mode: mode });
          } catch (error) {
            return isApiError(error, "CompetitionOpen")
              ? "Submissions have opened, so this is fixed."
              : "Couldn't save how numbers are given. Try again.";
          }
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-4">
          <ChoiceCards
            labelledBy={labelId}
            value={mode}
            onChange={setMode}
            options={referenceModes}
            disabled={opened}
          />
          {opened && <p className="text-sm text-muted-foreground">Submissions have opened, so this is fixed.</p>}
        </div>
      )}
    </SetupFrame>
  );
}
