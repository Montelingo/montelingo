from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import Depends, Query
from pydantic.json_schema import SkipJsonSchema

from app.core.errors import ApiError, ErrorCode
from app.modules.auth import get_current_session
from app.modules.auth.service import ResolvedSession
from app.modules.players.dependencies import get_players_service
from app.modules.players.service import PlayersService

from .models import LearningProfile


async def get_learning_profile(
    session: ResolvedSession = Depends(get_current_session),
    players: PlayersService = Depends(get_players_service),
) -> LearningProfile:
    """The session's active player (ADR 0007). Every progress route answers for it."""
    return await players.active(session)


async def require_named_player(
    # Optional, but never null: a query parameter cannot carry a null, so the
    # schema (and the generated client) offers a UUID or nothing.
    player_id: Annotated[
        UUID | SkipJsonSchema[None],
        Query(
            description=(
                "The player who made this result. When it is not the session's active "
                "player, nothing is recorded (`409 player_not_active`), so a result "
                "queued offline never reaches another player or account (ADR 0010)."
            ),
        ),
    ] = None,
    learning_profile: LearningProfile = Depends(get_learning_profile),
) -> None:
    """Refuses a result named for a player other than the session's active one.

    The active player always belongs to the session's account (ADR 0007), so
    this also stops a result reaching another account. Without `player_id`,
    the route records for the active player, as before.
    """
    if player_id is not None and player_id != learning_profile.id:
        raise ApiError(
            ErrorCode.PLAYER_NOT_ACTIVE,
            "This result belongs to a player who is not playing now.",
            status_code=409,
        )
