import { randomUUID } from "node:crypto";

import { expect, type Locator, type Page, test } from "@playwright/test";

import { passGate } from "./grown-ups";

// The first chapter of Budva, in recording order (as in budva-journey).
const NA_PLAZI_WORDS = [
  "more",
  "plaža",
  "pijesak",
  "sunce",
  "talas",
  "obala",
  "kamen",
  "stijena",
  "peškir",
  "suncobran",
];

const MONTENEGRIN = "sr-Latn-ME";

/** The language an element is in: its own `lang`, or its nearest ancestor's. */
function languageOf(locator: Locator): Promise<string | null> {
  return locator.evaluate(
    (element) => element.closest("[lang]")?.getAttribute("lang") ?? null,
  );
}

/** The interface language switch (#323), named "Jezik" or "Language". */
function languageSwitch(page: Page): Locator {
  return page.getByRole("group", { name: /^(Jezik|Language)$/ });
}

// The English interface (#312, #326): a grown-up picks English before an
// account exists, and every screen of the key journey is in English, while
// the content stays Montenegrin: location names and taught words keep their
// own names, marked lang="sr-Latn-ME"; only region names and chapter titles
// have English names (#324). Switching back in the grown-ups area is kept on
// the account, so it wins over a fresh browser's cookie at sign-in.
//
// This is also the key journeys' smoke run in English: sign-up, setup, the
// map, a place, a chapter and its lesson, the gate and the grown-ups area,
// found by their English names.
test("a grown-up uses Montelingo in English, and the words stay Montenegrin (#326)", async ({
  page,
  browser,
}, testInfo) => {
  // The screens are the same in both orientations, and each run spends one of
  // the sign-ups an IP gets an hour (see the budget in tests/e2e/README.md).
  test.skip(
    testInfo.project.name !== "tablet-portrait",
    "One sign-up: runs in tablet-portrait",
  );
  // Two password hashes and two sign-ins, over a dozen screens and a 1.5 s
  // hold of the gate.
  test.setTimeout(120_000);
  const email = `e2e-english-${randomUUID()}@example.com`;
  const password = `e2e-${randomUUID()}`;

  await test.step("choose English on the welcome page", async () => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", MONTENEGRIN);

    await languageSwitch(page)
      .getByRole("button", { name: "English", exact: true })
      .click();

    // The page re-renders in English, without a navigation.
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Explore Montenegro, word by word",
      }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      languageSwitch(page).getByRole("button", { name: "English" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  await test.step("sign up in English", async () => {
    await page.getByRole("link", { name: "I’m new" }).click();
    await expect(page).toHaveURL("/sign-up");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Create your family account",
      }),
    ).toBeVisible();

    await page.getByLabel("Grown-up’s email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password", { exact: true }).fill(password);
    await page
      .getByRole("checkbox", {
        name: /I am the child’s parent or guardian/,
      })
      .check();
    await page.getByRole("button", { name: "Create account" }).click();

    // Signing up also signs in, and a new account sets up the child first.
    await expect(page).toHaveURL("/play/welcome", { timeout: 15_000 });
  });

  await test.step("set up the child's profile in English", async () => {
    await expect(
      page.getByRole("heading", { level: 1, name: "Who’s exploring?" }),
    ).toBeVisible();
    await page.getByLabel("Child’s name").fill("Mia");
    await page.getByRole("radio", { name: "Owl" }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "How old is Mia?" }),
    ).toBeVisible();
    await page.getByRole("radio", { name: /^5–6/ }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();

    await expect(
      page.getByRole("heading", { name: "Ready to explore!" }),
    ).toBeVisible();
    // The region has its English name; the place keeps its own.
    const firstStop = page.getByText("First stop: Budva, The Coast.");
    await expect(firstStop).toBeVisible();
    expect(await languageOf(firstStop.getByText("Budva"))).toBe(MONTENEGRIN);

    await page.getByRole("button", { name: "Let’s go!" }).click();
    await expect(page).toHaveURL("/play");
  });

  await test.step("the map names The Coast in English", async () => {
    await expect(
      page.getByRole("heading", { level: 1, name: "Map" }),
    ).toBeAttached();
    await expect(
      page.getByRole("navigation", { name: "Main menu" }),
    ).toBeVisible();

    // A region's shape is long and thin, so it is opened with the keyboard
    // (as in budva-journey).
    const coast = page
      .getByRole("group", { name: "Map of Montenegro" })
      .getByRole("link", { name: /^The Coast,/ });
    await coast.focus();
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL("/play/coast");
    const heading = page.getByRole("heading", { level: 1, name: "The Coast" });
    await expect(heading).toBeAttached();
    expect(await languageOf(heading)).toBe("en");
  });

  await test.step("Budva keeps its own name", async () => {
    await page
      .getByRole("group", { name: "Places" })
      .getByRole("link", { name: /^Budva,/ })
      .click();
    const card = page.getByRole("dialog", { name: "Budva" });
    await expect(card).toBeVisible();
    await card.getByRole("link", { name: "Let’s go!" }).click();

    await expect(page).toHaveURL("/play/coast/budva");
    const heading = page.getByRole("heading", { level: 1, name: "Budva" });
    await expect(heading).toBeVisible();
    expect(await languageOf(heading)).toBe(MONTENEGRIN);
  });

  await test.step("the chapter has its English title, and its words are Montenegrin", async () => {
    await page
      .getByRole("list", { name: "Chapters" })
      .getByRole("link", { name: /^At the beach/ })
      .click();

    await expect(page).toHaveURL("/play/coast/budva/budva-beach");
    const heading = page.getByRole("heading", {
      level: 1,
      name: "At the beach",
    });
    await expect(heading).toBeVisible();
    expect(await languageOf(heading)).toBe("en");

    const captions = page
      .getByRole("list", { name: "Words" })
      .locator("figcaption");
    await expect(captions).toHaveText(NA_PLAZI_WORDS);
    for (const caption of await captions.all()) {
      expect(await languageOf(caption)).toBe(MONTENEGRIN);
    }
  });

  await test.step("the lesson's word cards are Montenegrin", async () => {
    await page
      .getByRole("list", { name: "At the beach lesson and games" })
      .getByRole("link", { name: /^Lesson/ })
      .click();
    await expect(page).toHaveURL("/play/coast/budva/budva-beach/lesson");

    // The lesson opens on its first word.
    const word = page.getByText("more", { exact: true }).first();
    await expect(word).toBeVisible();
    expect(await languageOf(word)).toBe(MONTENEGRIN);
  });

  await test.step("the privacy policy opens in English", async () => {
    await page.goto("/privatnost");

    await expect(
      page.getByRole("heading", { level: 1, name: "Privacy policy" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Who is responsible for personal data?",
      }),
    ).toBeVisible();
  });

  await test.step("the grown-ups area is in English", async () => {
    await page.goto("/play/me");
    await page.getByRole("button", { name: "For grown-ups" }).click();
    await passGate(page);

    await expect(page).toHaveURL("/play/me/grown-ups");
    await expect(
      page.getByRole("heading", { level: 1, name: "Grown-ups area" }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Account" })).toContainText(
      email,
    );
  });

  await test.step("switching to Montenegrin there changes the screen at once", async () => {
    await languageSwitch(page)
      .getByRole("button", { name: "Crnogorski", exact: true })
      .click();

    // The same page, past the gate, re-rendered in Montenegrin.
    await expect(
      page.getByRole("heading", { level: 1, name: "Za roditelje" }),
    ).toBeVisible();
    await expect(page).toHaveURL("/play/me/grown-ups");
    await expect(page.locator("html")).toHaveAttribute("lang", MONTENEGRIN);
    await expect(page.getByRole("region", { name: "Nalog" })).toContainText(
      email,
    );
  });

  await test.step("sign out", async () => {
    const dialog = page.getByRole("dialog", {
      name: "Odjaviti se iz Montelinga?",
    });
    await page.getByRole("button", { name: "Odjavi se" }).click();
    await dialog.getByRole("button", { name: "Odjavi se" }).click();
    await expect(page).toHaveURL("/");
  });

  await test.step("the account's Montenegrin wins in a fresh, English browser", async () => {
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
    });
    try {
      const fresh = await context.newPage();
      await fresh.goto("/sign-in");
      await languageSwitch(fresh)
        .getByRole("button", { name: "English", exact: true })
        .click();
      await expect(
        fresh.getByRole("heading", { level: 1, name: "Welcome back" }),
      ).toBeVisible();

      await fresh.getByLabel("Email", { exact: true }).fill(email);
      await fresh.getByLabel("Password", { exact: true }).fill(password);
      await fresh.getByRole("button", { name: "Sign in" }).click();

      // Sign-in replaces the browser's English with the account's choice.
      await expect(fresh).toHaveURL("/play", { timeout: 15_000 });
      await expect(
        fresh.getByRole("navigation", { name: "Glavni meni" }),
      ).toBeVisible();
      await expect(fresh.locator("html")).toHaveAttribute("lang", MONTENEGRIN);

      await fresh.goto("/privatnost");
      await expect(
        fresh.getByRole("heading", {
          level: 1,
          name: "Politika privatnosti",
        }),
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
