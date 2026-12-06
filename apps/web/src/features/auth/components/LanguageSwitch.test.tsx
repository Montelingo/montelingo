import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import { LanguageSwitch } from "./LanguageSwitch";

const { updateAccountLocale } = vi.hoisted(() => ({
  updateAccountLocale: vi.fn<(locale: string) => Promise<void>>(),
}));
vi.mock("../api/auth-api", () => ({ updateAccountLocale }));

const { writeLocaleCookie } = vi.hoisted(() => ({
  writeLocaleCookie: vi.fn(),
}));
vi.mock("@/lib/locale-cookie", () => ({ writeLocaleCookie }));

const router = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function group(name = "Jezik") {
  return screen.getByRole("group", { name });
}

function option(name: "Crnogorski" | "English") {
  return within(group()).getByRole("button", { name });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("LanguageSwitch", () => {
  it("names each language in its own, the current one pressed", () => {
    render(<LanguageSwitch />);

    expect(option("Crnogorski")).toHaveAttribute("aria-pressed", "true");
    expect(option("Crnogorski")).toHaveAttribute("lang", "sr-Latn-ME");
    expect(option("English")).toHaveAttribute("aria-pressed", "false");
    expect(option("English")).toHaveAttribute("lang", "en");
  });

  it("before an account, keeps the choice in the cookie and re-renders the page", async () => {
    const user = userEvent.setup();
    render(<LanguageSwitch />);

    await user.click(option("English"));

    expect(updateAccountLocale).not.toHaveBeenCalled();
    expect(writeLocaleCookie).toHaveBeenCalledWith("en");
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    // Until the page arrives in English, the choice shows, and nothing else
    // can be chosen.
    expect(option("English")).toHaveAttribute("aria-pressed", "true");
    expect(group()).toHaveAttribute("aria-busy", "true");
    await user.click(option("Crnogorski"));
    expect(writeLocaleCookie).toHaveBeenCalledOnce();
  });

  it("does nothing for the language already shown", async () => {
    const user = userEvent.setup();
    render(<LanguageSwitch saveToAccount />);

    await user.click(option("Crnogorski"));

    expect(updateAccountLocale).not.toHaveBeenCalled();
    expect(writeLocaleCookie).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("signed in, saves on the account first, then sets the cookie", async () => {
    const user = userEvent.setup();
    let save: () => void = () => {};
    updateAccountLocale.mockReturnValue(
      new Promise<void>((resolve) => {
        save = resolve;
      }),
    );
    render(<LanguageSwitch saveToAccount />);

    await user.click(option("English"));
    expect(updateAccountLocale).toHaveBeenCalledWith("en");
    expect(writeLocaleCookie).not.toHaveBeenCalled();

    await act(async () => {
      save();
      await Promise.resolve();
    });

    expect(writeLocaleCookie).toHaveBeenCalledWith("en");
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("keeps the old language and says so when the save fails", async () => {
    const user = userEvent.setup();
    updateAccountLocale.mockRejectedValue(new Error("API unavailable"));
    render(<LanguageSwitch saveToAccount />);

    await user.click(option("English"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Jezik nije sačuvan. Pokušaj ponovo.",
    );
    expect(writeLocaleCookie).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(option("Crnogorski")).toHaveAttribute("aria-pressed", "true");
    expect(group()).not.toHaveAttribute("aria-busy");

    // It can be tried again.
    updateAccountLocale.mockResolvedValue();
    await user.click(option("English"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(writeLocaleCookie).toHaveBeenCalledWith("en");
  });

  it("is labelled in English on an English page (ADR 0011)", async () => {
    const user = userEvent.setup();
    updateAccountLocale.mockRejectedValue(new Error("API unavailable"));
    render(<LanguageSwitch saveToAccount />, { locale: "en" });

    expect(
      within(group("Language")).getByRole("button", { name: "English" }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(
      within(group("Language")).getByRole("button", { name: "Crnogorski" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The language wasn’t saved. Try again.",
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<LanguageSwitch />);

    expect(await axe(container)).toHaveNoViolations();
  });
});
