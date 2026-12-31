from fastapi.testclient import TestClient
from pathlib import Path
import subprocess

import backend.store as store
from backend.main import app
from backend.local_worker import scan_git_diff


client = TestClient(app)


def make_repo(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    root.mkdir()
    (root / "hello.txt").write_text("before\n", encoding="utf-8")
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    subprocess.run(["git", "add", "."], cwd=root, check=True)
    subprocess.run(["git", "-c", "user.email=test@example.com", "-c", "user.name=test", "commit", "-qm", "initial"], cwd=root, check=True)
    return root


def test_github_status_redacts_token(monkeypatch) -> None:
    monkeypatch.setenv("GITHUB_TOKEN", "secret-token")
    monkeypatch.setenv("GITHUB_REPOSITORY", "acme/factory")
    monkeypatch.delenv("GITHUB_API_URL", raising=False)

    response = client.get("/api/github/status")

    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is True
    assert body["token_configured"] is True
    assert body["repository"] == "acme/factory"
    assert body["base_branch"] == "main"
    assert body["api_url"] == "https://api.github.com"
    assert "secret-token" not in response.text


def test_github_token_can_be_saved_without_being_returned(monkeypatch, tmp_path) -> None:
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    monkeypatch.delenv("GITHUB_REPOSITORY", raising=False)
    store.DB_PATH = tmp_path / "github-settings.db"
    store.init_store()

    response = client.put(
        "/api/settings",
        json={"values": {"github_token": "github_pat_test_value", "github_repository": "acme/factory"}},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["github_token"] == ""
    assert body["github_token_configured"] == "true"
    assert "github_pat_test_value" not in response.text


def test_github_pr_uses_latest_draft(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv("GITHUB_TOKEN", "secret-token")
    monkeypatch.setenv("GITHUB_REPOSITORY", "acme/factory")
    store.DB_PATH = tmp_path / "github.db"
    store.init_store()
    store.save_pull_request_draft(
        "0408",
        {"title": "Draft title", "body": "Draft body", "branch": "feature/0408", "base": "main", "diff": ""},
    )

    async def fake_create_pull_request(**kwargs):
        assert kwargs["title"] == "Draft title"
        assert kwargs["body"] == "Draft body"
        assert kwargs["head"] == "feature/0408"
        assert kwargs["base"] == "main"
        return {"ok": True, "number": 7, "html_url": "https://github.com/acme/factory/pull/7"}

    monkeypatch.setattr("backend.main.github_create_pull_request", fake_create_pull_request)
    response = client.post("/api/tasks/0408/github/pr", json={})

    assert response.status_code == 200
    assert response.json()["ok"] is True
    assert response.json()["pull_request"]["number"] == 7


def test_github_pr_requires_configuration(monkeypatch, tmp_path) -> None:
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    monkeypatch.delenv("GITHUB_REPOSITORY", raising=False)
    store.DB_PATH = tmp_path / "github-not-configured.db"
    store.init_store()

    response = client.post("/api/tasks/0408/github/pr", json={"title": "A PR", "head": "feature"})

    assert response.status_code == 200
    assert response.json()["error"] == "github_not_configured"


def test_publish_is_disabled_by_default(monkeypatch, tmp_path) -> None:
    monkeypatch.delenv("GITHUB_PUBLISH_ENABLED", raising=False)
    store.DB_PATH = tmp_path / "publish-disabled.db"
    store.init_store()

    response = client.post("/api/tasks/0408/github/publish", json={"confirmation": "PUBLISH"})

    assert response.status_code == 200
    assert response.json()["error"] == "github_publish_disabled"


def test_publish_blocks_sensitive_diff_before_remote_side_effect(monkeypatch, tmp_path) -> None:
    root = make_repo(tmp_path)
    (root / ".env").write_text("GITHUB_TOKEN=ghp_123456789012345678901234\n", encoding="utf-8")
    monkeypatch.setenv("GITHUB_PUBLISH_ENABLED", "true")
    monkeypatch.setenv("GITHUB_TOKEN", "secret-token")
    monkeypatch.setenv("GITHUB_REPOSITORY", "acme/factory")
    monkeypatch.setenv("NIGHTSHIFT_WORKSPACE_ROOT", str(root))
    store.DB_PATH = tmp_path / "publish-secret.db"
    store.init_store()

    response = client.post(
        "/api/tasks/0408/github/publish",
        json={"workspace": str(root), "confirmation": "PUBLISH", "push": True, "include_all_changes": True},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["error"] == "secret_scan_failed"
    assert "sensitive_file:.env" in body["secret_findings"]
    assert "cloud_key" in scan_git_diff("+++ b/settings.py\n+API_KEY = 'sk-123456789012345678901'\n")
