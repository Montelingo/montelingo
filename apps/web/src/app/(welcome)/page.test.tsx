import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthState } from "@/features/auth";
import type { ProfileResult } from "@/features/profile/server";

import { renderWithIntl as render } from "@/i18n/testing";

import HomePage, { metadata } from "./page";

// next-intl/server runs only in a React Server render.
vi.mock("next-intl/server", async () =>
  (await import("@/i18n/testing")).nextIntlServerMock(),
);

const { getAuthState } = vi.hoisted(() => ({
  getAuthState: vi.fn<() => Promise<AuthState>>(),
}));
vi.mock("@/features/auth/server", () => ({ getAuthState }));

const { getProfileResult } = vi.hoisted(() => ({
  getProfileResult: vi.fn<() => Promise<ProfileResult>>(),
}));
vi.mock("@/features/profile/server", () => ({ getProfileResult }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const SIGNED_IN: AuthState = {
  status: "signed-in",
  user: {
    id: "8f14e45f-ceea-4e7a-9b1c-3c5d2a6f0b11",
    email: "ana@example.com",
    createdAt: "2026-09-01T10:00:00Z",
    locale: "me",
  },
};

function props(notice?: string) {
  return {
    searchParams: Promise.resolve(notice === undefined ? {} : { notice }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("HomePage", () => {
  it("is titled", () => {
    expect(metadata.title).toBe("Montelingo");
  });

  it("welcomes a visitor who is signed out", async () => {
    getAuthState.mockResolvedValue({ status: "signed-out" });

    render(await HomePage(props()));

    expect(screen.getByRole("link", { name: "Nov sam" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Odjavi se" })).toBeNull();
    expect(getProfileResult).not.toHaveBeenCalled();
  });

  it("welcomes, with signing out, when the account cannot be looked up", async () => {
    getAuthState.mockResolvedValue({ status: "unavailable" });

    render(await HomePage(props()));

    expect(screen.getByRole("link", { name: "Nov sam" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Odjavi se" }),
    ).toBeInTheDocument();
    expect(getProfileResult).not.toHaveBeenCalled();
  });

  it("shows a signed-in family their child and the way back to the map", async () => {
    getAuthState.mockResolvedValue(SIGNED_IN);
    getProfileResult.mockResolvedValue({
      status: "ready",
      profile: { name: "Mia", ageBand: "7", avatar: "owl", isComplete: true },
    });

    render(await HomePage(props()));

    expect(screen.getByText("Mia")).toBeInTheDocument();
    expect(
      screen.getByText("Veliki istraživač · 7 godina"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Nastavi istraživanje" }),
    ).toHaveAttribute("href", "/play");
    expect(
      screen.getByRole("button", { name: "Odjavi se" }),
    ).toBeInTheDocument();
  });

  it("shows the placeholder explorer when the profile cannot be read", async () => {
    getAuthState.mockResolvedValue(SIGNED_IN);
    getProfileResult.mockResolvedValue({ status: "unavailable" });

    render(await HomePage(props()));

    expect(screen.getByText("Istraživač")).toBeInTheDocument();
  });

  it("welcomes a visitor whose session ended between the two calls", async () => {
    getAuthState.mockResolvedValue(SIGNED_IN);
    getProfileResult.mockResolvedValue({ status: "signed-out" });

    render(await HomePage(props()));

    expect(screen.getByRole("link", { name: "Nov sam" })).toBeInTheDocument();
  });

  it("tells a visitor their account was deleted", async () => {
    getAuthState.mockResolvedValue({ status: "signed-out" });

    render(await HomePage(props("account-deleted")));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Tvoj nalog je obrisan.",
    );
  });

  it("never tells a signed-in family their account was deleted", async () => {
    getAuthState.mockResolvedValue(SIGNED_IN);
    getProfileResult.mockResolvedValue({ status: "unavailable" });

    render(await HomePage(props("account-deleted")));

    expect(screen.queryByText("Tvoj nalog je obrisan.")).toBeNull();
  });

  it("ignores an unknown notice", async () => {
    getAuthState.mockResolvedValue({ status: "signed-out" });

    render(await HomePage(props("Your account is locked.")));

    expect(screen.queryByRole("status")).toBeNull();
  });
});
