import { expect, test } from "bun:test";
import { entryReceipt } from "./Finished.logic.ts";

const competition = {
  classes: [{ id: "open", name: "Open", description: "" }],
  divisions: [{ id: "senior", name: "Senior", icon: "camera" as const }],
  reference_mode: "typed" as const,
  reference_prefix: "SW",
  reference_digits: 4,
};

const participant = {
  first_name: "Ada",
  last_name: "Lovelace",
  email: "ada@example.com",
  class_id: "open",
  division_id: "senior",
  reference: 42,
  added_in_advance: false,
};

const topic = (status: "done" | "missed" | "open" | "locked", name: string | null = null) => ({
  id: `${status}-${name ?? "unnamed"}`,
  name,
  number: 1,
  status,
});

test("a typed entry reads as name, email, number, class and division", () => {
  expect(entryReceipt(competition, participant, [topic("done")])).toEqual({
    title: "Ada Lovelace",
    email: "ada@example.com",
    number: "SW-0042",
    className: "Open",
    division: "Senior",
    lines: [],
  });
});

test("an assigned number stays off the slip, and a list number stays on", () => {
  const assigned = { ...competition, reference_mode: "assigned" as const };

  expect(entryReceipt(assigned, participant, []).number).toBeNull();
  expect(entryReceipt(assigned, { ...participant, added_in_advance: true }, []).number).toBe("SW-0042");
});

test("someone with no name is the email alone", () => {
  expect(entryReceipt(competition, { ...participant, first_name: "", last_name: "" }, []).title).toBe(
    "ada@example.com",
  );
  expect(entryReceipt(competition, { ...participant, first_name: "", last_name: "" }, []).email).toBeNull();
});

test("one unnamed or identically named photo is not a line; distinct or several topics are, and only finished ones", () => {
  expect(entryReceipt(competition, participant, [topic("done")]).lines).toEqual([]);
  expect(
    entryReceipt({ ...competition, name: "Golden Hour" }, participant, [topic("done", "Golden Hour")]).lines,
  ).toEqual([]);
  expect(entryReceipt({ ...competition, name: "Golden Hour" }, participant, [topic("done", "Street")]).lines).toEqual([
    { id: "done-Street", name: "Street", number: 1, status: "done" },
  ]);
  expect(
    entryReceipt(competition, participant, [topic("done"), topic("missed"), topic("locked")]).lines.map(
      (line) => line.status,
    ),
  ).toEqual(["done", "missed"]);
});
