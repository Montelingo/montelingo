import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import LearnerError from "./error";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function renderError() {
  const reset = vi.fn();
  const view = render(
    <LearnerError
      error={Object.assign(new Error("secret server detail"), {
        digest: "123",
      })}
      reset={reset}
    />,
  );
  return { ...view, reset };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("LearnerError", () => {
  it("explains calmly that the problem is on our side", () => {
    renderError();

    const alert = screen.getByRole("alert");
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Stranica se nije otvorila.",
      }),
    ).toBeInTheDocument();
    expect(alert).toHaveTextContent(
      "Nešto nije u redu kod nas. Pokušajmo ponovo.",
    );
    // Nothing that suggests the learner or their device is to blame.
    expect(alert).not.toHaveTextContent(/internet|vez/i);
    expect(screen.queryByText(/secret server detail/)).not.toBeInTheDocument();
  });

  it("refetches the page and resets the boundary on retry", async () => {
    const user = userEvent.setup();
    const { reset } = renderError();

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovo" }));

    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("retries from the keyboard", async () => {
    const user = userEvent.setup();
    const { reset } = renderError();

    await user.tab();
    await user.keyboard("{Enter}");

    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderError();

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("LearnerError, in English (ADR 0011)", () => {
  it("explains calmly, in English, that the problem is on our side", () => {
    render(<LearnerError error={new Error("x")} reset={vi.fn()} />, {
      locale: "en",
    });

    const alert = screen.getByRole("alert");
    expect(
      screen.getByRole("heading", { level: 1, name: "This page didn’t open." }),
    ).toBeInTheDocument();
    expect(alert).toHaveTextContent(
      "Something went wrong on our side. Let’s try again.",
    );
    expect(alert).not.toHaveTextContent(/your connection/i);
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});
