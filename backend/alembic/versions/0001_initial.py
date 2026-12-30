"""Create the OpenBOT factory persistence schema."""
from alembic import op

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE TABLE IF NOT EXISTS directives (id INTEGER PRIMARY KEY AUTOINCREMENT, command TEXT NOT NULL, mode TEXT NOT NULL, created_at TEXT NOT NULL)")
    op.execute("CREATE TABLE IF NOT EXISTS activities (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL)")
    op.execute("CREATE TABLE IF NOT EXISTS tasks (task_key TEXT PRIMARY KEY, title TEXT NOT NULL, role TEXT NOT NULL, risk TEXT NOT NULL, lane TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, execution_status TEXT NOT NULL DEFAULT 'pending', execution_result TEXT NOT NULL DEFAULT '', execution_error TEXT NOT NULL DEFAULT '')")
    op.execute("CREATE TABLE IF NOT EXISTS proofs (proof_key TEXT PRIMARY KEY, task_key TEXT NOT NULL, title TEXT NOT NULL, agent TEXT NOT NULL, status TEXT NOT NULL, result TEXT NOT NULL, video_url TEXT, created_at TEXT NOT NULL)")
    op.execute("CREATE TABLE IF NOT EXISTS repositories (repo_key TEXT PRIMARY KEY, name TEXT NOT NULL, branch TEXT NOT NULL, pr_status TEXT NOT NULL, last_commit TEXT NOT NULL, task_key TEXT NOT NULL, updated_at TEXT NOT NULL)")
    op.execute("CREATE TABLE IF NOT EXISTS crew (agent_key TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL, capability TEXT NOT NULL, tasks TEXT NOT NULL, updated_at TEXT NOT NULL)")
    op.execute("CREATE TABLE IF NOT EXISTS settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TEXT NOT NULL)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS proofs; DROP TABLE IF EXISTS repositories; DROP TABLE IF EXISTS crew; DROP TABLE IF EXISTS settings; DROP TABLE IF EXISTS tasks; DROP TABLE IF EXISTS activities; DROP TABLE IF EXISTS directives;")
