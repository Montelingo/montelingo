"""Integration tests for the result routes' `player_id` guard (ADR 0010, #214).

A result queued offline names the player who made it. It is recorded only
while that player is the session's active one, so it never reaches another
player or another account.
"""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from .test_progress_endpoint import ORIGIN, create_user, seed_chapters, seed_map, sign_in

pytestmark = pytest.mark.integration

BEACH_LESSON = "/api/v1/chapters/budva-beach/lesson"
BEACH_MEMORY = "/api/v1/chapters/budva-beach/games/memory/result"


async def post(client: AsyncClient, path: str, player_id: object, status: int) -> dict:
    response = await client.post(
        path, params={"player_id": str(player_id)}, headers={"Origin": ORIGIN}
    )
    assert response.status_code == status, response.text
    data: dict = response.json()
    return data


async def test_the_active_players_result_is_recorded(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    budva, kotor = await seed_map(db_session)
    await seed_chapters(db_session, budva, kotor)
    user, player = await create_user(db_session)
    await sign_in(integration_client, user)

    result = await post(integration_client, BEACH_LESSON, player.id, status=200)

    assert result["lesson"] == "done"


async def test_another_players_result_is_refused_and_records_nothing(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    budva, kotor = await seed_map(db_session)
    await seed_chapters(db_session, budva, kotor)
    user, first = await create_user(db_session)
    await sign_in(integration_client, user)
    second = (await integration_client.post("/api/v1/players", headers={"Origin": ORIGIN})).json()

    error = await post(integration_client, BEACH_LESSON, first.id, status=409)

    assert error["error"]["code"] == "player_not_active"
    for player_id in (second["id"], first.id):
        await integration_client.post(
            f"/api/v1/players/{player_id}/select", headers={"Origin": ORIGIN}
        )
        progress = (await integration_client.get("/api/v1/progress")).json()
        lessons = {chapter["id"]: chapter["lesson"] for chapter in progress["chapters"]}
        assert lessons["budva-beach"] == "todo"


async def test_a_game_for_another_accounts_player_is_refused(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    budva, kotor = await seed_map(db_session)
    await seed_chapters(db_session, budva, kotor)
    user, own = await create_user(db_session)
    _, other = await create_user(db_session)
    await sign_in(integration_client, user)
    await post(integration_client, BEACH_LESSON, own.id, status=200)

    error = await post(integration_client, BEACH_MEMORY, other.id, status=409)

    assert error["error"]["code"] == "player_not_active"
    progress = (await integration_client.get("/api/v1/progress")).json()
    beach = next(c for c in progress["chapters"] if c["id"] == "budva-beach")
    assert {game["id"]: game["state"] for game in beach["games"]} == {
        "memory": "available",
        "match": "available",
    }


async def test_a_refused_result_says_nothing_about_the_chapter(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    budva, kotor = await seed_map(db_session)
    await seed_chapters(db_session, budva, kotor)
    user, _ = await create_user(db_session)
    _, other = await create_user(db_session)
    await sign_in(integration_client, user)

    for path in (
        "/api/v1/chapters/no-such-chapter/lesson",
        "/api/v1/chapters/kotor-walls/lesson",
        BEACH_MEMORY,
    ):
        error = await post(integration_client, path, other.id, status=409)
        assert error["error"]["code"] == "player_not_active", path


async def test_a_malformed_player_id_is_a_validation_error(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    budva, kotor = await seed_map(db_session)
    await seed_chapters(db_session, budva, kotor)
    user, _ = await create_user(db_session)
    await sign_in(integration_client, user)

    for path in (BEACH_LESSON, BEACH_MEMORY):
        error = await post(integration_client, path, "not-a-uuid", status=422)
        assert error["error"]["code"] == "validation_error"


async def test_without_a_session_it_is_still_a_401(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    _, other = await create_user(db_session)

    await post(integration_client, BEACH_LESSON, other.id, status=401)
