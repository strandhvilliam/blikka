import { afterEach, expect, test } from "bun:test";
import { act } from "react";
import { createAgent } from "@ui-sdk/react/agent";
import type { Ballot, BallotDetail } from "@/api/ballots.ts";
import { type Mounted, mountComponent, setupDom } from "@/test/dom.ts";
import { BallotFinished } from "./BallotFinished.tsx";

setupDom();

const agent = createAgent();
let mounted: Mounted | null = null;

afterEach(async () => {
  if (mounted) {
    await mounted.unmount();
    mounted = null;
  }
});

const baseBallot: Ballot = {
  id: "b1",
  round_id: "r1",
  round_name: "I rörelse",
  target: "photo",
  rules: { method: "pick", max_votes: 1, favorite: false },
  opens_at: "2026-12-01T10:00:00.000Z",
  closes_at: "2026-12-03T10:00:00.000Z",
  competition_id: "c1",
  competition_name: "Fotodagen",
  time_zone: "Europe/Stockholm",
  votes: 1,
  submitted_at: "2026-12-02T11:30:00.000Z",
};

const nextBallot: Ballot = {
  ...baseBallot,
  id: "b2",
  round_id: "r2",
  round_name: "Porträtt",
  votes: 0,
  submitted_at: null,
};

const entries: BallotDetail["entries"] = [
  { id: "e1", number: 5, photos: [{ submission_id: "s1", topic_name: "I rörelse", topic_position: 1 }] },
  { id: "e2", number: 9, photos: [{ submission_id: "s2", topic_name: "I rörelse", topic_position: 1 }] },
];

test("BallotFinished shows chosen entry receipt and moves to the next round or portal", async () => {
  const chosenNextIds: Array<string> = [];
  let openedPortal = 0;

  mounted = await mountComponent(
    <BallotFinished
      detail={{
        ballot: baseBallot,
        entries,
        votes: [{ entry_id: "e1", value: 1, favorite: false, note: null }],
      }}
      deadlineText="Dec 3, 2026, 11:00 AM"
      nextBallot={nextBallot}
      onNextBallot={(ballot) => {
        chosenNextIds.push(ballot.id);
      }}
      onOpenPortal={() => {
        openedPortal += 1;
      }}
    />,
  );

  expect(document.body.textContent).toContain("Entry 5");
  expect(document.body.textContent).toContain("Porträtt");
  expect(document.body.textContent).not.toContain("See your picks");
  expect(document.body.textContent).not.toContain("See your ratings");

  const controls = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");

  for (const control of controls) {
    expect(control.label).toBeTruthy();
  }

  let result: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    result = await agent.act({
      steps: [
        { ref: "Next round", action: "press" },
        { ref: "Back to portal", action: "press" },
      ],
    });
  });

  expect(result?.ok).toBe(true);
  expect(chosenNextIds).toEqual(["b2"]);
  expect(openedPortal).toBe(1);
});

test("BallotFinished allows reviewing photos for multi-pick rounds", async () => {
  let reviewed = 0;

  mounted = await mountComponent(
    <BallotFinished
      detail={{
        ballot: { ...baseBallot, rules: { method: "pick", max_votes: 5, favorite: true } },
        entries,
        votes: [
          { entry_id: "e1", value: 1, favorite: true, note: null },
          { entry_id: "e2", value: 1, favorite: false, note: null },
        ],
      }}
      deadlineText={null}
      onReview={() => {
        reviewed += 1;
      }}
    />,
  );

  expect(document.body.textContent).toContain("02/05");

  let result: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "See your picks", action: "press" }],
    });
  });

  expect(result?.ok).toBe(true);
  expect(reviewed).toBe(1);
});

test("BallotFinished labels the review button for rating rounds", async () => {
  let reviewed = 0;

  mounted = await mountComponent(
    <BallotFinished
      detail={{
        ballot: { ...baseBallot, rules: { method: "rating", scale: 10, favorite: true } },
        entries,
        votes: [{ entry_id: "e1", value: 9, favorite: true, note: null }],
      }}
      deadlineText={null}
      onReview={() => {
        reviewed += 1;
      }}
    />,
  );

  expect(document.body.textContent).toContain("Entry 5");

  let result: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "See your ratings", action: "press" }],
    });
  });

  expect(result?.ok).toBe(true);
  expect(reviewed).toBe(1);
});

test("BallotFinished renders a single contact-sheet image for series rounds", async () => {
  const seriesEntries: BallotDetail["entries"] = [
    {
      id: "e1",
      number: 3,
      photos: [
        { submission_id: "s1", topic_name: "Light", topic_position: 1 },
        { submission_id: "s2", topic_name: "Shadow", topic_position: 2 },
        { submission_id: "s3", topic_name: "Motion", topic_position: 3 },
        { submission_id: "s4", topic_name: "Quiet", topic_position: 4 },
      ],
    },
  ];

  mounted = await mountComponent(
    <BallotFinished
      detail={{
        ballot: {
          ...baseBallot,
          target: "series",
          round_name: "8 hours series",
          rules: { method: "pick", max_votes: 10, favorite: true },
        },
        entries: seriesEntries,
        votes: [{ entry_id: "e1", value: 1, favorite: true, note: null }],
      }}
      deadlineText={null}
    />,
  );

  expect(document.body.textContent).toContain("01/10");
  expect(document.body.textContent).toContain("Entry 3");

  const images = document.querySelectorAll("img");

  expect(images).toHaveLength(1);
  expect(images[0]?.getAttribute("src")).toStartWith("data:image/svg+xml;charset=utf-8,");
});
