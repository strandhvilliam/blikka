import type { TopicOrder } from "./topicOrder.ts";

const all = [
  "name",
  "topics",
  "order",
  "time-limit",
  "topic-times",
  "classes",
  "divisions",
  "numbers",
  "window",
  "summary",
] as const;

export type SetupQuestion = (typeof all)[number];

export const isSetupQuestion = (step: string): step is SetupQuestion => all.some((question) => question === step);

export const setupQuestions = (answers: { topics: number; order: TopicOrder }): Array<SetupQuestion> => {
  const questions: Array<SetupQuestion> = ["name", "topics"];

  if (answers.topics > 1) {
    questions.push("order");

    if (answers.order === "sequence") {
      questions.push("time-limit");
    }

    if (answers.order === "separately") {
      questions.push("topic-times");
    }
  }

  if (answers.topics > 1) {
    questions.push("classes");
  }

  questions.push("divisions", "numbers", "window", "summary");

  return questions;
};
