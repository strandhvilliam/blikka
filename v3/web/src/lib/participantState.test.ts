import { expect, test } from "bun:test";
import type { Participant } from "@/api/participants.ts";
import { findParticipants, stateOf, topicStripe } from "./participantState.ts";

const registered = "2026-12-01T09:00:00Z";

const person = (reference: number, fields: Partial<Participant> = {}): Participant => ({
  id: String(reference),
  competition_id: "event",
  name: `Person ${reference}`,
  email: `p${reference}@example.com`,
  class_id: null,
  division_id: null,
  reference,
  signed_in: false,
  registered_at: registered,
  created_at: registered,
  submissions: 0,
  topics: [],
  open_until: null,
  last_submitted_at: null,
  ...fields,
});

test("a participant's state follows their topics, and missing one still finishes", () => {
  expect(stateOf({ registered_at: null, topics: ["done"] })).toBe("not-registered");
  expect(stateOf({ registered_at: registered, topics: ["open", "locked"] })).toBe("not-started");
  expect(stateOf({ registered_at: registered, topics: ["missed", "missed"] })).toBe("not-started");
  expect(stateOf({ registered_at: registered, topics: ["done", "open"] })).toBe("working");
  expect(stateOf({ registered_at: registered, topics: ["done", "missed", "locked"] })).toBe("working");
  expect(stateOf({ registered_at: registered, topics: ["done", "missed"] })).toBe("finished");
});

test("search lists by number, with the number typed first", () => {
  const people = [
    person(7, { name: "Nr 42 fan", email: "a@example.com" }),
    person(42, { name: "Bea", email: "bea@example.com" }),
    person(3, { name: "Cy", email: "cy42@example.com" }),
  ];

  const find = (text: string) => findParticipants(people, "SW", text).map((p) => p.reference);
  expect(find("")).toEqual([3, 7, 42]);
  expect(find("sw-0042")).toEqual([42]);
  expect(find("42")).toEqual([42, 3, 7]);
  expect(find("BEA")).toEqual([42]);
});

test("sorting by progress keeps the unregistered last both ways, and ties go by number", () => {
  const people = [
    person(1, { topics: ["done", "done"], last_submitted_at: "2026-12-01T10:30:00Z" }),
    person(2, { registered_at: null }),
    person(3, {
      topics: ["done", "open"],
      open_until: "2026-12-01T11:00:00Z",
      last_submitted_at: "2026-12-01T10:00:00Z",
    }),
    person(4, { topics: ["open", "locked"], open_until: "2026-12-01T10:40:00Z" }),
    person(5, {
      topics: ["done", "open"],
      open_until: "2026-12-01T10:50:00Z",
      last_submitted_at: "2026-12-01T10:20:00Z",
    }),
  ];

  const sorted = (key: "topics" | "now" | "last" | "name", descending = false) =>
    findParticipants(people, null, "", { key, descending }).map((p) => p.reference);

  expect(sorted("topics")).toEqual([4, 3, 5, 1, 2]);
  expect(sorted("topics", true)).toEqual([1, 3, 5, 4, 2]);
  expect(sorted("now")).toEqual([4, 5, 3, 1, 2]);
  // Never submitted counts from registering, the quietest of all.
  expect(sorted("last")).toEqual([4, 3, 5, 1, 2]);
  expect(sorted("last", true)).toEqual([1, 5, 3, 4, 2]);
  expect(sorted("name", true)).toEqual([5, 4, 3, 2, 1]);
});

test("the topic stripe has one hard-edged segment per topic", () => {
  expect(topicStripe(["done", "locked"], "2px")).toBe(
    "linear-gradient(to right, var(--color-blue-hour) calc(0 * (100% + 2px) / 2) calc(1 * (100% + 2px) / 2 - 2px), transparent 0 calc(1 * (100% + 2px) / 2), color-mix(in oklab, var(--color-muted-foreground) 18%, transparent) calc(1 * (100% + 2px) / 2) calc(2 * (100% + 2px) / 2 - 2px), transparent 0 calc(2 * (100% + 2px) / 2))",
  );
});
