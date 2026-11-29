import { expect, test } from "bun:test";
import { parseParticipantSearch } from "./participantSearch.ts";

test("an empty URL is the first page with no filters", () => {
  expect(parseParticipantSearch({})).toEqual({});
});

test("page 1 is dropped, and so is a page that isn't a whole number above it", () => {
  expect(parseParticipantSearch({ page: 1 })).toEqual({});
  expect(parseParticipantSearch({ page: 3 })).toEqual({ page: 3 });
  expect(parseParticipantSearch({ page: "2" })).toEqual({ page: 2 });
  expect(parseParticipantSearch({ page: 2.5 })).toEqual({});
  expect(parseParticipantSearch({ page: -4 })).toEqual({});
  expect(parseParticipantSearch({ page: "next" })).toEqual({});
});

test("a number typed in the search is read back as text", () => {
  expect(parseParticipantSearch({ query: 42 })).toEqual({ query: "42" });
  expect(parseParticipantSearch({ query: true })).toEqual({ query: "true" });
  expect(parseParticipantSearch({ query: "" })).toEqual({});
  expect(parseParticipantSearch({ query: null })).toEqual({});
});

test("a status or sorting the Api doesn't take is dropped", () => {
  expect(parseParticipantSearch({ status: "working", sorting: "-name" })).toEqual({
    status: "working",
    sorting: "-name",
  });

  expect(parseParticipantSearch({ status: "asleep", sorting: "shoe_size" })).toEqual({});
  expect(parseParticipantSearch({ sorting: "--name" })).toEqual({});
});

test("class and division filters pass through, also the one for no class", () => {
  expect(parseParticipantSearch({ class_id: "none", division_id: "d1" })).toEqual({
    class_id: "none",
    division_id: "d1",
  });
});
