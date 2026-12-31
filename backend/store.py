import os
import sqlite3
import json
import uuid
import threading
from functools import wraps
from typing import Callable, TypeVar, Any
from datetime import datetime, timezone
from pathlib import Path

from .migrate import MIGRATION_HEAD


DB_PATH = Path(os.getenv("NIGHTSHIFT_DB_PATH", "data/nightshift.db"))
_DB_WRITE_LOCK = threading.RLock()
_T = TypeVar("_T")


def _write_locked(function: Callable[..., _T]) -> Callable[..., _T]:
    @wraps(function)
    def wrapper(*args: Any, **kwargs: Any) -> _T:
        with _DB_WRITE_LOCK:
            return function(*args, **kwargs)
    return wrapper


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH, timeout=15, check_same_thread=False)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA busy_timeout = 15000")
    connection.execute("PRAGMA journal_mode = WAL")
    connection.execute("PRAGMA synchronous = NORMAL")
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def _database_at_migration_head() -> bool:
    """Check the migration marker without loading Alembic on every restart."""
    if not DB_PATH.is_file():
        return False
    connection: sqlite3.Connection | None = None
    try:
        connection = sqlite3.connect(DB_PATH, timeout=1)
        row = connection.execute("SELECT version_num FROM alembic_version LIMIT 1").fetchone()
        return bool(row and row[0] == MIGRATION_HEAD)
    except sqlite3.Error:
        # Missing or malformed migration metadata must go through Alembic so
        # startup can repair or initialize the database as before.
        return False
    finally:
        if connection is not None:
            connection.close()


