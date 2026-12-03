import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import {
  bravoNext,
  BravoScreen,
  type BravoScreenProps,
  ROAD_OPEN,
  starsText,
  wordsLearnedText,
} from "./BravoScreen";
import { SETTLE_DELAY_MS } from "@/lib/use-settled";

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
    expect(heading().closest("[lang]")).toHaveAttribute("lang", "sr-Latn-ME");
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
      bravoNext({ roadOpenHref: "/play", isReplay: false, next: MATCH }),
    ).toEqual({ label: "Otvorio se put!", href: "/play" });
  });

  it("keeps the game's own step forward on a replay", () => {
    expect(
      bravoNext({ roadOpenHref: "/play", isReplay: true, next: MATCH }),
    ).toEqual(MATCH);
  });

  it("keeps the game's own step forward, or none, when the place is not finished", () => {
    expect(
      bravoNext({ roadOpenHref: undefined, isReplay: false, next: MATCH }),
    ).toEqual(MATCH);
    expect(
      bravoNext({ roadOpenHref: undefined, isReplay: false }),
    ).toBeUndefined();
  });
});

describe("Bravo! copy", () => {
  it("counts the words in Montenegrin's forms", () => {
    expect(wordsLearnedText(1)).toBe("Sad znaš još 1 novu riječ.");
    expect(wordsLearnedText(3)).toBe("Sad znaš još 3 nove riječi.");
    expect(wordsLearnedText(6)).toBe("Sad znaš još 6 novih riječi.");
  });

  it("counts the stars in Montenegrin's forms", () => {
    expect(starsText(1)).toBe("+1 zvjezdica");
    expect(starsText(3)).toBe("+3 zvjezdice");
    expect(starsText(5)).toBe("+5 zvjezdica");
  });
});
