import { randomUUID } from "node:crypto";

import { expect, type Locator, type Page, test } from "@playwright/test";

import { setUpProfileAndOpenMap } from "./profile";

// Earl, the guide eagle (#357): he stands beside the next place on the map,
// and flies there from a place the child has just completed (#359–#362). On
// one fresh account, each place is completed through the API, as the screens
// do, and the map opened again. The flight is never timed: the map marks
// Earl's phase (`data-phase`: resting, flying, landed), so the test waits
// for him to land and checks where.

// A chapter is done with its lesson and both games.
const STEPS = ["lesson", "games/memory/result", "games/match/result"];

/** A new account with its child's profile, on the whole map. */
async function newLearner(page: Page) {
  const email = `e2e-earl-${randomUUID()}@example.com`;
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

/**
 * Completes a place through the API: every chapter's lesson and games, the
 * chapters as the API lists them. The API wants the page's own Origin
 * (ADR 0004).
 */
async function completePlace(page: Page, placeId: string) {
  const origin = new URL(page.url()).origin;
  const detail = await page.request.get(`/api/v1/locations/${placeId}`);
  expect(detail.status()).toBe(200);
  const { chapters } = (await detail.json()) as { chapters: { id: string }[] };
  expect(chapters.length).toBeGreaterThan(0);
  for (const { id: chapter } of chapters) {
    for (const step of STEPS) {
      const response = await page.request.post(
        `/api/v1/chapters/${chapter}/${step}`,
        { headers: { Origin: origin } },
      );
      expect(response.status(), `${chapter}/${step}`).toBe(200);
    }
  }
  const progress = await page.request.get("/api/v1/progress");
  const { locations } = (await progress.json()) as {
    locations: { id: string; state: string }[];
  };
  expect(locations.find(({ id }) => id === placeId)?.state).toBe("completed");
}

/**
 * Earl as drawn. The server draws him too, so on a full load the streamed
 * page holds a hidden copy until React reveals it: only the visible one has
 * a phase worth waiting for, and a box.
 */
function earl(page: Page): Locator {
  return page.getByTestId("earl").filter({ visible: true });
}

/** A zoomed region's place, by its name. */
function place(page: Page, name: string): Locator {
  return page
    .getByRole("group", { name: "Mjesta", exact: true })
    .getByRole("link", { name: new RegExp(`^${name},`) });
}

/** Another region's place in a zoomed view: its dot. */
function dot(page: Page, placeId: string): Locator {
  return page.locator(`[data-place="${placeId}"]`);
}

/** How far Earl's centre is from what is drawn for a place, in CSS px. */
async function gapToEarl(page: Page, target: Locator): Promise<number> {
  const [bird, box] = await Promise.all([
    earl(page).boundingBox(),
    target.boundingBox(),
  ]);
  if (bird === null || box === null) {
    throw new Error("Earl or the place is not on the page");
  }
  const x = bird.x + bird.width / 2;
  const y = bird.y + bird.height / 2;
  const dx = Math.max(box.x - x, 0, x - (box.x + box.width));
  const dy = Math.max(box.y - y, 0, y - (box.y + box.height));
  return Math.hypot(dx, dy);
}

/** Earl stands beside this place: nearer it than the other, and close. */
async function expectEarlBeside(page: Page, at: Locator, notAt: Locator) {
  const bird = await earl(page).boundingBox();
  const gap = await gapToEarl(page, at);
  expect(gap).toBeLessThan(bird?.height ?? 0);
  expect(gap).toBeLessThan(await gapToEarl(page, notAt));
}

test("Earl stands at the next place, flies there from a completed one, and never takes a tap (#363)", async ({
  page,
}) => {
  await newLearner(page);

  await test.step("on a first visit he stands at Budva, with no flight", async () => {
    await page.goto("/play/coast");
    await expect(earl(page)).toHaveAttribute("data-phase", "resting");
    await expectEarlBeside(page, place(page, "Budva"), place(page, "Kotor"));
  });

  await test.step("with Budva completed, he flies to Kotor and lands there", async () => {
    await completePlace(page, "budva");
    await page.goto("/play/coast");
    await expect(earl(page)).toHaveAttribute("data-phase", "landed");
    await expectEarlBeside(page, place(page, "Kotor"), place(page, "Budva"));
  });

  await test.step("with reduced motion, he is at Ulcinj at once, with no flight", async () => {
    await completePlace(page, "kotor");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/play/coast");
    // Resting, not landed: he never took off.
    await expect(earl(page)).toHaveAttribute("data-phase", "resting");
    await expectEarlBeside(page, place(page, "Ulcinj"), place(page, "Kotor"));
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  await test.step("he never takes a tap: a tap where he is goes to the map, and Herceg Novi opens", async () => {
    await completePlace(page, "ulcinj");
    await page.goto("/play/coast");
    // Checked once he has landed, not mid-flight: the flight lasts only a
    // second or so, and what lets taps through is the same in every phase.
    await expect(earl(page)).toHaveAttribute("data-phase", "landed");
    await expect(earl(page)).toHaveCSS("pointer-events", "none");
    const bird = await earl(page).boundingBox();
    if (bird === null) {
      throw new Error("Earl is not on the page");
    }
    const tapsEarl = await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest('[data-testid="earl"]') !=
        null,
      { x: bird.x + bird.width / 2, y: bird.y + bird.height / 2 },
    );
    expect(tapsEarl).toBe(false);
    await place(page, "Herceg Novi").click();
    await expect(page).toHaveURL(/[?&]place=herceg-novi(&|$)/);
  });

  await test.step("with the coast done, he flies to Podgorica's dot, and waits at Podgorica in its region", async () => {
    for (const placeId of ["herceg-novi", "tivat", "bar"]) {
      await completePlace(page, placeId);
    }
    await page.goto("/play/coast");
    await expect(earl(page)).toHaveAttribute("data-phase", "landed");
    await expectEarlBeside(page, dot(page, "podgorica"), place(page, "Bar"));

    await page.goto("/play/central");
    await expect(earl(page)).toHaveAttribute("data-phase", "resting");
    await expectEarlBeside(
      page,
      place(page, "Podgorica"),
      place(page, "Cetinje"),
    );
  });
});
