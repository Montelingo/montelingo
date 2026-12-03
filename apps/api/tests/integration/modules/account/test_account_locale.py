"""Integration tests for the account's interface language (ADR 0011, #314)."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.users.models import User
from app.modules.users.privacy import PRIVACY_POLICY_VERSION
from tests.integration.modules.progress.test_progress_endpoint import (
    ORIGIN,
    PASSWORD,
    create_user,
    sign_in,
)

pytestmark = pytest.mark.integration

ACCOUNT = "/api/v1/account"
ME = "/api/v1/auth/me"
SIGN_UP = "/api/v1/auth/sign-up"
HEADERS = {"Origin": ORIGIN}
CONSENT = {"parental_consent": True, "privacy_policy_version": PRIVACY_POLICY_VERSION}


async def test_an_account_is_montenegrin_by_default(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    user, _ = await create_user(db_session)

    sign_in_response = await integration_client.post(
        "/api/v1/auth/sign-in",
        json={"email": user.email, "password": PASSWORD},
        headers=HEADERS,
    )

    assert sign_in_response.json()["locale"] == "me"
    assert (await integration_client.get(ME)).json()["locale"] == "me"


async def test_patch_account_changes_the_locale(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    user, _ = await create_user(db_session)
    await sign_in(integration_client, user)

    response = await integration_client.patch(ACCOUNT, json={"locale": "en"}, headers=HEADERS)

    assert response.status_code == 200, response.text
    assert response.json()["locale"] == "en"
    assert response.json()["email"] == user.email
    assert (await integration_client.get(ME)).json()["locale"] == "en"
    await db_session.refresh(user)
    assert user.locale == "en"


@pytest.mark.parametrize("body", [{"locale": "de"}, {"locale": "EN"}, {"locale": None}, {}])
async def test_patch_account_rejects_an_unknown_locale(
    integration_client: AsyncClient, db_session: AsyncSession, body: dict[str, object]
) -> None:
    user, _ = await create_user(db_session)
    await sign_in(integration_client, user)

    response = await integration_client.patch(ACCOUNT, json=body, headers=HEADERS)

    assert response.status_code == 422
    await db_session.refresh(user)
    assert user.locale == "me"


async def test_patch_account_needs_a_session(integration_client: AsyncClient) -> None:
    response = await integration_client.patch(ACCOUNT, json={"locale": "en"}, headers=HEADERS)

    assert response.status_code == 401


async def test_patch_account_needs_a_trusted_origin(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    user, _ = await create_user(db_session)
    await sign_in(integration_client, user)

    response = await integration_client.patch(
        ACCOUNT, json={"locale": "en"}, headers={"Origin": "https://evil.example"}
    )

    assert response.status_code == 403
    await db_session.refresh(user)
    assert user.locale == "me"


async def test_sign_up_stores_the_locale_it_is_given(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    response = await integration_client.post(
        SIGN_UP,
        json={"email": "english@example.com", "password": "password123", "locale": "en", **CONSENT},
        headers=HEADERS,
    )

    assert response.status_code == 201, response.text
    assert response.json()["locale"] == "en"
    user = await db_session.scalar(select(User).where(User.email == "english@example.com"))
    assert user is not None
    assert user.locale == "en"


async def test_sign_up_without_a_locale_is_montenegrin(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    response = await integration_client.post(
        SIGN_UP,
        json={"email": "default@example.com", "password": "password123", **CONSENT},
        headers=HEADERS,
    )

    assert response.status_code == 201, response.text
    assert response.json()["locale"] == "me"
    user = await db_session.scalar(select(User).where(User.email == "default@example.com"))
    assert user is not None
    assert user.locale == "me"


async def test_sign_up_rejects_an_unknown_locale(integration_client: AsyncClient) -> None:
    response = await integration_client.post(
        SIGN_UP,
        json={
            "email": "klingon@example.com",
            "password": "password123",
            "locale": "tlh",
            **CONSENT,
        },
        headers=HEADERS,
    )

    assert response.status_code == 422


async def test_the_database_rejects_an_unknown_locale(db_session: AsyncSession) -> None:
    user, _ = await create_user(db_session)

    with pytest.raises(IntegrityError, match="ck_users_locale"):
        async with db_session.begin_nested():
            await db_session.execute(
                text("UPDATE users SET locale = 'de' WHERE id = :id"), {"id": user.id}
            )


async def test_the_export_includes_the_locale(
    integration_client: AsyncClient, db_session: AsyncSession
) -> None:
    user, _ = await create_user(db_session)
    await sign_in(integration_client, user)
    await integration_client.patch(ACCOUNT, json={"locale": "en"}, headers=HEADERS)

    response = await integration_client.get(f"{ACCOUNT}/export")

    assert response.status_code == 200, response.text
    assert response.json()["account"]["locale"] == "en"
