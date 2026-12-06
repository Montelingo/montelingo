import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

import { setUpProfileAndOpenMap } from "./profile";

// Offline play, end to end (#219, ADR 0010), on the production build the
// stack serves. Online, Budva's screen keeps the place on the device and the
// service worker takes over. Offline, Na plaži's lesson and memory game play
// from the device with every picture, and a place never opened says it needs
// the internet. Back online, the queue sends the lesson, then the game, and
// the map shows what they did.
//
// Budva is set up through the API so that Na plaži's memory game is its last
// step: the lesson is recorded, or the game would not open offline (the
// server decides every lock), and everything else of Budva is done. The
// offline lesson is then a replay, and the offline game completes Budva,
// which opens Kotor: something only the server's answer can show.

const BUDVA = "/play/coast/budva";
const NA_PLAZI = `${BUDVA}/budva-beach`;
const MEMORY_URL = `${NA_PLAZI}/memory`;
// A place this account never opened, so this device keeps nothing of it.
const KOTOR = "/play/coast/kotor";
// Na plaži has 10 words; its memory game deals 6 of them, two cards each.
const NA_PLAZI_WORD_COUNT = 10;
const MEMORY_CARD_COUNT = 12;

// What the queue sends, in this order: the lesson before the game behind it.
const QUEUED = [
  "/api/v1/chapters/budva-beach/lesson",
  "/api/v1/chapters/budva-beach/games/memory/result",
];

// Everything of Budva but Na plaži's memory game, through the API.
const SET_UP = [
  "budva-beach/lesson",
  "budva-beach/games/match/result",
  "budva-summer-clothes/lesson",
  "budva-summer-clothes/games/memory/result",
  "budva-summer-clothes/games/match/result",
];

// A memory card's accessible name while it is face down, and once its pair is
// found (as in chapter-results.spec.ts).
const FACE_DOWN = /^karta \d+, licem dolje$/;
const PAIR_FOUND = /, par pronađen$/;
const TURN_ENDED = new RegExp(`${FACE_DOWN.source}|${PAIR_FOUND.source}`);

/** A new account with its child's profile, on the map. */
async function newLearner(page: Page) {
  const email = `e2e-offline-${randomUUID()}@example.com`;
  const password = `e2e-${randomUUID()}`;
  await page.goto("/sign-up");
  await page.getByLabel("E-pošta odrasle osobe").fill(email);
  await page.getByLabel("Lozinka", { exact: true }).fill(password);
  await page.getByLabel("Potvrdi lozinku").fill(password);
  await page
    .getByRole("checkbox", { name: /Ja sam roditelj ili staratelj/ })
    .check();
  await page.getByRole("button", { name: "Napravi nalog" }).click();
  // Sign-up hashes the password and signs in: slow when several run at once.
  await expect(page).toHaveURL("/play/welcome", { timeout: 15_000 });
  await setUpProfileAndOpenMap(page);
}

