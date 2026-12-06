import {
  CheckCircleIcon,
  LockClosedIcon,
  PlayIcon,
  StarIcon,
} from "@heroicons/react/24/solid";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import {
  type ChapterState,
  type GameState,
  joinChapterStates,
} from "../model/progress";
import {
  makeChapterState,
  NO_COUNTS,
  seedLocationDetail,
} from "../test-fixtures";
import { GamesArea } from "./GamesArea";

// Podgorica: four chapters, the first "Kod kuće" (podgorica-home).
const podgorica = seedLocationDetail("podgorica");
const HOME = "podgorica-home";

// The area for one of Podgorica's chapters, with the states progress sent.
function renderArea(
  states: readonly ChapterState[],
  chapterId = HOME,
  locale: "me" | "en" = "en",
) {
  const chapter = joinChapterStates(podgorica.chapters, {
    status: "ready",
    progress: {
      regions: [],
      locations: [],
      chapters: states,
      counts: NO_COUNTS,
    },
  }).find(({ id }) => id === chapterId);
  if (chapter === undefined) {
    throw new Error(`No chapter ${chapterId}`);
  }
  // These tests read the English copy; one below checks the Montenegrin.
  return render(<GamesArea location={podgorica} chapter={chapter} />, {
    locale,
  });
}

// "Kod kuće" with both games in `state`, and the lesson as the server would
// send it: done once the games have opened.
function renderHomeWithGames(state: GameState) {
  return renderArea([
    makeChapterState(HOME, {
      lesson: state === "locked" ? "todo" : "done",
      memory: state,
      match: state,
    }),
  ]);
}

// The cards of the chapter titled `title`: its lesson, then its games.
function cardsOf(title: string) {
  return within(
    screen.getByRole("list", { name: `${title} lesson and games` }),
  ).getAllByRole("listitem");
}

// The card's text is "<title>, <state>".
function titleOf(item: HTMLElement): string {
  return item.textContent?.split(",")[0] ?? "";
}

// The item's link, or `null` when its card is plain text.
function linkOf(item: HTMLElement): HTMLElement | null {
  return within(item).queryByRole("link");
}

function card(chapterTitle: string, cardTitle: string): HTMLElement {
  const found = cardsOf(chapterTitle).find(
    (item) => titleOf(item) === cardTitle,
  );
  if (found === undefined) {
    throw new Error(`No ${cardTitle} card in ${chapterTitle}`);
  }
  return found;
}

// Whether the card draws `Icon`, by the icon's path.
function hasIcon(item: HTMLElement, Icon: typeof StarIcon): boolean {
  const expected = /\sd="([^"]+)"/.exec(renderToStaticMarkup(<Icon />))?.[1];
  return Array.from(item.querySelectorAll("svg path")).some(
    (path) => path.getAttribute("d") === expected,
  );
}

