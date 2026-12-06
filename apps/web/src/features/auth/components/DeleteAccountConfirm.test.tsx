import { ApiClientError, ApiNetworkError } from "@app/api-client";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import { DeleteAccountConfirm } from "./DeleteAccountConfirm";
import { authErrorMessages } from "../testing";

const { deleteAccount } = vi.hoisted(() => ({
  deleteAccount: vi.fn<(body: { password: string }) => Promise<void>>(),
}));
vi.mock("../api/auth-api", () => ({ deleteAccount }));

const { replaceDocument } = vi.hoisted(() => ({
  replaceDocument: vi.fn<(path: string) => void>(),
}));
vi.mock("@/lib/navigation", () => ({ replaceDocument }));

const PASSWORD = "correct horse";

function apiError(
  status: number,
  code: string,
  headers: Record<string, string> = {},
) {
  return new ApiClientError(
    status,
    {
      error: {
        code,
        message: "API message",
        request_id: "req-1",
        details: null,
      },
    },
    new Headers(headers),
  );
}

function deferred() {
  let resolve: () => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function row() {
  return screen.getByRole("button", { name: "Obriši nalog" });
}

function dialog() {
  return screen.getByRole<HTMLDialogElement>("dialog", {
    name: "Obrisati nalog?",
  });
}

function passwordField() {
  return within(dialog()).getByLabelText("Upiši lozinku da potvrdiš");
}

function deleteButton() {
  return within(dialog()).getByRole("button", {
    name: /^(Obriši zauvijek|Brišem…)$/,
  });
}

function cancelButton() {
  return within(dialog()).getByRole("button", { name: "Otkaži" });
}

async function openDialog() {
  const user = userEvent.setup();
  render(<DeleteAccountConfirm />);
  await user.click(row());
  return user;
}

async function submitPassword(
  user: ReturnType<typeof userEvent.setup>,
  password = PASSWORD,
) {
  await user.type(passwordField(), password);
  await user.click(deleteButton());
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DeleteAccountConfirm", () => {
  it("is a row that asks nothing yet", () => {
    render(<DeleteAccountConfirm />);

    expect(row()).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks for the password, saying it cannot be undone, with the focus in the field", async () => {
    await openDialog();

    expect(dialog()).toHaveAttribute("open");
    expect(dialog()).toHaveAccessibleDescription(
      "Ovo trajno briše nalog i napredak svih igrača. Ne može se poništiti.",
    );
    expect(passwordField()).toHaveFocus();
    expect(passwordField()).toHaveAttribute("type", "password");
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("keeps Obriši zauvijek disabled until the password has text", async () => {
    const user = await openDialog();

    expect(deleteButton()).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(deleteAccount).not.toHaveBeenCalled();

    await user.type(passwordField(), "x");
    expect(deleteButton()).toBeEnabled();
  });

  it.each([
    [
      "Otkaži",
      (user: ReturnType<typeof userEvent.setup>) => user.click(cancelButton()),
    ],
    [
      "Escape",
      (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}"),
    ],
  ])("closes with %s, back on the row", async (_case, close) => {
    const user = await openDialog();

    await close(user);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(row()).toHaveFocus();
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("deletes with the password, then loads the welcome screen with the notice", async () => {
    deleteAccount.mockResolvedValue(undefined);
    const user = await openDialog();

    await submitPassword(user);

    await waitFor(() => {
      expect(replaceDocument).toHaveBeenCalledWith("/?notice=account-deleted");
    });
    expect(deleteAccount).toHaveBeenCalledTimes(1);
    expect(deleteAccount).toHaveBeenCalledWith({ password: PASSWORD });
  });

  it("submits with Enter in the field", async () => {
    deleteAccount.mockResolvedValue(undefined);
    const user = await openDialog();

    await user.type(passwordField(), `${PASSWORD}{Enter}`);

    expect(deleteAccount).toHaveBeenCalledTimes(1);
  });

  it("holds the dialog while deleting: Otkaži, Escape and the browser cannot close it", async () => {
    const call = deferred();
    deleteAccount.mockReturnValue(call.promise);
    const user = await openDialog();

    await submitPassword(user);

    expect(deleteButton()).toHaveAccessibleName("Brišem…");
    expect(deleteButton()).toHaveAttribute("aria-disabled", "true");
    expect(cancelButton()).toHaveAttribute("aria-disabled", "true");
    expect(passwordField()).toHaveAttribute("readonly");

    await user.click(deleteButton());
    await user.click(cancelButton());
    await user.keyboard("{Escape}");
    // Chrome closes a modal on a second Escape, whatever `cancel` does.
    act(() => {
      dialog().close();
    });
    expect(dialog()).toHaveAttribute("open");
    expect(deleteAccount).toHaveBeenCalledTimes(1);

    act(() => {
      call.resolve();
    });
    await waitFor(() => {
      expect(replaceDocument).toHaveBeenCalledTimes(1);
    });
  });

  it("says a wrong password on the field, keeps the dialog, and can try again", async () => {
    deleteAccount.mockRejectedValueOnce(apiError(403, "invalid_password"));
    const user = await openDialog();

    await submitPassword(user, "wrong");

    expect(
      await within(dialog()).findByText(authErrorMessages.invalidPassword),
    ).toBeInTheDocument();
    expect(passwordField()).toHaveAttribute("aria-invalid", "true");
    expect(passwordField()).toHaveFocus();
    expect(replaceDocument).not.toHaveBeenCalled();

    deleteAccount.mockResolvedValueOnce(undefined);
    await user.clear(passwordField());
    expect(passwordField()).not.toHaveAttribute("aria-invalid");
    await submitPassword(user);

    await waitFor(() => {
      expect(replaceDocument).toHaveBeenCalledWith("/?notice=account-deleted");
    });
  });

  it.each([
    [
      "too many tries, with the wait from Retry-After",
      () => apiError(429, "rate_limited", { "Retry-After": "600" }),
      "Previše pokušaja. Pokušaj ponovo za 10 minuta.",
    ],
    [
      "a network failure",
      () => new ApiNetworkError({ cause: new TypeError("fetch failed") }),
      authErrorMessages.unreachable,
    ],
    [
      "an API error",
      () => apiError(500, "internal_server_error"),
      authErrorMessages.generic,
    ],
  ])("says %s in the dialog", async (_case, error, message) => {
    deleteAccount.mockRejectedValueOnce(error());
    const user = await openDialog();

    await submitPassword(user);

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(
      message,
    );
    expect(deleteButton()).not.toHaveAttribute("aria-disabled");
    expect(replaceDocument).not.toHaveBeenCalled();
  });

  it("sends a grown-up whose session has ended to sign in", async () => {
    deleteAccount.mockRejectedValueOnce(apiError(401, "authentication_error"));
    const user = await openDialog();

    await submitPassword(user);

    await waitFor(() => {
      expect(replaceDocument).toHaveBeenCalledWith("/sign-in");
    });
  });

  it("opens afresh, with no password and no failure, after it was closed", async () => {
    deleteAccount.mockRejectedValueOnce(apiError(403, "invalid_password"));
    const user = await openDialog();
    await submitPassword(user, "wrong");
    await within(dialog()).findByText(authErrorMessages.invalidPassword);

    await user.click(cancelButton());
    await user.click(row());

    expect(passwordField()).toHaveValue("");
    expect(
      within(dialog()).queryByText(authErrorMessages.invalidPassword),
    ).not.toBeInTheDocument();
  });

  it("has no accessibility violations, closed, open, or with an error", async () => {
    deleteAccount.mockRejectedValueOnce(apiError(403, "invalid_password"));
    const user = userEvent.setup();
    const { container } = render(<DeleteAccountConfirm />);

    expect(await axe(container)).toHaveNoViolations();

    await user.click(row());
    expect(await axe(container)).toHaveNoViolations();

    await submitPassword(user, "wrong");
    await within(dialog()).findByText(authErrorMessages.invalidPassword);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("DeleteAccountConfirm, in English (ADR 0011)", () => {
  it("asks for the password in English", async () => {
    const user = userEvent.setup();
    render(<DeleteAccountConfirm />, { locale: "en" });

    await user.click(screen.getByRole("button", { name: "Delete account" }));

    const asked = screen.getByRole("dialog", { name: "Delete the account?" });
    expect(asked).toHaveAccessibleDescription(
      "This deletes the account and every player’s progress for good. It can’t be undone.",
    );
    expect(
      within(asked).getByLabelText("Type your password to confirm"),
    ).toHaveFocus();
    expect(
      within(asked).getByRole("button", { name: "Show password" }),
    ).toBeInTheDocument();
    expect(
      within(asked).getByRole("button", { name: "Delete for good" }),
    ).toBeDisabled();
    expect(
      within(asked).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
  });
});
