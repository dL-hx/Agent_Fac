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