/** Records a lesson or game through the API, as the screens do (ADR 0004). */
async function record(page: Page, path: string) {
  const response = await page.request.post(`/api/v1/chapters/${path}`, {
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(response.status(), path).toBe(200);
}

/** The active player's id, which the queue sends with each result. */
async function activePlayerId(page: Page): Promise<string> {
  const response = await page.request.get("/api/v1/players");
  expect(response.status()).toBe(200);
  const players = (await response.json()) as {
    id: string;
    is_active: boolean;
  }[];
  const active = players.find(({ is_active }) => is_active);
  if (active === undefined) {
    throw new Error("the account has no active player");
  }
  return active.id;
}

/** A place's state, as `GET /progress` answers it. */
async function placeState(page: Page, placeId: string): Promise<string> {
  const response = await page.request.get("/api/v1/progress");
  expect(response.status()).toBe(200);
  const { locations } = (await response.json()) as {
    locations: { id: string; state: string }[];
  };
  return locations.find(({ id }) => id === placeId)?.state ?? "missing";
}

/**
 * Whether this device keeps `placeId` for offline play: its pack is in
 * IndexedDB, with a player's states, and both files of every word image it
 * needs are in the word images' cache (ADR 0010). Runs in the page. It opens
 * the database only once the app has made it: opening it first would make
 * an empty one, which the app would not upgrade.
 */
function isPlaceKept(placeId: string): Promise<boolean> {
  type Word = { imageUrl: string | null; imageUrl512: string | null };
  type Pack = {
    location: { chapters: { words: Word[] }[] };
    states: Record<string, unknown[]>;
  };
  const DB_NAME = "montelingo-offline";

  return (async () => {
    const databases = await indexedDB.databases();
    if (!databases.some(({ name }) => name === DB_NAME)) {
      return false;
    }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    let pack: Pack | undefined;
    try {
      if (!db.objectStoreNames.contains("packs")) {
        return false;
      }
      pack = await new Promise<Pack | undefined>((resolve, reject) => {
        const request = db
          .transaction("packs")
          .objectStore("packs")
          .get(placeId);
        request.onsuccess = () => resolve(request.result as Pack | undefined);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
    if (pack === undefined || Object.keys(pack.states).length === 0) {
      return false;
    }
    const urls = pack.location.chapters
      .flatMap(({ words }) => words)
      .flatMap(({ imageUrl, imageUrl512 }) => [imageUrl, imageUrl512])
      .filter((url): url is string => url !== null);
    const cache = await caches.open("montelingo-words");
    const cached = await Promise.all(urls.map((url) => cache.match(url)));
    return urls.length > 0 && cached.every((match) => match !== undefined);
  })();
}

type PictureLog = { shown: string[]; failed: string[] };

/**
 * From every page load on, notes each word picture that loads (by its word,
 * where its card names it) and each that fails: an offline page shows a
 * placeholder for a picture that was not kept.
 */
function logWordPictures() {
  const log: PictureLog = { shown: [], failed: [] };
  (window as { wordPictures?: PictureLog }).wordPictures = log;
  const note = (event: Event, into: string[]) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) {
      return;
    }
    const { pathname } = new URL(image.currentSrc || image.src);
    if (pathname.startsWith("/media/words/")) {
      into.push(
        image.closest('[role="img"]')?.getAttribute("aria-label") ?? pathname,
      );
    }
  };
  // On the document: an element's `load` never reaches the window.
  document.addEventListener("load", (event) => note(event, log.shown), true);
  document.addEventListener("error", (event) => note(event, log.failed), true);
}

function wordPictures(page: Page): Promise<PictureLog | undefined> {
  return page.evaluate(
    () => (window as { wordPictures?: PictureLog }).wordPictures,
  );
}

/** Na plaži's lesson and games, on its chapter's screen. */
function naPlazi(page: Page) {
  return page.getByRole("list", { name: "Na plaži: lekcija i igre" });
}

/**
 * Follows a "Bravo!" screen's link, named `label`, to `url`, retrying while
 * the screen still ignores presses: its buttons wait a moment after it
 * appears (as in chapter-results.spec.ts).
 */
async function followFromBravo(page: Page, label: string, url: string) {
  const link = page.getByRole("link", { name: label });
  await expect(async () => {
    if (await link.isVisible()) {
      await link.click({ timeout: 1_000 });
    }
    await expect(page).toHaveURL(url, { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

/**
 * Every pair of the memory game on screen, to "Bravo!", by the cards'
 * accessible names, so any shuffle works (as in chapter-results.spec.ts).
 */
async function findAllPairs(page: Page) {
  const cards = page
    .getByRole("group", { name: "Memorija" })
    .getByRole("button");
  await expect(cards).toHaveCount(MEMORY_CARD_COUNT);
  const cardName = (index: number) =>
    cards.nth(index).locator(".sr-only").textContent();

  const last = MEMORY_CARD_COUNT - 1;
  const seenAt = new Map<string, number>();
  for (let index = 0; index <= last; index += 1) {
    const first = cards.nth(index);
    const name = await cardName(index);
    if (name !== null && PAIR_FOUND.test(name)) {
      continue;
    }
    await first.click();
    await expect(first).not.toHaveAccessibleName(FACE_DOWN);
    const word = await cardName(index);
    if (word === null) {
      throw new Error("the card has no name");
    }
    const pairIndex = seenAt.get(word);
    seenAt.set(word, index);
    const otherIndex = pairIndex ?? index + 1;
    await cards.nth(otherIndex).click();
    if (index === last || otherIndex === last) {
      break;
    }
    await expect(first).toHaveAccessibleName(
      pairIndex === undefined ? TURN_ENDED : PAIR_FOUND,
    );
  }
  await expect(page.getByRole("heading", { name: /^Bravo/ })).toBeVisible();
}

test("a kept place plays offline, and its results reach the API in order once back online (#219)", async ({
  page,
  context,
}, testInfo) => {
  // Offline play is the same in both orientations, and each run spends one of
  // the sign-ups an IP gets an hour (see the budget in tests/e2e/README.md).
  test.skip(
    testInfo.project.name !== "tablet-portrait",
    "One sign-up: runs in tablet-portrait",
  );
  // Sign-up, a lesson of ten words that plays itself, and a memory game.
  test.setTimeout(180_000);
  await context.addInitScript(logWordPictures);

  // Every chapter result that reaches the API from the browser: the queue's.
  const sent: { path: string; playerId: string | null; status: number }[] = [];
  context.on("response", (response) => {
    const url = new URL(response.url());
    if (
      response.request().method() === "POST" &&
      url.pathname.startsWith("/api/v1/chapters/")
    ) {
      sent.push({
        path: url.pathname,
        playerId: url.searchParams.get("player_id"),
        status: response.status(),
      });
    }
  });

  let playerId = "";
  await test.step("sign in, and set Budva up so that Na plaži's memory game is its last step", async () => {
    await newLearner(page);
    playerId = await activePlayerId(page);
    for (const path of SET_UP) {
      await record(page, path);
    }
    expect(await placeState(page, "budva")).toBe("in-progress");
    expect(await placeState(page, "kotor")).toBe("locked");
  });

  await test.step("open Budva online: the service worker is active, and the place is kept", async () => {
    await page.goto(BUDVA);
    await expect(
      page.getByRole("heading", { level: 1, name: "Budva" }),
    ).toBeVisible();
    // Registered once the first page loaded, active by now or soon.
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const registration = await navigator.serviceWorker.ready;
          return registration.active?.state;
        }),
      )
      .toBe("activated");
    await expect
      .poll(() =>
        page.evaluate(() => navigator.serviceWorker.controller?.state),
      )
      .toBe("activated");
    await expect
      .poll(() => page.evaluate(isPlaceKept, "budva"), { timeout: 30_000 })
      .toBe(true);
  });

  await context.setOffline(true);

  await test.step("offline, a place never opened says it needs the internet", async () => {
    await page.goto(KOTOR);
    await expect(page).toHaveURL(KOTOR);
    await expect(
      page.getByRole("heading", { level: 1, name: "Nema interneta" }),
    ).toBeVisible();
    await expect(page.getByText("Ovaj ekran treba internet.")).toBeVisible();
  });

  await test.step("offline, the map lists Budva, and opens it and Na plaži", async () => {
    await page.goto("/play");
    await expect(page).toHaveURL("/play");
    await expect(
      page.getByRole("heading", { level: 1, name: "Igraj bez interneta" }),
    ).toBeVisible();
    await page
      .getByRole("list", { name: "Mjesta na ovom uređaju" })
      .getByRole("link", { name: "Budva" })
      .click();
    await expect(page).toHaveURL(BUDVA);

    await page
      .getByRole("list", { name: "Poglavlja" })
      .getByRole("link", { name: /^Na plaži/ })
      .click();
    await expect(page).toHaveURL(NA_PLAZI);
    await expect(
      naPlazi(page).getByRole("link", { name: /^Memorija/ }),
    ).toBeVisible();
  });

  await test.step("offline, the lesson plays every picture, and its Bravo claims no reward", async () => {
    await naPlazi(page)
      .getByRole("link", { name: /^Lekcija/ })
      .click();
    await expect(page).toHaveURL(`${NA_PLAZI}/lesson`);
    await page.getByRole("button", { name: "Počni" }).click();
    // Twenty cards, a second each (longer while a recording plays), then Bravo.
    await expect(page.getByRole("heading", { name: /^Bravo/ })).toBeVisible({
      timeout: (NA_PLAZI_WORD_COUNT * 2 + 30) * 1000,
    });
    await expect(page.getByText(/^\+\d+ src/)).toHaveCount(0);

    const pictures = await wordPictures(page);
    expect(pictures?.failed).toEqual([]);
    expect(new Set(pictures?.shown).size).toBe(NA_PLAZI_WORD_COUNT);
  });

  await test.step("offline, the lesson's Igraj! opens Memory: every picture shows, and it plays to Bravo", async () => {
    await followFromBravo(page, "Igraj!", MEMORY_URL);
    const pictures = page
      .getByRole("group", { name: "Memorija" })
      .locator("img");
    await expect(pictures).toHaveCount(MEMORY_CARD_COUNT);
    // Every card's picture loaded: a missing one would be its placeholder.
    await expect
      .poll(() =>
        pictures.evaluateAll((images) =>
          (images as HTMLImageElement[]).every(
            (image) => image.complete && image.naturalWidth > 0,
          ),
        ),
      )
      .toBe(true);
    expect((await wordPictures(page))?.failed).toEqual([]);

    await findAllPairs(page);
    await expect(page.getByText(/^\+\d+ src/)).toHaveCount(0);
    // Nothing reached the API while offline.
    expect(sent).toEqual([]);
  });

  await test.step("back online, the queue sends the lesson, then the game", async () => {
    await context.setOffline(false);
    // The offline page sends the queue on the `online` event.
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(2);
    expect(sent).toEqual(
      QUEUED.map((path) => ({ path, playerId, status: 200 })),
    );
    expect(await placeState(page, "budva")).toBe("completed");
  });

  await test.step("the map shows Budva completed, and Kotor open", async () => {
    await page.goto("/play/coast");
    const places = page.getByRole("group", { name: "Mjesta", exact: true });
    await expect(
      places.getByRole("link", { name: /^Budva, završeno(,|$)/ }),
    ).toBeVisible();
    await expect(
      places.getByRole("link", { name: /^Kotor, otvoreno(,|$)/ }),
    ).toBeVisible();
    // Sent once: the load of the map found the queue empty.
    expect(sent).toHaveLength(2);
  });
});
