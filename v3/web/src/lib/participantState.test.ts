import { expect, test } from "bun:test";
import { topicStripe } from "./participantState.ts";

test("the topic stripe has one hard-edged segment per topic", () => {
  expect(topicStripe(["done", "locked"], "2px")).toBe(
    "linear-gradient(to right, var(--color-blue-hour) calc(0 * (100% + 2px) / 2) calc(1 * (100% + 2px) / 2 - 2px), transparent 0 calc(1 * (100% + 2px) / 2), color-mix(in oklab, var(--color-muted-foreground) 18%, transparent) calc(1 * (100% + 2px) / 2) calc(2 * (100% + 2px) / 2 - 2px), transparent 0 calc(2 * (100% + 2px) / 2))",
  );
});
