import { expect, test } from "bun:test";
import { syncRows } from "./NameRows.logic.ts";

test("removes what's no longer listed, then creates and updates the rows in order", async () => {
  const calls: Array<string> = [];

  await syncRows(
    [
      { id: "a", name: "Red" },
      { id: "b", name: "Blue" },
      { id: "c", name: "Green" },
    ],
    [
      { key: "c", id: "c", name: "Green" },
      { key: "new", id: null, name: " Yellow " },
      { key: "a", id: "a", name: "Crimson" },
    ],
    {
      remove: async (id) => calls.push(`remove ${id}`),
      create: async (row, name, place) => void calls.push(`create ${row.key} ${name} ${place}`),
      differs: (before, name) => before?.name !== name,
      update: async (id, name, place) => calls.push(`update ${id} ${name} ${place}`),
    },
  );

  expect(calls).toEqual(["remove b", "create new Yellow 2", "update a Crimson 3"]);
});

test("stops at the first call that fails", async () => {
  const calls: Array<string> = [];

  const saving = syncRows([{ id: "a", name: "Red" }], [{ key: "x", id: null, name: "Blue" }], {
    remove: () => Promise.reject(new Error("refused")),
    create: async (row) => void calls.push(row.key),
    differs: () => true,
    update: async (id) => calls.push(id),
  });

  const failure = await saving.then(
    () => null,
    (error) => (error instanceof Error ? error.message : String(error)),
  );

  expect(failure).toContain("refused");
  expect(calls).toEqual([]);
});
