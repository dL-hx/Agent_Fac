from pathlib import Path

from fastapi.testclient import TestClient

import backend.store as store
from backend.main import app
from backend.reviewer import local_review, parse_review

client = TestClient(app)


def test_local_reviewer_requests_changes_without_evidence() -> None:
    result = local_review({'task_key': 'x', 'execution_status': 'pending', 'execution_error': ''}, None, None)
    assert result['approved'] is False
    assert result['recommendation'] == 'changes_requested'
    assert result['changes']


def test_reviewer_parses_model_json() -> None:
    result = parse_review('```json\n{"approved": false, "summary": "needs tests", "reasons": ["missing test"], "changes": ["add a regression test"]}\n```')
    assert result['approved'] is False
    assert result['changes'] == ['add a regression test']


def test_review_endpoint_persists_recommendation(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.delenv('ZHIPUAI_API_KEY', raising=False)
    monkeypatch.delenv('QWEN_API_KEY', raising=False)
    store.DB_PATH = tmp_path / 'review.db'
    store.init_store()

    rejected = client.post('/api/tasks/0401/review')
    assert rejected.status_code == 200
    assert rejected.json()['review']['approved'] is False
    assert rejected.json()['review']['agent'] == 'Reviewer'

    store.complete_task('0401', 'browser and test evidence passed')
    approved = client.post('/api/tasks/0401/review')
    assert approved.status_code == 200
    assert approved.json()['review']['approved'] is True
    assert len(client.get('/api/tasks/0401/reviews').json()) == 2
