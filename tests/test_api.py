from fastapi.testclient import TestClient

import backend.store as store
from backend.main import app


client = TestClient(app)


def test_health_reports_model() -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["model"] == "glm-4-flash"


def test_local_command_persists_activity(monkeypatch, tmp_path) -> None:
    monkeypatch.delenv("ZHIPUAI_API_KEY", raising=False)
    store.DB_PATH = tmp_path / "nightshift-test.db"
    store.init_store()

    response = client.post("/api/command", json={"command": "建立登录页"})

    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "local"
    assert len(body["plan"]) == 4
    assert body["activity"][0]["role"] == "Lead"
    state = client.get("/api/factory/state").json()
    assert any(card[0].startswith("实现：") for lane in state["lanes"] for card in lane["cards"])


def test_product_catalogs_and_provider_validation() -> None:
    assert client.get("/api/proofs").status_code == 200
    assert client.get("/api/repositories").status_code == 200
    assert client.get("/api/crew").status_code == 200
    assert client.get("/api/settings").json()["model"]
    response = client.post("/api/providers/test", json={"provider": "qwen", "model": "qwen-plus", "api_key": ""})
    assert response.status_code == 200
    assert response.json()["ok"] is False


def test_execution_stays_failed_without_provider(monkeypatch, tmp_path) -> None:
    monkeypatch.delenv("ZHIPUAI_API_KEY", raising=False)
    monkeypatch.delenv("QWEN_API_KEY", raising=False)
    store.DB_PATH = tmp_path / "execution-test.db"
    store.init_store()

    response = client.post("/api/tasks/0408/execute")

    assert response.status_code == 200
    assert response.json()["ok"] is False
    assert any(card[3] == "0408" for lane in response.json()["state"]["lanes"] for card in lane["cards"])


def test_settings_redacts_api_key_and_ready_cannot_bypass_review(tmp_path) -> None:
    store.DB_PATH = tmp_path / "security-test.db"
    store.init_store()
    store.update_settings({"api_key": "secret-value", "approval_policy": "all"})

    settings = client.get("/api/settings").json()
    assert settings["api_key"] == ""
    assert settings["api_key_configured"] == "true"

    task = store.create_task("Review gate fixture", "Builder", "high")
    response = client.post(f"/api/tasks/{task['task_key']}/approve")
    assert response.json()["ok"] is False
    assert any(card[3] == task["task_key"] and card[4] != "Shipped" for lane in response.json()["state"]["lanes"] for card in lane["cards"])


def test_write_routes_require_token_when_configured(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv("NIGHTSHIFT_API_TOKEN", "expected-token")
    monkeypatch.delenv("ZHIPUAI_API_KEY", raising=False)
    monkeypatch.delenv("QWEN_API_KEY", raising=False)
    store.DB_PATH = tmp_path / "auth.db"
    store.init_store()
    denied = client.post("/api/command", json={"command": "blocked"})
    allowed = client.post("/api/command", headers={"Authorization": "Bearer expected-token"}, json={"command": "allowed"})
    assert denied.status_code == 401
    assert allowed.status_code == 200
