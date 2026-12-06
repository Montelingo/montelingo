import { describe, expect, it } from "vitest";

import type { ChapterState } from "@/features/map";

import { type OfflinePack, toOfflinePack } from "./offline-pack";
import { offlineScreenFor } from "./offline-screens";
import { LUKA, MIA, place, word } from "./test-fixtures";

const BUDVA_1_DONE: ChapterState = {
  id: "budva-1",
  lesson: "done",
  games: [
    { id: "memory", state: "available" },
    { id: "match", state: "locked" },
  ],
};
const BUDVA_2_NEW: ChapterState = {
  id: "budva-2",
  lesson: "todo",
  games: [
    { id: "memory", state: "locked" },
    { id: "match", state: "locked" },
  ],
};

function pack(
  id: string,
  states: readonly ChapterState[],
  playerId = MIA,
): OfflinePack {
  return toOfflinePack(
    {
      location: place(id, [word(1)], [word(2)]),
      regionName: "Obala",
      states,
    },
    playerId,
    null,
    1,
  );
}

const PACKS = [
  pack("budva", [BUDVA_1_DONE, BUDVA_2_NEW]),
  pack("kotor", []),
  // Only Luka opened Ulcinj on this device.
  pack("ulcinj", [], LUKA),
];

function screenFor(pathname: string) {
  return offlineScreenFor(pathname, PACKS, MIA);
}

describe("offlineScreenFor", () => {
  it("lists the player's kept places on the map", () => {
    expect(screenFor("/play")).toEqual({
      kind: "map",
      places: [
        { id: "budva", name: "budva", href: "/play/coast/budva" },
        { id: "kotor", name: "kotor", href: "/play/coast/kotor" },
      ],
    });
    expect(screenFor("/play/coast")).toMatchObject({ kind: "map" });
  });

  it("needs the internet for a region, a tab or a place with nothing kept", () => {
    for (const path of [
      "/play/north",
      "/play/words",
      "/play/words/memory",
      "/play/me/grown-ups",
      "/play/offline",
      "/play/coast/ulcinj",
      "/play/coast/herceg-novi",
      "/play/north/budva",
      "/account",
    ]) {
      expect(screenFor(path), path).toEqual({ kind: "needs-internet" });
    }
  });

  it("needs the internet when nothing is kept for the player", () => {
    expect(offlineScreenFor("/play", [], MIA)).toEqual({
      kind: "needs-internet",
    });
  });

  it("shows a kept place with its region and the player's states", () => {
    const screen = screenFor("/play/coast/budva/");

    expect(screen).toMatchObject({
      kind: "place",
      screen: {
        region: { id: "coast", name: "Obala" },
        location: { id: "budva", state: "available" },
      },
    });
    if (screen.kind !== "place") {
      throw new Error("not a place");
    }
    expect(
      screen.screen.location.chapters.map(({ chapterState }) => chapterState),
    ).toEqual([BUDVA_1_DONE, BUDVA_2_NEW]);
  });

  it("shows a chapter, with the place it leads back to", () => {
    expect(screenFor("/play/coast/budva/budva-1")).toMatchObject({
      kind: "chapter",
      screen: {
        chapter: { id: "budva-1", chapterState: BUDVA_1_DONE },
        placeHref: "/play/coast/budva",
        lessonHref: "/play/coast/budva/budva-1/lesson",
      },
    });
    expect(screenFor("/play/coast/budva/budva-9")).toEqual({
      kind: "needs-internet",
    });
  });

  it("leads from the lesson to Memory only when the server opened it", () => {
    expect(screenFor("/play/coast/budva/budva-1/lesson")).toMatchObject({
      kind: "lesson",
      nextHref: "/play/coast/budva/budva-1/memory",
    });
    expect(screenFor("/play/coast/budva/budva-2/lesson")).toMatchObject({
      kind: "lesson",
      nextHref: undefined,
    });
  });

  it("gives a game its state from the pack, and Match after Memory when open", () => {
    expect(screenFor("/play/coast/budva/budva-1/memory")).toMatchObject({
      kind: "game",
      gameId: "memory",
      gameState: "available",
      nextHref: undefined,
    });
    expect(screenFor("/play/coast/budva/budva-2/match")).toMatchObject({
      kind: "game",
      gameId: "match",
      gameState: "locked",
    });
  });

  it("has no state for a game whose chapter the pack has none for", () => {
    expect(screenFor("/play/coast/kotor/kotor-1/memory")).toMatchObject({
      kind: "game",
      gameState: null,
    });
  });

  it("needs the internet for anything else under a chapter", () => {
    expect(screenFor("/play/coast/budva/budva-1/spell")).toEqual({
      kind: "needs-internet",
    });
    expect(screenFor("/play/coast/budva/budva-1/lesson/x")).toEqual({
      kind: "needs-internet",
    });
  });
});
