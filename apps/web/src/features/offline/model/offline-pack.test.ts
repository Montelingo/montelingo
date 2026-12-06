import { describe, expect, it } from "vitest";

import type { ChapterState, LocationDetail } from "@/features/map";

import {
  type OfflinePack,
  packImageUrls,
  toOfflinePack,
  toOpenedPlace,
  unusedImageUrls,
  withFinishedOffline,
  withServerState,
} from "./offline-pack";
import { LUKA, MIA, place, word } from "./test-fixtures";

const ORIGIN = "https://app.test";

function state(id: string, lesson: "todo" | "done"): ChapterState {
  return {
    id,
    lesson,
    games: [
      { id: "memory", state: lesson === "done" ? "available" : "locked" },
      { id: "match", state: "locked" },
    ],
  };
}

const KOTOR = place("kotor", [word(1), word(2)], [word(3, false), word(1)]);

describe("packImageUrls", () => {
  it("lists both files of every word with a picture, each once", () => {
    expect(packImageUrls(KOTOR)).toEqual([
      "/media/words/0001.webp?v=aa1",
      "/media/words/0001-512.webp?v=bb1",
      "/media/words/0002.webp?v=aa2",
      "/media/words/0002-512.webp?v=bb2",
    ]);
  });

  it("lists nothing for a place whose words have no pictures yet", () => {
    expect(packImageUrls(place("budva", [word(4, false)]))).toEqual([]);
  });
});

describe("toOfflinePack", () => {
  const kotorStates = [state("kotor-1", "done"), state("kotor-2", "todo")];

  it("keeps the place with the opening player's states", () => {
    expect(
      toOfflinePack(
        { location: KOTOR, regionName: "Obala", states: kotorStates },
        MIA,
        null,
        5,
      ),
    ).toEqual({
      v: 1,
      location: KOTOR,
      region_name: "Obala",
      opened_at: 5,
      states: { [MIA]: kotorStates },
    });
  });

  it("replaces this player's states and keeps every other player's", () => {
    const previous = toOfflinePack(
      {
        location: KOTOR,
        regionName: "Obala",
        states: [state("kotor-1", "todo")],
      },
      MIA,
      toOfflinePack(
        { location: KOTOR, regionName: "Obala", states: kotorStates },
        LUKA,
        null,
        1,
      ),
      2,
    );

    const pack = toOfflinePack(
      { location: KOTOR, regionName: "Obala", states: kotorStates },
      MIA,
      previous,
      3,
    );

    expect(pack.states).toEqual({ [MIA]: kotorStates, [LUKA]: kotorStates });
    expect(pack.opened_at).toBe(3);
  });

  it.each([
    [
      "progress failed",
      { location: KOTOR, regionName: "Obala", states: null },
      MIA,
    ],
    [
      "the player is not known",
      { location: KOTOR, regionName: "Obala", states: kotorStates },
      null,
    ],
  ])("keeps the states it had when %s", (_case, opened, playerId) => {
    const previous = toOfflinePack(
      {
        location: KOTOR,
        regionName: "Obala",
        states: [state("kotor-1", "todo")],
      },
      MIA,
      null,
      1,
    );

    expect(toOfflinePack(opened, playerId, previous, 2).states).toEqual(
      previous.states,
    );
  });
});

describe("toOpenedPlace", () => {
  const screen = {
    ...KOTOR,
    chapters: KOTOR.chapters.map((chapter) => ({
      ...chapter,
      chapterState: state(chapter.id, "done"),
    })),
  };

  it("keeps the content apart from the states", () => {
    expect(toOpenedPlace(screen, "Obala")).toEqual({
      location: KOTOR,
      regionName: "Obala",
      states: [state("kotor-1", "done"), state("kotor-2", "done")],
    });
  });

  it("has no states when progress failed", () => {
    const failed = {
      ...screen,
      chapters: screen.chapters.map((c) => ({ ...c, chapterState: null })),
    };

    expect(toOpenedPlace(failed, "Obala").states).toBeNull();
  });
});

describe("unusedImageUrls", () => {
  const pack = (location: LocationDetail): OfflinePack =>
    toOfflinePack(
      { location, regionName: "Obala", states: null },
      null,
      null,
      1,
    );

  it("drops the images no pack needs, such as a redrawn word's old file", () => {
    const cached = [
      `${ORIGIN}/media/words/0001.webp?v=aa1`,
      `${ORIGIN}/media/words/0001.webp?v=old`,
      `${ORIGIN}/media/words/0009-512.webp?v=bb9`,
      `${ORIGIN}/media/words/0004.webp?v=aa4`,
    ];

    expect(
      unusedImageUrls(
        cached,
        [pack(KOTOR), pack(place("budva", [word(4)]))],
        ORIGIN,
      ),
    ).toEqual([
      `${ORIGIN}/media/words/0001.webp?v=old`,
      `${ORIGIN}/media/words/0009-512.webp?v=bb9`,
    ]);
  });

  it("drops every image when no place is kept", () => {
    const cached = [`${ORIGIN}/media/words/0001.webp?v=aa1`];

    expect(unusedImageUrls(cached, [], ORIGIN)).toEqual(cached);
  });
});

describe("withFinishedOffline", () => {
  const states = [state("kotor-1", "done"), state("kotor-2", "todo")];

  it("marks a lesson done, and opens none of its games", () => {
    expect(
      withFinishedOffline(states, { chapter: "kotor-2", kind: "lesson" }),
    ).toEqual([
      state("kotor-1", "done"),
      { ...state("kotor-2", "todo"), lesson: "done" },
    ]);
  });

  it("marks an open game completed", () => {
    const [kotor1] = withFinishedOffline(states, {
      chapter: "kotor-1",
      kind: "game",
      game: "memory",
    });

    expect(kotor1?.games).toEqual([
      { id: "memory", state: "completed" },
      { id: "match", state: "locked" },
    ]);
  });

  it("never opens a game the server has not opened", () => {
    expect(
      withFinishedOffline(states, {
        chapter: "kotor-1",
        kind: "game",
        game: "match",
      }),
    ).toEqual(states);
  });
});

describe("withServerState", () => {
  const pack = toOfflinePack(
    {
      location: KOTOR,
      regionName: "Obala",
      states: [state("kotor-1", "todo"), state("kotor-2", "todo")],
    },
    MIA,
    null,
    1,
  );

  it("takes the server's answer as the player's state of that chapter", () => {
    const answer = state("kotor-1", "done");

    expect(withServerState(pack, MIA, answer)?.states[MIA]).toEqual([
      answer,
      state("kotor-2", "todo"),
    ]);
  });

  it("changes nothing of a chapter or player the pack does not hold", () => {
    expect(withServerState(pack, MIA, state("budva-1", "done"))).toBeNull();
    expect(withServerState(pack, LUKA, state("kotor-1", "done"))).toBeNull();
  });
});
