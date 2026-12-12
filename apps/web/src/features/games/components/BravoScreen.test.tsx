import { act, fireEvent, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { bravoNext, BravoScreen, type BravoScreenProps } from "./BravoScreen";
import { MESSAGES } from "@/i18n/messages";
import { renderWithIntl as render } from "@/i18n/testing";
import { type Locale, languageTag } from "@/lib/locale";
import { SETTLE_DELAY_MS } from "@/lib/use-settled";

const ROAD_OPEN = "Otvorio se put!";

const PLACE_HREF = "/play/coast/budva";

function renderBravo(props: Partial<BravoScreenProps> = {}) {
  return render(
    <BravoScreen
      message="Sad znaš još 6 novih riječi."
      placeHref={PLACE_HREF}
      backLabel="Nazad na mjesto"
      learnerName={undefined}
      reward={null}
      onPlayAgain={() => {}}
      {...props}
    />,
  );
}

function heading() {
  return screen.getByRole("heading", { level: 2 });
}

// The screen's links and buttons, in order.
function buttons(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>("a[href], button"));
}

function playAgain() {
  return screen.getByRole("button", { name: "Igraj ponovo" });
}

describe("BravoScreen", () => {
  it("praises, with the focus on the heading, and shows the message", () => {
    renderBravo();

    expect(heading()).toHaveTextContent("Bravo!");
    expect(heading()).toHaveFocus();
    expect(screen.getByText("Sad znaš još 6 novih riječi.")).toBeVisible();
    // In the interface language: it inherits <html lang> (ADR 0011).
    expect(heading().closest("[lang]")).toBeNull();
  });

  it("praises the learner by name", () => {
    renderBravo({ learnerName: "Mia" });

    expect(heading()).toHaveTextContent("Bravo, Mia!");
  });

  it("leads back to the place", () => {
    renderBravo();

    expect(
      screen.getByRole("link", { name: "Nazad na mjesto" }),
    ).toHaveAttribute("href", PLACE_HREF);
  });

  it("gives the way back the yellow button, then Igraj ponovo, without a next step", () => {
    renderBravo();

    const actions = buttons();
    expect(actions.map((action) => action.textContent)).toEqual([
      "Nazad na mjesto",
      "Igraj ponovo",
    ]);
    expect(actions[0]).toHaveClass("bg-kid-yellow");
    expect(actions[1]).toHaveClass("bg-white");
  });

  it("gives a next step the yellow button, then again, then the way back in white (#342)", () => {
    renderBravo({
      next: { label: "Igraj!", href: "/play/coast/budva/beach/memory" },
      againLabel: "Pogledaj ponovo",
    });

    const actions = buttons();
    expect(actions.map((action) => action.textContent)).toEqual([
      "Igraj!",
      "Pogledaj ponovo",
      "Nazad na mjesto",
    ]);
    expect(actions[0]).toHaveAttribute(
      "href",
      "/play/coast/budva/beach/memory",
    );
    expect(actions[0]).toHaveClass("bg-kid-yellow");
    expect(actions[1]).toHaveClass("bg-white");
    expect(actions[2]).toHaveAttribute("href", PLACE_HREF);
    expect(actions[2]).toHaveClass("bg-white");
  });

  it("shows the place's sticker only when given one", () => {
    const { rerender } = renderBravo({
      reward: { placeId: "kotor", name: "Kotorske zidine", stars: 3 },
    });
    expect(screen.getByText("Nova naljepnica")).toBeVisible();
    expect(screen.getByText("Kotorske zidine")).toBeVisible();
    expect(screen.getByText("+3 zvjezdice")).toBeVisible();

    rerender(
      <BravoScreen
        message="Svi parovi su pronađeni!"
        placeHref={PLACE_HREF}
        backLabel="Nazad na mjesto"
        learnerName={undefined}
        reward={null}
        onPlayAgain={() => {}}
      />,
    );
    expect(screen.queryByText("Nova naljepnica")).not.toBeInTheDocument();
  });

  it("shows the placeholder art as the sticker of a place the map has not drawn", () => {
    const { container } = renderBravo({
      reward: { placeId: "nowhere", name: "Nigdje", stars: 3 },
    });
    expect(screen.getByText("Nova naljepnica")).toBeVisible();
    // PlaceholderArt's background, in one of the art-1 … art-8 palettes.
    expect(container.querySelector('rect[class*="fill-art-"]')).not.toBeNull();
  });

  describe("with a fake clock", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("ignores the buttons for a moment, so a tap meant for the game presses neither", () => {
      const onPlayAgain = vi.fn();
      renderBravo({ onPlayAgain });

      fireEvent.click(playAgain());
      expect(onPlayAgain).not.toHaveBeenCalled();
      const early = fireEvent.click(
        screen.getByRole("link", { name: "Nazad na mjesto" }),
      );
      expect(early).toBe(false);

      act(() => {
        vi.advanceTimersByTime(SETTLE_DELAY_MS);
      });
      fireEvent.click(playAgain());
      expect(onPlayAgain).toHaveBeenCalledTimes(1);
    });
  });

  it("has no axe violations with a sticker", async () => {
    const { container } = renderBravo({
      learnerName: "Mia",
      reward: { placeId: "kotor", name: "Kotorske zidine", stars: 3 },
    });

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations leading on to the map (#371)", async () => {
    const { container } = renderBravo({
      learnerName: "Mia",
      next: { label: ROAD_OPEN, href: "/play" },
    });

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("bravoNext", () => {
  const MATCH = { label: "Spoji riječi", href: "/play/coast/budva/x/match" };

  it("leads to the map with Otvorio se put! when the game finished its place", () => {
    expect(
      bravoNext({
        roadOpenHref: "/play",
        roadOpenLabel: ROAD_OPEN,
        isReplay: false,
        next: MATCH,
      }),
    ).toEqual({ label: "Otvorio se put!", href: "/play" });
  });

  it("keeps the game's own step forward on a replay", () => {
    expect(
      bravoNext({
        roadOpenHref: "/play",
        roadOpenLabel: ROAD_OPEN,
        isReplay: true,
        next: MATCH,
      }),
    ).toEqual(MATCH);
  });

  it("keeps the game's own step forward, or none, when the place is not finished", () => {
    expect(
      bravoNext({
        roadOpenHref: undefined,
        roadOpenLabel: ROAD_OPEN,
        isReplay: false,
        next: MATCH,
      }),
    ).toEqual(MATCH);
    expect(
      bravoNext({
        roadOpenHref: undefined,
        roadOpenLabel: ROAD_OPEN,
        isReplay: false,
      }),
    ).toBeUndefined();
  });
});

// The games' catalog plurals (ICU), as the Bravo! screen says them.
function gamesT(locale: Locale) {
  return createTranslator({
    locale: languageTag(locale),
    messages: MESSAGES[locale],
    namespace: "games",
  });
}

describe("Bravo! copy", () => {
  it("counts the words in Montenegrin's forms", () => {
    const t = gamesT("me");
    expect(t("wordsLearned", { count: 1 })).toBe("Sad znaš još 1 novu riječ.");
    expect(t("wordsLearned", { count: 3 })).toBe("Sad znaš još 3 nove riječi.");
    expect(t("wordsLearned", { count: 6 })).toBe(
      "Sad znaš još 6 novih riječi.",
    );
    expect(t("wordsLearned", { count: 21 })).toBe(
      "Sad znaš još 21 novu riječ.",
    );
  });

  it("counts the stars in Montenegrin's forms", () => {
    const t = gamesT("me");
    expect(t("stars", { count: 1 })).toBe("+1 zvjezdica");
    expect(t("stars", { count: 3 })).toBe("+3 zvjezdice");
    expect(t("stars", { count: 5 })).toBe("+5 zvjezdica");
  });

  it("says them in English, as in Figma", () => {
    const t = gamesT("en");
    expect(t("wordsLearned", { count: 4 })).toBe("You learned 4 new words.");
    expect(t("stars", { count: 3 })).toBe("+3 stars");
  });
});

describe("BravoScreen, in English (ADR 0011)", () => {
  it("praises the child and names its buttons in English", () => {
    render(
      <BravoScreen
        message="You learned 4 new words."
        placeHref={PLACE_HREF}
        learnerName="Mia"
        reward={null}
        onPlayAgain={() => {}}
      />,
      { locale: "en" },
    );

    expect(
      screen.getByRole("heading", { name: "Great job, Mia!" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to the place" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Play again" }),
    ).toBeInTheDocument();
  });
});
