import asyncio
import subprocess
from pathlib import Path

import backend.store as store
from backend.auto_execution import generated_files
from backend.main import _auto_execute_tasks


def make_repo(tmp_path: Path) -> Path:
    root = tmp_path / "workspace"
    root.mkdir()
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    subprocess.run(["git", "-c", "user.email=test@example.com", "-c", "user.name=test", "commit", "--allow-empty", "-qm", "initial"], cwd=root, check=True)
    return root


def test_auto_execution_writes_selected_workspace_and_ships(monkeypatch, tmp_path) -> None:
    root = make_repo(tmp_path)
    monkeypatch.setenv("NIGHTSHIFT_WORKSPACE_ROOT", str(root))
    store.DB_PATH = tmp_path / "auto.db"
    store.init_store()
    store.update_settings({"worker_permission": "enabled", "workspace_path": str(root)})
    task = store.create_task("Build hello world", "Builder", "medium")

    asyncio.run(_auto_execute_tasks([task], "write a hello world html page", store.read_settings()))

    generated = root / ".nightshift" / "generated" / "write-a-hello-world-html-page" / f"task-{task['task_key']}.md"
    assert generated.exists()
    assert "hello world" in generated.read_text(encoding="utf-8").lower()
    assert store.get_task(task["task_key"])["lane"] == "Shipped"


def test_hello_html_generator_creates_real_html() -> None:
    task = {"task_key": "9999", "title": "Implement hello world", "role": "Builder", "risk": "low"}
    files = generated_files("write a hello world html page", task, 1)
    html = files[".nightshift/generated/write-a-hello-world-html-page/index.html"]
    assert "<!doctype html>" in html.lower()
    assert "hello, world" in html.lower()
