"""remember each account's interface language

users.locale is the language of the grown-up's screens and emails (ADR 0011,
#314): 'me' (Montenegrin) or 'en'. The content stays Montenegrin either way.
Existing accounts get 'me', the only language until now.

Revision ID: 20261203_0012
Revises: 20261128_0011
Create Date: 2026-12-03 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261203_0012"
down_revision: str | None = "20261128_0011"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("locale", sa.Text(), nullable=False, server_default=sa.text("'me'")),
    )
    op.create_check_constraint("ck_users_locale", "users", "locale IN ('me', 'en')")


def downgrade() -> None:
    op.drop_constraint("ck_users_locale", "users", type_="check")
    op.drop_column("users", "locale")
