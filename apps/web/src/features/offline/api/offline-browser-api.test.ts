import { createApiClient } from "@app/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ACCOUNT, apiError, MIA, queued } from "../model/test-fixtures";
import { currentUserId, sendQueuedResult } from "./offline-browser-api";

const fetchMock = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(),
);

vi.mock("@/lib/browser-api", () => ({
  getBrowserApiClient: () =>
    createApiClient({ baseUrl: "http://web.test", fetch: fetchMock }),
}));

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function sentUrl(): string | undefined {
  return fetchMock.mock.calls[0]?.[0].url;
}

// What recording a chapter's lesson answers (`ChapterResult`).
const KOTOR_1_DONE = {
  id: "kotor-1",
  lesson: "done",
  games: [
    { id: "memory", state: "available" },
    { id: "match", state: "available" },
  ],
  heart_earned: false,
};

beforeEach(() => {
  fetchMock.mockReset();
});

describe("sendQueuedResult", () => {
  it("records a lesson for the player who made it", async () => {
    fetchMock.mockResolvedValue(json(200, KOTOR_1_DONE));

    await sendQueuedResult(queued("kotor-1"));

    expect(fetchMock.mock.calls[0]?.[0].method).toBe("POST");
    expect(sentUrl()).toBe(
      `http://web.test/api/v1/chapters/kotor-1/lesson?player_id=${MIA}`,
    );
  });

  it("records a game for the player who made it", async () => {
    fetchMock.mockResolvedValue(json(200, KOTOR_1_DONE));

    await sendQueuedResult(queued("kotor-1", "match"));

    expect(sentUrl()).toBe(
      `http://web.test/api/v1/chapters/kotor-1/games/match/result?player_id=${MIA}`,
    );
  });

  it("resolves to the chapter's state as the server now has it", async () => {
    fetchMock.mockResolvedValue(json(200, KOTOR_1_DONE));

    expect(await sendQueuedResult(queued("kotor-1"))).toEqual({
      id: "kotor-1",
      lesson: "done",
      games: [
        { id: "memory", state: "available" },
        { id: "match", state: "available" },
      ],
    });
  });

  it("rejects with the API's error", async () => {
    fetchMock.mockResolvedValue(
      json(409, apiError(409, "player_not_active").error),
    );

    await expect(sendQueuedResult(queued("kotor-1"))).rejects.toMatchObject({
      status: 409,
      error: { error: { code: "player_not_active" } },
    });
  });
});

describe("currentUserId", () => {
  it("reads the signed-in account's id", async () => {
    fetchMock.mockResolvedValue(
      json(200, { id: ACCOUNT, email: "a@b.me", created_at: "2026-01-01" }),
    );

    expect(await currentUserId()).toBe(ACCOUNT);
  });

  it("is null once the session has ended", async () => {
    fetchMock.mockResolvedValue(
      json(401, apiError(401, "authentication_error").error),
    );

    expect(await currentUserId()).toBeNull();
  });
});
