import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OfflineSync } from "./OfflineSync";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const device = vi.hoisted(() => ({
  claimDevice: vi.fn<(userId: string) => Promise<void>>(),
  requestQueueSend: vi.fn<(onSent: () => void) => void>(),
}));
vi.mock("../model/device-data", () => device);

const ACCOUNT = "11111111-1111-4111-8111-111111111111";

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  device.claimDevice.mockResolvedValue(undefined);
  setVisibility("visible");
});

describe("OfflineSync", () => {
  it("claims the device for the account, then sends the queue, on load", async () => {
    render(<OfflineSync userId={ACCOUNT} />);

    await vi.waitFor(() =>
      expect(device.requestQueueSend).toHaveBeenCalledTimes(1),
    );
    expect(device.claimDevice).toHaveBeenCalledWith(ACCOUNT);
    expect(device.claimDevice.mock.invocationCallOrder[0]).toBeLessThan(
      device.requestQueueSend.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("sends again when the network comes back, and when the app is in front again", async () => {
    render(<OfflineSync userId={ACCOUNT} />);
    await vi.waitFor(() =>
      expect(device.requestQueueSend).toHaveBeenCalledTimes(1),
    );

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    setVisibility("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(device.requestQueueSend).toHaveBeenCalledTimes(3);
  });

  it("shows the server's progress once the queue is sent", async () => {
    render(<OfflineSync userId={ACCOUNT} />);
    await vi.waitFor(() =>
      expect(device.requestQueueSend).toHaveBeenCalledTimes(1),
    );

    device.requestQueueSend.mock.calls[0]?.[0]();

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("stops listening once the learner area is left", async () => {
    const { unmount } = render(<OfflineSync userId={ACCOUNT} />);
    await vi.waitFor(() =>
      expect(device.requestQueueSend).toHaveBeenCalledTimes(1),
    );
    unmount();

    window.dispatchEvent(new Event("online"));
    device.requestQueueSend.mock.calls[0]?.[0]();

    expect(device.requestQueueSend).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });
});
