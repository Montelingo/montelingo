import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import { BackControl } from "./BackControl";

const { usePathname } = vi.hoisted(() => ({
  usePathname: vi.fn<() => string>(),
}));
vi.mock("next/navigation", () => ({ usePathname }));

function renderBack(pathname: string) {
  usePathname.mockReturnValue(pathname);
  return render(<BackControl homeHref="/play" exitHref="/" />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("BackControl", () => {
  it.each([
    ["/play", "/"],
    ["/play/kotor", "/play"],
    ["/play/kotor/old-town", "/play/kotor"],
  ])("on %j, goes back to %j", (pathname, expected) => {
    renderBack(pathname);

    expect(screen.getByRole("link", { name: "Nazad" })).toHaveAttribute(
      "href",
      expected,
    );
  });

  it("skips a depth that has no screen", () => {
    usePathname.mockReturnValue("/play/coast/budva/budva-beach/lesson");
    render(
      <BackControl homeHref="/play" exitHref="/" screenlessDepths={[3]} />,
    );

    expect(screen.getByRole("link", { name: "Nazad" })).toHaveAttribute(
      "href",
      "/play/coast/budva",
    );
  });

  it("is reached from the keyboard", async () => {
    const user = userEvent.setup();
    renderBack("/play/kotor");

    await user.tab();

    expect(screen.getByRole("link", { name: "Nazad" })).toHaveFocus();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderBack("/play/kotor");

    expect(await axe(container)).toHaveNoViolations();
  });
});
