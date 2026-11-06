"""one stored CV: cvs.resume (extended JSON Resume) replaces content, json_resume, applied_parts and ats_before

Revision ID: 0013
Revises: 0012
Create Date: 2026-11-06

The app is in test and every saved CV is test data (decided 2026-11-06), so nothing is converted: all CVs are deleted.
Do NOT repeat this once real users exist: a format change then needs a real conversion of every saved CV.
"""
import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("DELETE FROM cvs")
    with op.batch_alter_table("cvs") as batch:
        batch.add_column(sa.Column("resume", sa.JSON(), nullable=True))
        batch.drop_column("content")
        batch.drop_column("json_resume")
        batch.drop_column("applied_parts")
        batch.drop_column("ats_before")


def downgrade() -> None:
    op.execute("DELETE FROM cvs")
    with op.batch_alter_table("cvs") as batch:
        batch.add_column(sa.Column("content", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("json_resume", sa.JSON(), nullable=False, server_default="{}"))
        batch.add_column(sa.Column("applied_parts", sa.JSON(), nullable=False, server_default="[]"))
        batch.add_column(sa.Column("ats_before", sa.JSON(), nullable=True))
        batch.drop_column("resume")