describe("GamesArea", () => {
  it("gives the chapter, and only it, a Lesson card then a card per game", () => {
    renderArea(podgorica.chapters.map(({ id }) => makeChapterState(id)));

    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(cardsOf("Kod kuće").map(titleOf)).toEqual([
      "Lesson",
      "Memory",
      "Match",
    ]);
  });

  it("is a region named Games, in the page's English", () => {
    renderArea([makeChapterState(HOME)]);

    const games = screen.getByRole("region", { name: "Games" });
    expect(games.closest("[lang]")).toBeNull();
    expect(games.querySelector("[lang]")).toBeNull();
  });

  describe("a game's card follows the server's state", () => {
    it("locked: the lock icon and 'first watch the lesson'", () => {
      renderHomeWithGames("locked");

      const item = card("Kod kuće", "Memory");
      expect(item).toHaveTextContent("Memory, First watch the lesson");
      expect(hasIcon(item, LockClosedIcon)).toBe(true);
    });

    it("available: ready to play, with no lock", () => {
      renderHomeWithGames("available");

      const item = card("Kod kuće", "Memory");
      expect(item).toHaveTextContent("Memory, Ready to play");
      expect(hasIcon(item, PlayIcon)).toBe(true);
    });

    it("completed: a star", () => {
      renderHomeWithGames("completed");

      const item = card("Kod kuće", "Memory");
      expect(item).toHaveTextContent("Memory, Completed");
      expect(hasIcon(item, StarIcon)).toBe(true);
    });

    it("draws each game in its own state, never derived from the lesson", () => {
      // A combination the server would not send today: the area still draws
      // exactly what it was given, rather than deciding a lock itself.
      renderArea([
        makeChapterState(HOME, { lesson: "todo", memory: "completed" }),
      ]);

      expect(hasIcon(card("Kod kuće", "Memory"), StarIcon)).toBe(true);
    });

    it.each<[GameState, string]>([
      ["locked", "First watch the lesson"],
      ["available", "Ready to play"],
      ["completed", "Completed"],
    ])("draws Match in its own state too (%s)", (state, label) => {
      renderHomeWithGames(state);

      expect(card("Kod kuće", "Match")).toHaveTextContent(`Match, ${label}`);
    });

    it("lists the games in the server's order", () => {
      renderArea([
        {
          id: HOME,
          lesson: "done",
          games: [
            { id: "match", state: "available" },
            { id: "memory", state: "completed" },
          ],
        },
      ]);

      expect(cardsOf("Kod kuće").map(titleOf)).toEqual([
        "Lesson",
        "Match",
        "Memory",
      ]);
    });
  });

  describe("the Lesson card", () => {
    it("has no done mark before the lesson is seen", () => {
      renderHomeWithGames("locked");

      const lesson = card("Kod kuće", "Lesson");
      expect(lesson).toHaveTextContent("Lesson, Start here");
      expect(hasIcon(lesson, CheckCircleIcon)).toBe(false);
    });

    it("has a done mark once the lesson is seen", () => {
      renderHomeWithGames("available");

      const lesson = card("Kod kuće", "Lesson");
      expect(lesson).toHaveTextContent("Lesson, Done");
      expect(hasIcon(lesson, CheckCircleIcon)).toBe(true);
    });
  });

  it("still opens the lesson of a chapter progress has no state for, and says its games did not load, with nothing that looks locked or open", () => {
    // Only "Kod kuće" has a state.
    renderArea([makeChapterState(HOME)], "podgorica-vegetables");

    const items = cardsOf("Povrće i ručak");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Lesson, Watch");
    expect(linkOf(items[0] as HTMLElement)).toHaveAttribute(
      "href",
      "/play/central/podgorica/podgorica-vegetables/lesson",
    );
    expect(screen.getByText("Its games did not load.")).toBeInTheDocument();
  });

  describe("links", () => {
    it("links the lesson, whatever its state, and no locked game", () => {
      renderHomeWithGames("locked");

      expect(linkOf(card("Kod kuće", "Lesson"))).toHaveAttribute(
        "href",
        "/play/central/podgorica/podgorica-home/lesson",
      );
      // Name computations differ on the space around the comma.
      expect(linkOf(card("Kod kuće", "Lesson"))).toHaveAccessibleName(
        /^Lesson\s*,\s*Start here\s*,\s*Next$/,
      );
      expect(linkOf(card("Kod kuće", "Memory"))).toBeNull();
      expect(linkOf(card("Kod kuće", "Match"))).toBeNull();
    });

    it.each<GameState>(["available", "completed"])(
      "links a game the server has opened (%s) to its screen",
      (state) => {
        renderHomeWithGames(state);

        expect(linkOf(card("Kod kuće", "Memory"))).toHaveAttribute(
          "href",
          "/play/central/podgorica/podgorica-home/memory",
        );
        expect(linkOf(card("Kod kuće", "Match"))).toHaveAttribute(
          "href",
          "/play/central/podgorica/podgorica-home/match",
        );
        expect(linkOf(card("Kod kuće", "Lesson"))).toHaveAttribute(
          "href",
          "/play/central/podgorica/podgorica-home/lesson",
        );
      },
    );
  });

  it.each<GameState>(["available", "completed"])(
    "has links only, nothing else to press, and no accessibility violations, when the games are %s",
    async (state) => {
      const { container } = renderHomeWithGames(state);

      const games = screen.getByRole("region", { name: "Games" });
      expect(within(games).queryByRole("button")).not.toBeInTheDocument();
      expect(games.querySelector("[tabindex]")).toBeNull();
      expect(await axe(container)).toHaveNoViolations();
    },
  );

  it("has no accessibility violations when the games are locked", async () => {
    const { container } = renderHomeWithGames("locked");

    expect(await axe(container)).toHaveNoViolations();
  });

  describe("the next step (#344)", () => {
    // The chapter's cards that carry the "Next" mark, by title.
    function nextCards(): string[] {
      return cardsOf("Kod kuće")
        .filter((item) => within(item).queryByText("Next") !== null)
        .map(titleOf);
    }

    function haloOf(title: string): Element | null {
      return card("Kod kuće", title).querySelector('[data-testid="next-halo"]');
    }

    it("is the lesson while it is not done", () => {
      renderHomeWithGames("locked");

      expect(nextCards()).toEqual(["Lesson"]);
      expect(haloOf("Lesson")).toHaveClass("motion-safe:animate-pulse");
      expect(haloOf("Memory")).toBeNull();
    });

    it("is the first open game the child has not completed", () => {
      renderArea([
        makeChapterState(HOME, {
          lesson: "done",
          memory: "completed",
          match: "available",
        }),
      ]);

      expect(nextCards()).toEqual(["Match"]);
      expect(linkOf(card("Kod kuće", "Match"))).toHaveAccessibleName(
        /^Match\s*,\s*Ready to play\s*,\s*Next$/,
      );
    });

    it("is nothing once every game is completed", () => {
      renderHomeWithGames("completed");

      expect(nextCards()).toEqual([]);
    });

    it("is nothing when the chapter's games did not load", () => {
      renderArea([makeChapterState(HOME)], "podgorica-vegetables");

      expect(
        within(
          screen.getByRole("list", { name: "Povrće i ručak lesson and games" }),
        ).queryByText("Next"),
      ).toBeNull();
    });
  });

  describe("a tap on a locked game (#343)", () => {
    function lockedGame(title: string): HTMLElement {
      return within(card("Kod kuće", title)).getByRole("button");
    }

    function lessonNudge(): HTMLElement | null {
      return card("Kod kuće", "Lesson").querySelector("[data-nudge]");
    }

    it("is a pressable card that never navigates, and nothing moves before a tap", () => {
      renderHomeWithGames("locked");

      for (const game of ["Memory", "Match"]) {
        expect(lockedGame(game)).toHaveAttribute("aria-disabled", "true");
        expect(lockedGame(game)).toHaveAccessibleName(
          new RegExp(`^${game}\\s*,\\s*First watch the lesson$`),
        );
        expect(lockedGame(game)).not.toHaveClass("motion-safe:animate-wiggle");
      }
      expect(lessonNudge()).toBeNull();
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });

    it("wiggles the card, nudges the lesson, and says why the game is shut", async () => {
      const user = userEvent.setup();
      renderHomeWithGames("locked");

      await user.click(lockedGame("Memory"));

      expect(lockedGame("Memory")).toHaveClass(
        "motion-safe:animate-wiggle",
        "motion-reduce:animate-locked-flash",
      );
      expect(lockedGame("Match")).not.toHaveClass("motion-safe:animate-wiggle");
      expect(lessonNudge()).toHaveClass(
        "motion-safe:animate-nudge",
        "motion-reduce:animate-locked-flash",
      );
      expect(screen.getByRole("status")).toHaveTextContent(
        "First watch the lesson",
      );
      expect(window.location.pathname).toBe("/");
    });

    it("says it anew at every tap, from the keyboard too", async () => {
      const user = userEvent.setup();
      renderHomeWithGames("locked");

      await user.click(lockedGame("Memory"));
      const first = screen.getByRole("status").firstElementChild;
      lockedGame("Match").focus();
      await user.keyboard("{Enter}");

      const second = screen.getByRole("status").firstElementChild;
      expect(second).toHaveTextContent("First watch the lesson");
      expect(second).not.toBe(first);
      expect(lockedGame("Match")).toHaveClass("motion-safe:animate-wiggle");
    });
  });
});

describe("GamesArea, in Montenegrin", () => {
  it("names its cards and their states in Montenegrin", () => {
    renderArea([makeChapterState(HOME)], HOME, "me");

    expect(screen.getByRole("heading", { name: "Igre" })).toBeInTheDocument();
    const cards = screen.getByRole("list", {
      name: "Kod kuće: lekcija i igre",
    });
    expect(
      within(cards)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringMatching(/Lekcija.*Počni ovdje/),
      expect.stringMatching(/Memorija.*Prvo pogledaj lekciju/),
      expect.stringMatching(/Spoji riječi.*Prvo pogledaj lekciju/),
    ]);
    expect(screen.getByText("Sljedeće")).toBeInTheDocument();
  });
});
