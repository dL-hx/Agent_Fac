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
            """
        )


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


def _relative_time(value: str) -> str:
    created = datetime.fromisoformat(value)
    seconds = max(0, int((datetime.now(timezone.utc) - created).total_seconds()))
    if seconds < 60:
        return "刚刚"
    minutes = seconds // 60
    if minutes < 60:
        return f"{minutes} 分钟前"
    return f"{minutes // 60} 小时前"
