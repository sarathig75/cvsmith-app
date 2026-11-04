"""credits and tokens on users, credit ledger, how an accepted suggestion was paid for

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-04
"""
import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for column in ("suggestion_credits", "export_tokens", "alignment_tokens"):
        op.add_column("users", sa.Column(column, sa.Integer(), nullable=False, server_default="0"))
    op.add_column("suggestions", sa.Column("charged", sa.String(10), nullable=True))
    op.create_table(
        "credit_ledger",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("delta", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(40), nullable=False),
        sa.Column("ref_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_credit_ledger_user_created", "credit_ledger", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_credit_ledger_user_created", table_name="credit_ledger")
    op.drop_table("credit_ledger")
    op.drop_column("suggestions", "charged")
    for column in ("alignment_tokens", "export_tokens", "suggestion_credits"):
        op.drop_column("users", column)
