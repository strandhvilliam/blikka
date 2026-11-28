import type { TopicOrder } from "@/features/topics/TopicOrder.tsx";
import { type SetupQuestion, isSetupQuestion, setupQuestions } from "@/lib/setupQuestions.ts";

// The two answers that decide which questions follow.
export type Answers = { topics: number; order: TopicOrder };

// Questions belong to the part of the event they set up, which is also the part of the preview they light up.
const focuses = ["name", "topics", "registration", "submissions"] as const;

const sections: Partial<Record<SetupQuestion, number>> = { name: 0, classes: 2, divisions: 2, numbers: 2, window: 3 };

const section = (question: SetupQuestion) => sections[question] ?? 1;

export const setupFocus = (question: SetupQuestion) => focuses[section(question)];

export const setupProgress = (step: SetupQuestion, saved: Answers) => {
  const questions = setupQuestions(saved);
  const index = questions.indexOf(step);

  // until the branching answers are in, count the longest path, so the total only ever shrinks
  const total =
    step === "name" || step === "topics" || step === "order"
      ? setupQuestions({ topics: Math.max(saved.topics, 2), order: "sequence" }).length
      : questions.length;

  return { index, total, previous: questions[index - 1], last: index === questions.length - 1 };
};

// Which way the frame slides in: back when the step comes before the one it was reached from.
export const setupDirection = (from: string, to: SetupQuestion, saved: Answers) => {
  const questions = setupQuestions(saved);

  return isSetupQuestion(from) && questions.indexOf(to) < questions.indexOf(from) ? "back" : "forward";
};

// The step after this one, given what it answered. Undefined leaves the setup: after the last step, and, when
// one part was opened from the overview, once that part is done.
export const stepAfter = (step: SetupQuestion, answers: Answers, from?: "overview") => {
  const after = setupQuestions(answers);
  const following = after[after.indexOf(step) + 1];

  return from === "overview" && following && section(following) !== section(step) ? undefined : following;
};
