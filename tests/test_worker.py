from pathlib import Path
import subprocess

from fastapi.testclient import TestClient

import backend.store as store
from backend.main import app

client = TestClient(app)


def make_repo(tmp_path: Path) -> Path:
    root = tmp_path / 'repo'
    root.mkdir()
    (root / 'hello.txt').write_text('before\n', encoding='utf-8')
    subprocess.run(['git', 'init', '-q'], cwd=root, check=True)
    subprocess.run(['git', 'add', '.'], cwd=root, check=True)
    subprocess.run(['git', '-c', 'user.email=test@example.com', '-c', 'user.name=test', 'commit', '-qm', 'initial'], cwd=root, check=True)
    return root


def test_workspace_requires_explicit_permission(monkeypatch, tmp_path) -> None:
    monkeypatch.delenv('NIGHTSHIFT_LOCAL_WORKER_ENABLED', raising=False)
    monkeypatch.setenv('NIGHTSHIFT_WORKSPACE_ROOT', str(make_repo(tmp_path)))
    store.DB_PATH = tmp_path / 'disabled.db'
    store.init_store()

    response = client.post('/api/workspace/edit', json={'files': {'hello.txt': 'changed'}})

    assert response.status_code == 200
    assert response.json()['error'] == 'local_worker_disabled'


def test_workspace_edit_test_and_pr_draft(monkeypatch, tmp_path) -> None:
    monkeypatch.delenv('NIGHTSHIFT_LOCAL_WORKER_ENABLED', raising=False)
    root = make_repo(tmp_path)
    monkeypatch.setenv('NIGHTSHIFT_WORKSPACE_ROOT', str(root))
    store.DB_PATH = tmp_path / 'enabled.db'
    store.init_store()
    settings = client.put('/api/settings', json={'values': {'worker_permission': 'enabled'}})
    assert settings.status_code == 200

    edit = client.post('/api/workspace/edit', json={'files': {'hello.txt': 'changed\n'}, 'test_command': 'python -c "print(\'ok\')"'})
    assert edit.status_code == 200
    assert edit.json()['ok'] is True
    assert edit.json()['run']['test']['returncode'] == 0
    assert 'hello.txt' in edit.json()['run']['git']['diff']

    draft = client.post('/api/tasks/0408/pr-prepare', json={'title': 'Update hello', 'body': 'Review this change', 'test_command': 'python -c "print(1)"'})
    assert draft.status_code == 200
    body = draft.json()
    assert body['ok'] is True
    assert body['draft']['remote_created'] is False
    assert body['draft']['pushed'] is False
    assert body['draft']['merged'] is False
    assert body['draft']['title'] == 'Update hello'


def test_workspace_path_cannot_escape(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv('NIGHTSHIFT_LOCAL_WORKER_ENABLED', '1')
    root = make_repo(tmp_path)
    monkeypatch.setenv('NIGHTSHIFT_WORKSPACE_ROOT', str(root))
    store.DB_PATH = tmp_path / 'path.db'
    store.init_store()

    response = client.post('/api/workspace/edit', json={'files': {'../outside.txt': 'blocked'}})

    assert response.status_code == 200
    assert response.json()['error'] == 'workspace_error'
    assert not (tmp_path / 'outside.txt').exists()


def test_explicit_absolute_workspace_can_be_selected(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv('NIGHTSHIFT_LOCAL_WORKER_ENABLED', '1')
    configured = make_repo(tmp_path)
    selected_parent = tmp_path / 'selected-parent'
    selected_parent.mkdir()
    selected = make_repo(selected_parent)
    monkeypatch.setenv('NIGHTSHIFT_WORKSPACE_ROOT', str(configured))
    store.DB_PATH = tmp_path / 'absolute.db'
    store.init_store()

    response = client.post('/api/workspace/edit', json={
        'workspace': str(selected),
        'files': {'hello.txt': 'selected\n'},
        'test_command': 'python -c "print(\'ok\')"',
    })

    assert response.status_code == 200
    assert response.json()['ok'] is True
    assert (selected / 'hello.txt').read_text(encoding='utf-8') == 'selected\n'


def test_workspace_path_accepts_file_uri_and_quotes(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv('NIGHTSHIFT_LOCAL_WORKER_ENABLED', '1')
    root = make_repo(tmp_path)
    monkeypatch.setenv('NIGHTSHIFT_WORKSPACE_ROOT', str(root))
    store.DB_PATH = tmp_path / 'file-uri.db'
    store.init_store()

    response = client.post('/api/workspace/edit', json={
        'workspace': f'"file:///{str(root).replace(chr(92), "/")}"',
        'files': {'hello.txt': 'parsed\n'},
        'test_command': 'python -c "print(\'ok\')"',
    })

    assert response.status_code == 200
    assert response.json()['ok'] is True


def test_workspace_rejects_unapproved_shell_commands(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv('NIGHTSHIFT_LOCAL_WORKER_ENABLED', '1')
    monkeypatch.setenv('NIGHTSHIFT_WORKSPACE_ROOT', str(make_repo(tmp_path)))
    store.DB_PATH = tmp_path / 'command.db'
    store.init_store()

    response = client.post('/api/workspace/edit', json={'test_command': 'powershell -Command "Write-Output unsafe"'})

    assert response.status_code == 200
    assert response.json()['error'] == 'workspace_error'
