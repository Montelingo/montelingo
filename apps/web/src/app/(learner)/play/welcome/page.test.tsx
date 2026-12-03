import { type ApiClient, createApiClient } from "@app/api-client";
import type * as Navigation from "next/navigation";
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl as render } from "@/i18n/testing";

import { serveApi } from "../test-api";
import WelcomePage, { generateMetadata } from "./page";

// next-intl/server runs only in a React Server render.
const intl = vi.hoisted(() => ({ locale: "me" as "me" | "en" }));
vi.mock("next-intl/server", async () =>
  (await import("@/i18n/testing")).nextIntlServerMock(() => intl.locale),
);

// The real loaders run, over a fake API.
const fetchMock = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(),
);
vi.mock("@/lib/api", () => ({
  getApiClient: (): ApiClient =>
    createApiClient({ baseUrl: "http://api.test", fetch: fetchMock }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof Navigation>()),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("WelcomePage", () => {
  it("is titled", async () => {
    expect((await generateMetadata()).title).toBe("Ko istražuje?");
  });

  it("is titled in English when the interface is", async () => {
    intl.locale = "en";
    try {
      expect((await generateMetadata()).title).toBe("Who’s exploring?");
    } finally {
      intl.locale = "me";
    }
  });

  it("starts the setup for a profile that is not set up", async () => {
    serveApi(fetchMock, "new-account", "not-set-up");

    render(await WelcomePage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Ko istražuje?" }),
    ).toBeInTheDocument();
  });

  it("sends a set-up profile to the map", async () => {
    serveApi(fetchMock, "new-account", "set-up");

    await expect(WelcomePage()).rejects.toMatchObject({
      digest: expect.stringContaining(";/play;") as unknown,
    });
  });

  it("sends a learner whose session ended to sign in, back to the setup", async () => {
    serveApi(fetchMock, "signed-out");

    await expect(WelcomePage()).rejects.toMatchObject({
      digest: expect.stringContaining(
        ";/sign-in?next=%2Fplay%2Fwelcome;",
      ) as unknown,
    });
  });
});
