"""English names for regions and chapters

regions.name_en and chapters.title_en are shown on English screens (ADR 0011,
#315). Locations and words have no English name. Existing rows take their
Montenegrin text for now, and the content seed, which runs after every
migration, writes the English names from content.json.

Revision ID: 20261203_0013
Revises: 20261203_0012
Create Date: 2026-12-03 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261203_0013"
down_revision: str | None = "20261203_0012"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("regions", sa.Column("name_en", sa.Text(), nullable=True))
    op.execute("UPDATE regions SET name_en = name")
    op.alter_column("regions", "name_en", nullable=False)
    op.add_column("chapters", sa.Column("title_en", sa.Text(), nullable=True))
    op.execute("UPDATE chapters SET title_en = title")
    op.alter_column("chapters", "title_en", nullable=False)


def downgrade() -> None:
    op.drop_column("chapters", "title_en")
    op.drop_column("regions", "name_en")
