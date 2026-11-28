import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, getRouteApi } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { draftOf } from "@/features/setup/SetupPreview.tsx";
import { topicOrder } from "@/features/topics/TopicOrder.tsx";
import { type SetupQuestion, isSetupQuestion } from "@/lib/setupQuestions.ts";
import { useCompetition } from "@/lib/useCompetition.ts";
import { ClassesAnswer } from "./answers/ClassesAnswer.tsx";
import { DivisionsAnswer } from "./answers/DivisionsAnswer.tsx";
import { NameAnswer } from "./answers/NameAnswer.tsx";
import { NumbersAnswer } from "./answers/NumbersAnswer.tsx";
import { OrderAnswer } from "./answers/OrderAnswer.tsx";
import type { StepProps } from "./answers/stepProps.ts";
import { TimeLimitAnswer } from "./answers/TimeLimitAnswer.tsx";
import { TopicsAnswer } from "./answers/TopicsAnswer.tsx";
import { TopicTimesAnswer } from "./answers/TopicTimesAnswer.tsx";
import { WindowAnswer } from "./answers/WindowAnswer.tsx";
import { type Answers, setupDirection, setupFocus, setupProgress, stepAfter } from "./setup.logic.ts";

const route = getRouteApi("/dashboard/$organizationId_/events/$competitionId/setup/$step");

const answers: Record<SetupQuestion, (props: StepProps) => ReactNode> = {
  name: NameAnswer,
  topics: TopicsAnswer,
  order: OrderAnswer,
  "time-limit": TimeLimitAnswer,
  "topic-times": TopicTimesAnswer,
  classes: ClassesAnswer,
  divisions: DivisionsAnswer,
  numbers: NumbersAnswer,
  window: WindowAnswer,
};

export function SetupPage() {
  const { organizationId, competitionId, step } = route.useParams();
  const { from } = route.useSearch();
  const navigate = route.useNavigate();
  const competition = useCompetition();
  const { data: topics } = useSuspenseQuery(topicsQuery(competitionId));
  const { data: classes } = useSuspenseQuery(classesQuery(competitionId));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competitionId));
  const [seen, setSeen] = useState<{ step: string; direction: "forward" | "back" }>({ step, direction: "forward" });

  if (!isSetupQuestion(step)) {
    return null;
  }

  // The times step is on the path while it's being answered, also before any topic has a time.
  const saved: Answers = {
    topics: topics.length,
    order: step === "topic-times" ? "separately" : topicOrder(competition, topics),
  };

  const { index, total, previous, last } = setupProgress(step, saved);

  if (seen.step !== step) {
    setSeen({ step, direction: setupDirection(seen.step, step, saved) });
  }

  const go = (to: SetupQuestion | undefined) =>
    to
      ? navigate({
          to: "/dashboard/$organizationId/events/$competitionId/setup/$step",
          params: { organizationId, competitionId, step: to },
          search: { from },
        })
      : navigate({ to: "/dashboard/$organizationId/events/$competitionId", params: { organizationId, competitionId } });

  const next = (given = saved) => go(stepAfter(step, given, from));
  const Answer = answers[step];

  return (
    <main>
      <Answer
        key={step}
        competition={competition}
        topics={topics}
        saved={saved}
        draft={{ ...draftOf(competition, topics, { classes, divisions }, saved.order), focus: setupFocus(step) }}
        next={next}
        frame={{
          progress: [index + 1, total],
          direction: seen.direction,
          exit: {
            label: "Close setup",
            link: (
              <Link to="/dashboard/$organizationId/events/$competitionId" params={{ organizationId, competitionId }} />
            ),
          },
          back: previous && (() => void go(previous)),
          skip: step === "name" ? undefined : () => void next(),
          action: last ? "Finish" : "Continue",
        }}
      />
    </main>
  );
}
