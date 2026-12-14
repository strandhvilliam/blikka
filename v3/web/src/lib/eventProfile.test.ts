import { describe, expect, it } from "bun:test";
import { deriveEventProfile, type EventProfileInput } from "./eventProfile.ts";

const baseInput: EventProfileInput = {
  competition: {
    topics_in_sequence: false,
    reference_mode: "assigned",
  },
  topics: [{ opens_at: null }],
  classes: [],
  divisions: [],
  rounds: [],
  registered: 42,
  notRegistered: 0,
};

describe("deriveEventProfile", () => {
  it("selects the room layout for a single-topic open event", () => {
    expect(deriveEventProfile(baseInput)).toEqual({
      structure: "single",
      order: "all",
      judging: "none",
      enrollment: "open",
      scale: "room",
      hasGroups: false,
      layout: "room",
    });
  });

  it("keeps the room layout when participant peer voting is added", () => {
    const profile = deriveEventProfile({
      ...baseInput,
      rounds: [{ voters: "participants" }],
    });

    expect(profile.judging).toBe("peer");
    expect(profile.layout).toBe("room");
  });

  it("selects the operations layout for a multi-topic marathon with classes and typed numbers", () => {
    const profile = deriveEventProfile({
      competition: {
        topics_in_sequence: false,
        reference_mode: "typed",
      },
      topics: [{ opens_at: null }, { opens_at: null }, { opens_at: null }],
      classes: [{ id: "c-1" }],
      divisions: [{ id: "d-1" }],
      rounds: [{ voters: "jury" }],
      registered: 800,
      notRegistered: 400,
    });

    expect(profile).toEqual({
      structure: "multi",
      order: "all",
      judging: "jury",
      enrollment: "roster",
      scale: "crowd",
      hasGroups: true,
      layout: "operations",
    });
  });

  it("switches a single-topic event to operations when a jury or large crowd is present", () => {
    const withJury = deriveEventProfile({
      ...baseInput,
      rounds: [{ voters: "jury" }],
    });

    expect(withJury.judging).toBe("jury");
    expect(withJury.layout).toBe("operations");

    const largeCrowd = deriveEventProfile({
      ...baseInput,
      registered: 220,
    });

    expect(largeCrowd.scale).toBe("crowd");
    expect(largeCrowd.layout).toBe("operations");
  });

  it("detects paced multi-topic structure and mixed judging", () => {
    const profile = deriveEventProfile({
      ...baseInput,
      competition: {
        topics_in_sequence: true,
        reference_mode: "assigned",
      },
      topics: [{ opens_at: null }, { opens_at: null }],
      rounds: [{ voters: "participants" }, { voters: "jury" }],
    });

    expect(profile.structure).toBe("paced");
    expect(profile.order).toBe("sequence");
    expect(profile.judging).toBe("mixed");
    expect(profile.layout).toBe("operations");
  });
});
