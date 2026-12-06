import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import {
  GameUnavailable,
  type GameUnavailableProps,
  gameUnavailableReason,
} from "./GameUnavailable";

const LESSON = "/play/coast/budva/budva-beach/lesson";
const PLACE = "/play/coast/budva";

function renderNotice(reason: GameUnavailableProps["reason"]) {
  return render(
    <GameUnavailable
      heading="Memory: Na plaži"
      reason={reason}
      lessonHref={LESSON}
      placeHref={PLACE}
    />,
  );
}

describe("GameUnavailable", () => {
  it.each<[GameUnavailableProps["reason"], string, string, string]>([
    [
      "locked",
      "Prvo pogledaj lekciju. Onda možeš igrati.",
      "Pogledaj lekciju",
      LESSON,
    ],
    [
      "not-loaded",
      "Ova igra se nije učitala. Nešto nije u redu kod nas.",
      "Nazad na mjesto",
      PLACE,
    ],
    [
      "no-pictures",
      "Slike za ovu igru stižu uskoro.",
      "Nazad na mjesto",
      PLACE,
    ],
    [
      "too-few-words",
      "Nauči još riječi pa se vrati!",
      "Nazad na riječi",
      PLACE,
    ],
  ])(
    "%s: says why, with one way on and nothing else to press",
    async (reason, message, action, href) => {
      const { container } = renderNotice(reason);

      expect(
        screen.getByRole("heading", { level: 1, name: "Memory: Na plaži" }),
      ).toBeInTheDocument();
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(screen.getByRole("link")).toHaveAccessibleName(action);
      expect(screen.getByRole("link")).toHaveAttribute("href", href);
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    },
  );
});

describe("gameUnavailableReason", () => {
  it("shows an open game the chapter's words deal", () => {
    expect(gameUnavailableReason("available", true)).toBeNull();
    expect(gameUnavailableReason("completed", true)).toBeNull();
  });

  it("says the game did not load when the server sent no state, whatever the words", () => {
    expect(gameUnavailableReason(null, true)).toBe("not-loaded");
    expect(gameUnavailableReason(null, false)).toBe("not-loaded");
  });

  it("keeps a locked game locked, even when its words would deal it", () => {
    expect(gameUnavailableReason("locked", true)).toBe("locked");
  });

  it("says the pictures are coming for an open game the words cannot deal", () => {
    expect(gameUnavailableReason("available", false)).toBe("no-pictures");
    expect(gameUnavailableReason("completed", false)).toBe("no-pictures");
  });
});

describe("GameUnavailable with its own way back", () => {
  it("names the way back as it is told", () => {
    render(
      <GameUnavailable
        heading="Vježbaj: Memorija"
        reason="not-loaded"
        lessonHref="/play/words"
        placeHref="/play/words"
        backLabel="Nazad na riječi"
      />,
    );

    expect(screen.getByRole("link")).toHaveAccessibleName("Nazad na riječi");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/play/words");
  });
});

describe("GameUnavailable, in English (ADR 0011)", () => {
  it("says why a locked game cannot open, in English", () => {
    render(
      <GameUnavailable
        heading="Memory: Na plaži"
        reason="locked"
        lessonHref={LESSON}
        placeHref={PLACE}
      />,
      { locale: "en" },
    );

    expect(
      screen.getByText("First watch the lesson. Then you can play."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Watch the lesson" }),
    ).toHaveAttribute("href", LESSON);
  });
});
