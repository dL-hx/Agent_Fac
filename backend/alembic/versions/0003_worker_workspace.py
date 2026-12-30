"""Persist opt-in local worker and pull-request preparation runs."""

from alembic import op


revision = "0003_worker_workspace"
down_revision = "0002_task_execution"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE IF NOT EXISTS workspace_runs ("
        "run_key TEXT PRIMARY KEY, task_key TEXT NOT NULL, status TEXT NOT NULL, "
        "workspace TEXT NOT NULL, command TEXT NOT NULL, returncode INTEGER, "
        "result TEXT NOT NULL, created_at TEXT NOT NULL)"
    )
    op.execute(
        "CREATE TABLE IF NOT EXISTS pull_request_drafts ("
        "draft_key TEXT PRIMARY KEY, task_key TEXT NOT NULL, title TEXT NOT NULL, "
        "body TEXT NOT NULL, branch TEXT NOT NULL, base TEXT NOT NULL, "
        "diff TEXT NOT NULL, created_at TEXT NOT NULL)"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS pull_request_drafts")
    op.execute("DROP TABLE IF EXISTS workspace_runs")
