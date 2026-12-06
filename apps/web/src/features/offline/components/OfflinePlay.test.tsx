import "fake-indexeddb/auto";

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import type * as Games from "@/features/games";
import type { ChapterState } from "@/features/map";
import { renderWithIntl } from "@/i18n/testing";

import { resetQueueSchedule } from "../model/device-data";
import { toOfflinePack } from "../model/offline-pack";
import {
  addQueued,
  readPack,
  readQueue,
  writeActivePlayer,
  writeOwner,
  writePack,
} from "../model/offline-store";
import { ACCOUNT, MIA, place, queued, word } from "../model/test-fixtures";
import { OfflinePlay } from "./OfflinePlay";

// The lesson and the games are stand-ins: their own tests play them. These
// check what /play/offline gives them and does with what they finish.
type Finishable = {
  placeHref: string;
  nextHref?: string;
  learnerName?: string;
  onFinished?: () => void;
  onCompleted?: () => void;
};

function stub(name: string) {
  return function Stub(props: Finishable) {
    return (
      <div data-testid={name} data-next={props.nextHref ?? ""}>
        <p>{props.learnerName ?? "no name"}</p>
        <button
          type="button"
          onClick={() => (props.onFinished ?? props.onCompleted)?.()}
        >
          Finish {name}
        </button>
      </div>
    );
  };
}

vi.mock("@/features/lessons", () => ({ LessonCards: stub("lesson") }));
vi.mock("@/features/games", async (importOriginal) => ({
  ...(await importOriginal<typeof Games>()),
  MemoryGame: stub("memory"),
  MatchGame: stub("match"),
}));

const api = vi.hoisted(() => ({
  activePlayerId: vi.fn(),
  currentUserId: vi.fn<() => Promise<string | null>>(),
  sendQueuedResult: vi.fn<() => Promise<ChapterState>>(),
}));
vi.mock("../api/offline-browser-api", () => api);

const NEW: ChapterState = {
  id: "kotor-1",
  lesson: "todo",
  games: [
    { id: "memory", state: "locked" },
    { id: "match", state: "locked" },
  ],
};
const LESSON_DONE: ChapterState = {
  ...NEW,
  lesson: "done",
  games: [
    { id: "memory", state: "available" },
    { id: "match", state: "locked" },
  ],
};

// Kotor, with one chapter of six pictured words: enough to deal both games.
const KOTOR = place(
  "kotor",
  [1, 2, 3, 4, 5, 6].map((n) => word(n)),
);

async function keepKotor(state: ChapterState) {
  await writeOwner(ACCOUNT);
  await writeActivePlayer(MIA);
  await writePack(
    toOfflinePack(
      { location: KOTOR, regionName: "Obala", states: [state] },
      MIA,
      null,
      1,
    ),
  );
}

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return renderWithIntl(<OfflinePlay />);
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  api.currentUserId.mockReset().mockResolvedValue(ACCOUNT);
  api.sendQueuedResult.mockReset().mockResolvedValue(LESSON_DONE);
  resetQueueSchedule();
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("OfflinePlay", () => {
  it("says the screen needs the internet when this device kept nothing", async () => {
    renderAt("/play");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Nema interneta" }),
    ).toBeInTheDocument();
  });

  it("says a screen that does not work offline needs the internet", async () => {
    await keepKotor(NEW);
    renderAt("/play/words");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Nema interneta" }),
    ).toBeInTheDocument();
  });

  it("lists the kept places on the map, each opening its place", async () => {
    await keepKotor(NEW);
    const { container } = renderAt("/play");

    const places = await screen.findByRole("list", {
      name: "Mjesta na ovom uređaju",
    });
    expect(
      screen.getByRole("heading", { level: 1, name: "Igraj bez interneta" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "kotor" })).toHaveAttribute(
      "href",
      "/play/coast/kotor",
    );
    expect(places).toContainElement(
      screen.getByRole("link", { name: "kotor" }),
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows a kept place, in its region, with its chapters", async () => {
    await keepKotor(NEW);
    renderAt("/play/coast/kotor");

    expect(
      await screen.findByRole("heading", { level: 1, name: "kotor" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Obala" })).toHaveAttribute(
      "href",
      "/play/coast",
    );
    expect(screen.getByRole("link", { name: /^Poglavlje 1/ })).toHaveAttribute(
      "href",
      "/play/coast/kotor/kotor-1",
    );
  });

  it("queues a lesson seen offline, and marks it done without opening a game", async () => {
    await keepKotor(NEW);
    renderAt("/play/coast/kotor/kotor-1/lesson");

    const lesson = await screen.findByTestId("lesson");
    // Memory is still locked, so Bravo leads back to the place.
    expect(lesson).toHaveAttribute("data-next", "");
    expect(screen.getByText("no name")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Finish lesson" }),
    );

    await waitFor(async () => {
      expect((await readQueue()).map(({ result }) => result)).toMatchObject([
        {
          kind: "lesson",
          chapter: "kotor-1",
          user_id: ACCOUNT,
          player_id: MIA,
        },
      ]);
    });
    // The pack is marked after the result is queued.
    await waitFor(async () => {
      expect((await readPack("kotor"))?.states[MIA]).toEqual([
        { ...NEW, lesson: "done" },
      ]);
    });
  });

  it("says why a game the server has not opened is shut", async () => {
    await keepKotor(NEW);
    renderAt("/play/coast/kotor/kotor-1/memory");

    expect(
      await screen.findByText("Prvo pogledaj lekciju. Onda možeš igrati."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("memory")).not.toBeInTheDocument();
  });

  it("plays an open game and queues it, with no name and no way on to a locked game", async () => {
    await keepKotor(LESSON_DONE);
    renderAt("/play/coast/kotor/kotor-1/memory");

    const game = await screen.findByTestId("memory");
    expect(game).toHaveAttribute("data-next", "");
    expect(screen.getByText("no name")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Finish memory" }),
    );

    await waitFor(async () => {
      expect((await readQueue()).map(({ result }) => result)).toMatchObject([
        { kind: "game", game: "memory", chapter: "kotor-1" },
      ]);
    });
  });

  it("sends the queue once the network is back", async () => {
    await keepKotor(NEW);
    // The page finds nothing to send while there is no network.
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    renderAt("/play/coast/kotor");
    await screen.findByRole("heading", { level: 1, name: "kotor" });
    await addQueued(queued("kotor-1"));
    expect(api.sendQueuedResult).not.toHaveBeenCalled();

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    window.dispatchEvent(new Event("online"));

    await waitFor(() => {
      expect(api.sendQueuedResult).toHaveBeenCalledTimes(1);
    });
    await waitFor(async () => {
      expect(await readQueue()).toEqual([]);
    });
  });
});
