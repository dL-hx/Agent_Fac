import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


DB_PATH = Path(os.getenv("NIGHTSHIFT_DB_PATH", "data/nightshift.db"))


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def init_store() -> None:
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
            """
        )
        count = connection.execute("SELECT COUNT(*) FROM tasks").fetchone()[0]
        if count == 0:
            seed_tasks(connection)


def add_directive(command: str, mode: str) -> None:
    with _connect() as connection:
        connection.execute(
            "INSERT INTO directives (command, mode, created_at) VALUES (?, ?, ?)",
            (command, mode, datetime.now(timezone.utc).isoformat()),
        )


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
        ("0406", "Fix broken tests", "Builder", "medium", "Working"),
        ("0403", "Cache the reports", "Builder", "low", "Working"),
        ("0401", "Fix login on Safari", "App tester", "high", "Ready"),
        ("0436", "Trial ends email", "Reviewer", "medium", "Ready"),
        ("0429", "Import from a sheet", "Recorder", "low", "Shipped"),
        ("0432", "Weekly usage email", "Builder", "low", "Shipped"),
    ]
    now = datetime.now(timezone.utc).isoformat()
    connection.executemany(
        "INSERT INTO tasks (task_key, title, role, risk, lane, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [(key, title, role, risk, lane, now, now) for key, title, role, risk, lane in rows],
    )


def list_tasks() -> list[dict[str, str]]:
    with _connect() as connection:
        rows = connection.execute("SELECT task_key, title, role, risk, lane FROM tasks ORDER BY updated_at DESC, task_key").fetchall()
    return [dict(row) for row in rows]


def advance_task(task_key: str) -> dict[str, str] | None:
    order = {"Todo": "Working", "Working": "Ready", "Ready": "Shipped", "Shipped": "Shipped"}
    with _connect() as connection:
        row = connection.execute("SELECT task_key, title, role, risk, lane FROM tasks WHERE task_key = ?", (task_key,)).fetchone()
        if not row:
            return None
        next_lane = order[row["lane"]]
        now = datetime.now(timezone.utc).isoformat()
        connection.execute("UPDATE tasks SET lane = ?, updated_at = ? WHERE task_key = ?", (next_lane, now, task_key))
        return {"task_key": row["task_key"], "title": row["title"], "role": row["role"], "risk": row["risk"], "lane": next_lane}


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
        cards = [[task["title"], task["role"], task["risk"], task["task_key"]] for task in tasks if task["lane"] == lane_name]
        lanes.append({"name": lane_name, "cards": cards})
    return {
        "working": sum(1 for task in tasks if task["lane"] == "Working"),
        "waiting": sum(1 for task in tasks if task["lane"] == "Ready"),
        "approved": sum(1 for task in tasks if task["lane"] == "Shipped"),
        "merged": sum(1 for task in tasks if task["lane"] == "Shipped"),
        "subtitle": "Software factory · 3 sources · 16 AI employees",
        "lanes": lanes,
    }


def _relative_time(value: str) -> str:
    created = datetime.fromisoformat(value)
    seconds = max(0, int((datetime.now(timezone.utc) - created).total_seconds()))
    if seconds < 60:
        return "刚刚"
    minutes = seconds // 60
    if minutes < 60:
        return f"{minutes} 分钟前"
    return f"{minutes // 60} 小时前"
