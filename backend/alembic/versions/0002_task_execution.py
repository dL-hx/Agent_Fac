"""Add execution state to tasks."""
from alembic import op
import sqlalchemy as sa

revision = "0002_task_execution"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    columns = {row[1] for row in connection.execute(sa.text("PRAGMA table_info(tasks)"))}
    if "execution_status" not in columns:
        op.add_column("tasks", sa.Column("execution_status", sa.Text(), nullable=False, server_default="pending"))
    if "execution_result" not in columns:
        op.add_column("tasks", sa.Column("execution_result", sa.Text(), nullable=False, server_default=""))
    if "execution_error" not in columns:
        op.add_column("tasks", sa.Column("execution_error", sa.Text(), nullable=False, server_default=""))


def downgrade() -> None:
    op.drop_column("tasks", "execution_error")
    op.drop_column("tasks", "execution_result")
    op.drop_column("tasks", "execution_status")
