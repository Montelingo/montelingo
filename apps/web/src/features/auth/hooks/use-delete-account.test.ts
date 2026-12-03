// @vitest-environment jsdom
import { createApiClient } from "@app/api-client";
import {
  act,
  waitFor,
  renderHook as renderHookWithoutIntl,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { IntlTestProvider } from "@/i18n/testing";

import { useDeleteAccount } from "./use-delete-account";
import { authErrorMessages } from "../testing";

// The hook reads its messages from the catalogs.
const renderHook: typeof renderHookWithoutIntl = (callback, options) =>
  renderHookWithoutIntl(callback, { wrapper: IntlTestProvider, ...options });

// Mocked at the generated-client boundary, so the real deleteAccount()
// adapter and error mapping run.
const fetchMock = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(),
);

vi.mock("@/lib/browser-api", () => ({
  getBrowserApiClient: () =>
    createApiClient({ baseUrl: "http://web.test", fetch: fetchMock }),
}));

const clearDeviceDataMock = vi.hoisted(() =>
  vi.fn<() => Promise<void>>(() => Promise.resolve()),
);

vi.mock("@/features/offline", () => ({
  clearDeviceData: clearDeviceDataMock,
}));

function noContent(): Response {
  return new Response(null, { status: 204 });
}

function errorResponse(status: number, code: string): Response {
  return new Response(
    JSON.stringify({
      error: {
        code,
        message: "API message",
        request_id: "req-1",
        details: null,
      },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

function renderDeleteAccount() {
  const onDeleted = vi.fn();
  const onSignedOut = vi.fn();
  const view = renderHook(() => useDeleteAccount({ onDeleted, onSignedOut }));
  return { ...view, onDeleted, onSignedOut };
}

beforeEach(() => {
  fetchMock.mockReset();
  clearDeviceDataMock.mockClear();
});

describe("useDeleteAccount", () => {
  it("starts idle, with no errors", () => {
    const { result } = renderDeleteAccount();

    expect(result.current).toMatchObject({
      isPending: false,
      formError: null,
      passwordError: null,
      attempt: 0,
    });
  });

  it("ignores an empty password", () => {
    const { result } = renderDeleteAccount();

    act(() => {
      result.current.submit("");
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(false);
  });

  it("calls onDeleted on 204 and stays pending", async () => {
    fetchMock.mockResolvedValue(noContent());
    const { result, onDeleted, onSignedOut } = renderDeleteAccount();

    act(() => {
      result.current.submit("correct horse");
    });

    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });
    expect(onSignedOut).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(true);
    // Nothing of the deleted account stays on the device.
    expect(clearDeviceDataMock).toHaveBeenCalledTimes(1);
  });

  it("sends one request for two quick submits", async () => {
    fetchMock.mockResolvedValue(noContent());
    const { result, onDeleted } = renderDeleteAccount();

    act(() => {
      result.current.submit("correct horse");
      result.current.submit("correct horse");
    });

    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("calls onSignedOut on 401, and never onDeleted", async () => {
    fetchMock.mockResolvedValue(errorResponse(401, "authentication_error"));
    const { result, onDeleted, onSignedOut } = renderDeleteAccount();

    act(() => {
      result.current.submit("correct horse");
    });

    await waitFor(() => {
      expect(onSignedOut).toHaveBeenCalledTimes(1);
    });
    expect(onDeleted).not.toHaveBeenCalled();
    expect(clearDeviceDataMock).not.toHaveBeenCalled();
  });

  it("puts a wrong password on the field, then clears it, and can try again", async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(403, "invalid_password"));
    const { result, onDeleted } = renderDeleteAccount();

    act(() => {
      result.current.submit("wrong");
    });

    await waitFor(() => {
      expect(result.current.passwordError).toBe(
        authErrorMessages.invalidPassword,
      );
    });
    expect(result.current).toMatchObject({
      isPending: false,
      formError: null,
      attempt: 1,
    });

    act(() => {
      result.current.clearError();
    });
    expect(result.current.passwordError).toBeNull();

    fetchMock.mockResolvedValueOnce(noContent());
    act(() => {
      result.current.submit("correct horse");
    });
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });
    expect(result.current.attempt).toBe(2);
  });

  it("reports other failures for the whole dialog", async () => {
    fetchMock.mockResolvedValue(errorResponse(500, "internal_server_error"));
    const { result } = renderDeleteAccount();

    act(() => {
      result.current.submit("correct horse");
    });

    await waitFor(() => {
      expect(result.current.formError).toBe(authErrorMessages.generic);
    });
    expect(result.current.passwordError).toBeNull();
  });
});
