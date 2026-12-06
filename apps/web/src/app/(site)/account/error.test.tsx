import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import AccountError from "./error";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function renderError() {
  const reset = vi.fn();
  const view = render(
    <AccountError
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

describe("AccountError", () => {
  it("explains the failure without the server's message", () => {
    renderError();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Nalog se nije učitao.",
    );
    expect(screen.queryByText(/secret server detail/)).not.toBeInTheDocument();
  });

  it("refetches the page and resets the boundary on retry", async () => {
    const user = userEvent.setup();
    const { reset } = renderError();

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovo" }));

    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderError();

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("AccountError, in English (ADR 0011)", () => {
  it("explains the failure in English", () => {
    render(<AccountError error={new Error("x")} reset={vi.fn()} />, {
      locale: "en",
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn’t load your account.",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});
