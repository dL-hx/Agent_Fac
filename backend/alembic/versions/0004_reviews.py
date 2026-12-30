"""Persist Reviewer agent recommendations and requested changes."""

from alembic import op


revision = "0004_reviews"
down_revision = "0003_worker_workspace"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE IF NOT EXISTS task_reviews ("
        "review_key TEXT PRIMARY KEY, task_key TEXT NOT NULL, agent TEXT NOT NULL, "
        "mode TEXT NOT NULL, model TEXT NOT NULL, approved INTEGER NOT NULL, "
        "recommendation TEXT NOT NULL, summary TEXT NOT NULL, reasons TEXT NOT NULL, "
        "changes TEXT NOT NULL, created_at TEXT NOT NULL)"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS task_reviews")