@_write_locked
def init_store() -> None:
    if not _database_at_migration_head():
        from .migrate import upgrade

        os.environ["NIGHTSHIFT_DB_URL"] = f"sqlite:///{DB_PATH.as_posix()}"
        upgrade()
    with _connect() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS directives (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                command TEXT NOT NULL,
                mode TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS activities (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                role TEXT NOT NULL,
                text TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tasks (
                task_key TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                role TEXT NOT NULL,
                risk TEXT NOT NULL,
                lane TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS proofs (
                proof_key TEXT PRIMARY KEY,
                task_key TEXT NOT NULL,
                title TEXT NOT NULL,
                agent TEXT NOT NULL,
                status TEXT NOT NULL,
                result TEXT NOT NULL,
                video_url TEXT,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS repositories (
                repo_key TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                branch TEXT NOT NULL,
                pr_status TEXT NOT NULL,
                last_commit TEXT NOT NULL,
                task_key TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS crew (
                agent_key TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                role TEXT NOT NULL,
                status TEXT NOT NULL,
                capability TEXT NOT NULL,
                tasks TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS settings (
                setting_key TEXT PRIMARY KEY,
                setting_value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS workspace_runs (
                run_key TEXT PRIMARY KEY,
                task_key TEXT NOT NULL,
                status TEXT NOT NULL,
                workspace TEXT NOT NULL,
                command TEXT NOT NULL,
                returncode INTEGER,
                result TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS pull_request_drafts (
                draft_key TEXT PRIMARY KEY,
                task_key TEXT NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                branch TEXT NOT NULL,
                base TEXT NOT NULL,
                diff TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS task_reviews (
                review_key TEXT PRIMARY KEY,
                task_key TEXT NOT NULL,
                agent TEXT NOT NULL,
                mode TEXT NOT NULL,
                model TEXT NOT NULL,
                approved INTEGER NOT NULL,
                recommendation TEXT NOT NULL,
                summary TEXT NOT NULL,
                reasons TEXT NOT NULL,
                changes TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        count = connection.execute("SELECT COUNT(*) FROM tasks").fetchone()[0]
        if count == 0:
            seed_tasks(connection)
        seed_product_data(connection)


@_write_locked
def add_directive(command: str, mode: str) -> None:
    with _connect() as connection:
        connection.execute(
            "INSERT INTO directives (command, mode, created_at) VALUES (?, ?, ?)",
            (command, mode, datetime.now(timezone.utc).isoformat()),
        )


@_write_locked
def add_activity(role: str, text: str) -> None:
    with _connect() as connection:
        connection.execute(
            "INSERT INTO activities (role, text, created_at) VALUES (?, ?, ?)",
            (role, text, datetime.now(timezone.utc).isoformat()),
        )


def list_activities(limit: int = 20) -> list[dict[str, str | int]]:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT id, role, text, created_at FROM activities ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [
        {
            "id": row["id"],
            "role": row["role"],
            "text": row["text"],
            "time": _relative_time(row["created_at"]),
        }
        for row in rows
    ]


def seed_tasks(connection: sqlite3.Connection) -> None:
    rows = [
        ("0408", "Speed up search", "Scout", "low", "Todo"),
        ("0410", "Order search", "Builder", "low", "Todo"),
        ("0406", "Fix broken tests", "Builder", "medium", "Todo"),
        ("0403", "Cache the reports", "Builder", "low", "Todo"),
    ]
    now = datetime.now(timezone.utc).isoformat()
    connection.executemany(
        "INSERT INTO tasks (task_key, title, role, risk, lane, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [(key, title, role, risk, lane, now, now) for key, title, role, risk, lane in rows],
    )


def list_tasks() -> list[dict[str, str]]:
    with _connect() as connection:
        rows = connection.execute("SELECT task_key, title, role, risk, lane, execution_status, execution_result, execution_error FROM tasks ORDER BY updated_at DESC, task_key").fetchall()
    return [dict(row) for row in rows]


def get_task(task_key: str) -> dict[str, object] | None:
    with _connect() as connection:
        row = connection.execute("SELECT * FROM tasks WHERE task_key = ?", (task_key,)).fetchone()
    return dict(row) if row else None


@_write_locked
def advance_task(task_key: str) -> dict[str, str] | None:
    order = {"Todo": "Working", "Working": "Ready"}
    with _connect() as connection:
        row = connection.execute("SELECT task_key, title, role, risk, lane, execution_status FROM tasks WHERE task_key = ?", (task_key,)).fetchone()
        if not row:
            return None
        next_lane = order.get(row["lane"])
        if not next_lane:
            return None
        if next_lane == "Ready" and row["execution_status"] != "succeeded":
            return None
        now = datetime.now(timezone.utc).isoformat()
        connection.execute("UPDATE tasks SET lane = ?, updated_at = ?, execution_status = CASE WHEN ? = 'Working' THEN 'manual' ELSE execution_status END WHERE task_key = ?", (next_lane, now, next_lane, task_key))
        return {"task_key": row["task_key"], "title": row["title"], "role": row["role"], "risk": row["risk"], "lane": next_lane, "execution_status": "manual" if next_lane == "Working" else "pending"}


@_write_locked
def claim_task(task_key: str, allow_ready: bool = False) -> dict[str, str] | None:
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as connection:
        row = connection.execute("SELECT task_key, title, role, risk, lane, execution_status FROM tasks WHERE task_key = ?", (task_key,)).fetchone()
        allowed_lanes = {"Todo", "Working", "Ready"} if allow_ready else {"Todo", "Working"}
        if not row or row["lane"] not in allowed_lanes or row["execution_status"] == "running":
            return None
        updated = connection.execute("UPDATE tasks SET lane = 'Working', execution_status = 'running', execution_error = '', updated_at = ? WHERE task_key = ? AND lane = ? AND execution_status != 'running'", (now, task_key, row["lane"]))
        if updated.rowcount != 1:
            return None
        return {"task_key": row["task_key"], "title": row["title"], "role": row["role"], "risk": row["risk"], "lane": "Working", "execution_status": "running"}


@_write_locked
def complete_task(task_key: str, result: str, video_url: str = "") -> dict[str, str] | None:
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as connection:
        row = connection.execute("SELECT task_key, title, role, risk, lane FROM tasks WHERE task_key = ?", (task_key,)).fetchone()
        if not row:
            return None
        connection.execute("UPDATE tasks SET lane = 'Ready', execution_status = 'succeeded', execution_result = ?, execution_error = '', updated_at = ? WHERE task_key = ?", (result[:1000], now, task_key))
        proof_key = f"proof-{task_key}"
        connection.execute("INSERT OR REPLACE INTO proofs (proof_key, task_key, title, agent, status, result, video_url, created_at) VALUES (?, ?, ?, ?, 'passed', ?, ?, ?)", (proof_key, task_key, row["title"], row["role"], result[:500], video_url, now))
        return {"task_key": row["task_key"], "title": row["title"], "role": row["role"], "risk": row["risk"], "lane": "Ready", "execution_status": "succeeded", "execution_result": result[:1000]}


def get_proof(proof_key: str) -> dict[str, object] | None:
    with _connect() as connection:
        row = connection.execute("SELECT * FROM proofs WHERE proof_key = ?", (proof_key,)).fetchone()
    return dict(row) if row else None


@_write_locked
def fail_task(task_key: str, error: str) -> dict[str, str] | None:
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as connection:
        row = connection.execute("SELECT task_key, title, role, risk, lane FROM tasks WHERE task_key = ?", (task_key,)).fetchone()
        if not row:
            return None
        connection.execute("UPDATE tasks SET lane = 'Todo', execution_status = 'failed', execution_error = ?, updated_at = ? WHERE task_key = ?", (error[:1000], now, task_key))
        connection.execute("INSERT OR REPLACE INTO proofs (proof_key, task_key, title, agent, status, result, video_url, created_at) VALUES (?, ?, ?, ?, 'failed', ?, '', ?)", (f"proof-{task_key}", task_key, row["title"], row["role"], error[:500], now))
        return {"task_key": row["task_key"], "title": row["title"], "role": row["role"], "risk": row["risk"], "lane": "Todo", "execution_status": "failed", "execution_error": error[:1000]}


@_write_locked
def approve_task(task_key: str) -> dict[str, str] | None:
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as connection:
        row = connection.execute("SELECT task_key, title, role, risk, lane, execution_status FROM tasks WHERE task_key = ?", (task_key,)).fetchone()
        if not row or row["lane"] != "Ready" or row["execution_status"] != "succeeded":
            return None
        proof = connection.execute("SELECT status FROM proofs WHERE proof_key = ?", (f"proof-{task_key}",)).fetchone()
        if not proof or proof["status"] != "passed":
            return None
        settings = {item["setting_key"]: item["setting_value"] for item in connection.execute("SELECT setting_key, setting_value FROM settings").fetchall()}
        policy = settings.get("approval_policy", "sensitive_only")
        sensitive = str(row["risk"]).lower() in {"high", "critical"}
        if policy == "all" or (policy == "sensitive_only" and sensitive):
            review = connection.execute("SELECT approved FROM task_reviews WHERE task_key = ? ORDER BY created_at DESC LIMIT 1", (task_key,)).fetchone()
            if not review or not bool(review["approved"]):
                return None
        connection.execute("UPDATE tasks SET lane = 'Shipped', updated_at = ? WHERE task_key = ?", (now, task_key))
        return {"task_key": row["task_key"], "title": row["title"], "role": row["role"], "risk": row["risk"], "lane": "Shipped", "execution_status": row["execution_status"]}


@_write_locked
def create_task(title: str, role: str = "Builder", risk: str = "medium") -> dict[str, str]:
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as connection:
        last = connection.execute("SELECT task_key FROM tasks ORDER BY CAST(task_key AS INTEGER) DESC LIMIT 1").fetchone()
        task_key = str((int(last["task_key"]) if last else 400) + 1).zfill(4)
        connection.execute(
            "INSERT INTO tasks (task_key, title, role, risk, lane, created_at, updated_at) VALUES (?, ?, ?, ?, 'Todo', ?, ?)",
            (task_key, title[:120], role, risk, now, now),
        )
    return {"task_key": task_key, "title": title[:120], "role": role, "risk": risk, "lane": "Todo"}


def factory_state() -> dict[str, object]:
    tasks = list_tasks()
    lanes = []
    for lane_name in ("Todo", "Working", "Ready", "Shipped"):
        cards = [[task["title"], task["role"], task["risk"], task["task_key"], task.get("execution_status", "pending"), task.get("execution_error", "")] for task in tasks if task["lane"] == lane_name]
        lanes.append({"name": lane_name, "cards": cards})
    settings = read_settings()
    enabled = str(settings.get("worker_permission", "disabled")).lower() in {"1", "true", "yes", "on", "enabled", "granted"} or str(os.getenv("NIGHTSHIFT_LOCAL_WORKER_ENABLED", "")).lower() in {"1", "true", "yes", "on", "enabled", "granted"}
    working = sum(1 for task in tasks if task["lane"] == "Working")
    shipped = sum(1 for task in tasks if task["lane"] == "Shipped")
    return {
        "working": working,
        "waiting": sum(1 for task in tasks if task["lane"] == "Ready"),
        "approved": shipped,
        "merged": shipped,
        "cards_moved": sum(1 for task in tasks if task["execution_status"] in {"running", "succeeded"}),
        "worker_enabled": enabled,
        "subtitle": "Software factory · local worker enabled" if enabled else "Software factory · manual mode",
        "lanes": lanes,
    }


def seed_product_data(connection: sqlite3.Connection) -> None:
    now = datetime.now(timezone.utc).isoformat()
    for key, value in [("provider", "zhipu"), ("model", "glm-4-flash"), ("base_url", "https://open.bigmodel.cn/api/paas/v4/chat/completions"), ("api_key", ""), ("factory_mode", "manual"), ("approval_policy", "sensitive_only"), ("worker_status", "offline"), ("worker_permission", "disabled"), ("workspace_path", ""), ("auto_execute", "false")]:
        connection.execute("INSERT OR IGNORE INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)", (key, value, now))
    if connection.execute("SELECT COUNT(*) FROM proofs").fetchone()[0] == 0:
        connection.executemany(
            "INSERT INTO proofs (proof_key, task_key, title, agent, status, result, video_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [
                ("proof-0401", "0401", "Safari login regression", "App tester", "passed", "12 checks passed", "", now),
                ("proof-0436", "0436", "Trial email flow", "Reviewer", "pending", "Waiting for video", "", now),
                ("proof-0429", "0429", "Spreadsheet import", "Recorder", "failed", "Upload permission denied", "", now),
            ],
        )
    if connection.execute("SELECT COUNT(*) FROM repositories").fetchone()[0] == 0:
        connection.executemany(
            "INSERT INTO repositories (repo_key, name, branch, pr_status, last_commit, task_key, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [
                ("repo-home", "poteto/home", "main", "12 open", "c4f91ab", "0401", now),
                ("repo-plugins", "cursor/plugins", "night-shift", "5 open", "a62d8ce", "0436", now),
                ("repo-verification", "verification-skill", "proofs", "3 open", "b8a11f0", "0429", now),
            ],
        )
    if connection.execute("SELECT COUNT(*) FROM crew").fetchone()[0] == 0:
        connection.executemany(
            "INSERT INTO crew (agent_key, name, role, status, capability, tasks, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [
                ("atlas", "Atlas", "Lead", "offline", "拆解需求、分配任务", "0401,0436", now),
                ("scout", "Scout", "Builder", "offline", "读取代码、定位问题", "0408", now),
                ("katsu", "Katsu", "App tester", "offline", "浏览器回归、录制证据", "0401", now),
                ("pulse", "Pulse", "Reviewer", "offline", "边界审查、审批建议", "0436", now),
                ("recorder", "Recorder", "Recorder", "offline", "保存验证视频、归档", "0429", now),
            ],
        )
    if connection.execute("SELECT COUNT(*) FROM settings").fetchone()[0] == 0:
        connection.executemany(
            "INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)",
            [("provider", "zhipu", now), ("model", "glm-4-flash", now), ("base_url", "https://open.bigmodel.cn/api/paas/v4/chat/completions", now), ("api_key", "", now), ("factory_mode", "manual", now), ("approval_policy", "sensitive_only", now), ("worker_status", "offline", now), ("auto_execute", "false", now), ("onebot_config_path", "", now)],
        )


def list_table(table: str) -> list[dict[str, object]]:
    allowed = {"proofs", "repositories", "crew"}
    if table not in allowed:
        raise ValueError("unsupported table")
    order_by = "created_at DESC" if table == "proofs" else "updated_at DESC"
    with _connect() as connection:
        rows = connection.execute(f"SELECT * FROM {table} ORDER BY {order_by}").fetchall()
    return [dict(row) for row in rows]


def read_settings() -> dict[str, str]:
    with _connect() as connection:
        rows = connection.execute("SELECT setting_key, setting_value FROM settings ORDER BY setting_key").fetchall()
    return {row["setting_key"]: row["setting_value"] for row in rows}


@_write_locked
def update_settings(values: dict[str, str]) -> dict[str, str]:
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as connection:
        for key, value in values.items():
            connection.execute(
                "INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at",
                (key, value, now),
            )
    return read_settings()


@_write_locked
def save_workspace_run(task_key: str, status: str, result: dict[str, object]) -> dict[str, object]:
    now = datetime.now(timezone.utc).isoformat()
    run_key = f"run-{task_key}-{uuid.uuid4().hex[:10]}"
    test = result.get("test") if isinstance(result, dict) else {}
    test = test if isinstance(test, dict) else {}
    with _connect() as connection:
        connection.execute(
            "INSERT INTO workspace_runs (run_key, task_key, status, workspace, command, returncode, result, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                run_key,
                task_key,
                status,
                str(result.get("workspace", "")),
                str(test.get("command", "")),
                test.get("returncode"),
                json.dumps(result, ensure_ascii=False),
                now,
            ),
        )
    return {"run_key": run_key, "task_key": task_key, "status": status, "created_at": now, **result}


def list_workspace_runs(task_key: str | None = None) -> list[dict[str, object]]:
    with _connect() as connection:
        if task_key:
            rows = connection.execute("SELECT * FROM workspace_runs WHERE task_key = ? ORDER BY created_at DESC", (task_key,)).fetchall()
        else:
            rows = connection.execute("SELECT * FROM workspace_runs ORDER BY created_at DESC").fetchall()
    values: list[dict[str, object]] = []
    for row in rows:
        item = dict(row)
        try:
            item["result"] = json.loads(item["result"])
        except (TypeError, ValueError):
            pass
        values.append(item)
    return values


@_write_locked
def save_pull_request_draft(task_key: str, draft: dict[str, object]) -> dict[str, object]:
    now = datetime.now(timezone.utc).isoformat()
    draft_key = f"draft-{task_key}-{uuid.uuid4().hex[:10]}"
    with _connect() as connection:
        connection.execute(
            "INSERT INTO pull_request_drafts (draft_key, task_key, title, body, branch, base, diff, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (draft_key, task_key, str(draft.get("title", "")), str(draft.get("body", "")), str(draft.get("branch", "")), str(draft.get("base", "main")), str(draft.get("diff", "")), now),
        )
    return {"draft_key": draft_key, "task_key": task_key, "created_at": now, **draft}


def list_pull_request_drafts(task_key: str | None = None) -> list[dict[str, object]]:
    with _connect() as connection:
        if task_key:
            rows = connection.execute("SELECT * FROM pull_request_drafts WHERE task_key = ? ORDER BY created_at DESC", (task_key,)).fetchall()
        else:
            rows = connection.execute("SELECT * FROM pull_request_drafts ORDER BY created_at DESC").fetchall()
    return [dict(row) for row in rows]


@_write_locked
def save_task_review(task_key: str, review: dict[str, object]) -> dict[str, object]:
    now = datetime.now(timezone.utc).isoformat()
    review_key = f"review-{task_key}-{uuid.uuid4().hex[:10]}"
    reasons = review.get("reasons", [])
    changes = review.get("changes", [])
    with _connect() as connection:
        connection.execute(
            "INSERT INTO task_reviews (review_key, task_key, agent, mode, model, approved, recommendation, summary, reasons, changes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                review_key,
                task_key,
                "Reviewer",
                str(review.get("mode", "local")),
                str(review.get("model", "local-reviewer")),
                1 if review.get("approved") else 0,
                str(review.get("recommendation", "changes_requested")),
                str(review.get("summary", ""))[:1_000],
                json.dumps(reasons, ensure_ascii=False),
                json.dumps(changes, ensure_ascii=False),
                now,
            ),
        )
    return {"review_key": review_key, "task_key": task_key, "agent": "Reviewer", "created_at": now, **review}


def _decode_review(row: sqlite3.Row) -> dict[str, object]:
    value = dict(row)
    value["approved"] = bool(value.get("approved"))
    for key in ("reasons", "changes"):
        try:
            value[key] = json.loads(value[key])
        except (TypeError, ValueError):
            value[key] = []
    return value


def list_task_reviews(task_key: str | None = None) -> list[dict[str, object]]:
    with _connect() as connection:
        if task_key:
            rows = connection.execute("SELECT * FROM task_reviews WHERE task_key = ? ORDER BY created_at DESC", (task_key,)).fetchall()
        else:
            rows = connection.execute("SELECT * FROM task_reviews ORDER BY created_at DESC").fetchall()
    return [_decode_review(row) for row in rows]


def latest_task_review(task_key: str) -> dict[str, object] | None:
    reviews = list_task_reviews(task_key)
    return reviews[0] if reviews else None


def _relative_time(value: str) -> str:
    created = datetime.fromisoformat(value)
    seconds = max(0, int((datetime.now(timezone.utc) - created).total_seconds()))
    if seconds < 60:
        return "刚刚"
    minutes = seconds // 60
    if minutes < 60:
        return f"{minutes} 分钟前"
    return f"{minutes // 60} 小时前"
