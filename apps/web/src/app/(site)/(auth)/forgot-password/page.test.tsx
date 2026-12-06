import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl as render } from "@/i18n/testing";

import ForgotPasswordPage, { generateMetadata } from "./page";

// next-intl/server runs only in a React Server render.
vi.mock("next-intl/server", async () =>
  (await import("@/i18n/testing")).nextIntlServerMock(),
);

const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/features/auth/server", () => ({ getCurrentUser }));

describe("ForgotPasswordPage", () => {
  it("is titled", async () => {
    const metadata = await generateMetadata();
    expect(metadata.title).toBe("Zaboravljena lozinka?");
  });

  it("shows the form without checking the session", () => {
    render(<ForgotPasswordPage />);

    expect(
      screen.getByRole("form", { name: "Zaboravljena lozinka?" }),
    ).toBeInTheDocument();
    expect(getCurrentUser).not.toHaveBeenCalled();
  });
});
