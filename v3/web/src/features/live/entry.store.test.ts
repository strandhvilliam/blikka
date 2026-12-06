import { expect, test } from "bun:test";
import { createEntryStore } from "./entry.store.ts";

const make = () => createEntryStore("c1");

test("a refusal asks for what the Api said is missing, and is shown until an answer changes", () => {
  const store = make();

  store.trigger.refused({ tag: "ClassRequired" });
  expect(store.getSnapshot().context).toMatchObject({ asked: { groups: true }, refused: "ClassRequired" });

  store.trigger.classPicked({ classId: "k1" });
  expect(store.getSnapshot().context).toMatchObject({ classId: "k1", refused: null, asked: { groups: true } });
});

test("a refusal without a tag is still shown", () => {
  const store = make();

  store.trigger.refused({ tag: undefined });
  expect(store.getSnapshot().context.refused).toBe("failed");
});

test("another number starts over what the Api asked for, and keeps what was typed", () => {
  const store = make();

  store.trigger.emailChanged({ email: "ada@example.com" });
  store.trigger.refused({ tag: "ReferenceRequired" });
  store.trigger.numberChosen({ number: 7, claim: true });

  expect(store.getSnapshot().context).toMatchObject({
    number: 7,
    claim: true,
    typedEmail: "ada@example.com",
    asked: { groups: false, listNumber: false },
    refused: null,
  });
});

test("refusalCleared clears the refusal without losing answers", () => {
  const store = make();

  store.trigger.emailChanged({ email: "ada@example.com" });
  store.trigger.refused({ tag: "AlreadyRegistered" });
  store.trigger.refusalCleared();

  expect(store.getSnapshot().context).toMatchObject({
    typedEmail: "ada@example.com",
    refused: null,
  });
});
