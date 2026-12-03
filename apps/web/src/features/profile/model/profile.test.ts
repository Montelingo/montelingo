import { describe, expect, it } from "vitest";

import {
  AGE_BANDS,
  AVATARS,
  avatarSrc,
  type Profile,
  toExplorer,
  toProfile,
} from "./profile";

const MIA: Profile = {
  name: "Mia",
  ageBand: "5-6",
  avatar: "owl",
  isComplete: true,
};

describe("toProfile", () => {
  it("maps the API's profile", () => {
    expect(
      toProfile({
        name: "Mia",
        age_band: "5-6",
        avatar: "owl",
        is_complete: true,
      }),
    ).toEqual(MIA);
  });

  it("keeps a profile that is not set up yet", () => {
    expect(
      toProfile({
        name: null,
        age_band: null,
        avatar: null,
        is_complete: false,
      }),
    ).toEqual({ name: null, ageBand: null, avatar: null, isComplete: false });
  });
});

describe("toExplorer", () => {
  // The title is the catalogs' profile.explorer.bands (ADR 0011).
  it.each(["3-4", "5-6", "7"] as const)(
    "carries the band of a child aged %s",
    (ageBand) => {
      expect(toExplorer({ ...MIA, ageBand })).toEqual({
        name: "Mia",
        avatar: "owl",
        ageBand,
      });
    },
  );

  it("has no explorer until the profile is complete", () => {
    expect(toExplorer({ ...MIA, isComplete: false })).toBeNull();
    expect(
      toExplorer({
        name: null,
        ageBand: null,
        avatar: null,
        isComplete: false,
      }),
    ).toBeNull();
  });
});

describe("the choices", () => {
  it("lists the six buddies in the Figma order, each with its picture", () => {
    expect(AVATARS).toEqual(["fox", "bear", "bunny", "frog", "owl", "cat"]);
    expect(avatarSrc("frog")).toBe("/learner/avatar-frog.svg");
  });

  it("lists the three age bands, youngest first", () => {
    expect(AGE_BANDS.map(({ id }) => id)).toEqual(["3-4", "5-6", "7"]);
  });
});
