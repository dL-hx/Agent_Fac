import os
import json
import logging
import re
import ipaddress
import time
import uuid
import asyncio
from urllib.parse import urlparse
from typing import Any

import httpx
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from .github import GitHubAPIError, GitHubConfigurationError, authorization_url as github_authorization_url, complete_oauth as github_complete_oauth, create_pull_request as github_create_pull_request, create_repository as github_create_repository, github_status as github_public_status, test_connection as github_test_connection
from .auto_execution import automatic_execution_enabled, default_test_command, generated_files, normalise_file_plan, selected_workspace
from .local_worker import LocalWorkerDisabled, WorkspacePathError, add_git_remote, git_publish_snapshot, local_worker_enabled, prepare_pull_request, push_workspace_branch, run_workspace, workspace_root
from .reviewer import review_task
from .store import add_activity, add_directive, advance_task, approve_task, claim_task, complete_task, create_task, factory_state, fail_task, get_proof, get_task, init_store, list_activities, list_pull_request_drafts, list_task_reviews, list_table, list_tasks, list_workspace_runs, read_settings, save_pull_request_draft, save_task_review, save_workspace_run, update_settings

load_dotenv()
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("nightshift.factory")


async def run_browser_check(task_key: str, title: str, steps: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Load the optional Playwright worker only for browser verification."""
    from .browser_worker import run_browser_check as _run_browser_check

    return await _run_browser_check(task_key, title, steps)


def provider_base_url(provider: str) -> str:
    return {
        "zhipu": "https://open.bigmodel.cn/api/paas/v4/chat/completions",
        "qwen": "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
        "custom": "",
    }.get(provider, "")

app = FastAPI(title="Nightshift Factory API", version="1.0.0")
# FastAPI 0.165 removed the application-level ``add_event_handler`` helper.
# Register the synchronous store initializer on the router for newer releases
# while retaining compatibility with older FastAPI versions used by deployers.
if hasattr(app, "add_event_handler"):
    app.add_event_handler("startup", init_store)
else:
    app.router.on_startup.append(init_store)
configured_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in configured_origins if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_observability(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        logger.exception(json.dumps({"event": "request_failed", "request_id": request_id, "method": request.method, "path": request.url.path}, ensure_ascii=False))
        raise
    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    response.headers["X-Request-ID"] = request_id
    logger.info(json.dumps({"event": "request_complete", "request_id": request_id, "method": request.method, "path": request.url.path, "status_code": response.status_code, "duration_ms": duration_ms}, ensure_ascii=False))
    return response


def _require_write_access(authorization: str | None = None, x_api_key: str | None = None) -> None:
    """Require a deployment token when one is configured."""
    expected = os.getenv("NIGHTSHIFT_API_TOKEN", "").strip()
    if not expected:
        return
    supplied = (authorization or "").removeprefix("Bearer ").strip() or (x_api_key or "").strip()
    if supplied != expected:
        raise HTTPException(status_code=401, detail="authentication required")


def _write_dependency(authorization: str | None = Header(default=None), x_api_key: str | None = Header(default=None)) -> None:
    _require_write_access(authorization, x_api_key)


def _public_settings() -> dict[str, str]:
    values = read_settings()
    values["api_key_configured"] = "true" if values.get("api_key") else "false"
    values["api_key"] = ""
    values["github_token_configured"] = "true" if values.get("github_token") or os.getenv("GITHUB_TOKEN") or os.getenv("GH_TOKEN") else "false"
    values["github_token"] = ""
    return values


def _validate_provider_url(provider: str, url: str | None) -> str:
    expected = provider_base_url(provider)
    target = (url or expected).strip()
    if provider not in {"zhipu", "qwen", "custom"}:
        raise HTTPException(status_code=400, detail="unsupported provider")
    if not target:
        raise HTTPException(status_code=400, detail="custom provider requires base_url")
    parsed = urlparse(target)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise HTTPException(status_code=400, detail="provider base_url must be an HTTP(S) URL")
    hostname = parsed.hostname.lower()
    try:
        address = ipaddress.ip_address(hostname)
        private = address.is_private or address.is_loopback or address.is_link_local
    except ValueError:
        private = hostname in {"localhost", "localhost.localdomain"} or hostname.endswith(".local")
    if private and os.getenv("ALLOW_PRIVATE_PROVIDER", "").lower() not in {"1", "true", "yes"}:
        raise HTTPException(status_code=400, detail="private provider hosts require explicit opt-in")
    return target


class CommandRequest(BaseModel):
    command: str = Field(min_length=1, max_length=2000)
    context: dict[str, Any] = Field(default_factory=dict)


class PlanItem(BaseModel):
    title: str
    role: str
    risk: str = "medium"
    acceptance: str


class ActivityItem(BaseModel):
    id: int
    role: str
    text: str
    time: str


class CommandResponse(BaseModel):
    ok: bool
    mode: str
    model: str = "glm-4-flash"
    message: str | None = None
    plan: list[PlanItem]
    activity: list[ActivityItem]
    state: dict[str, Any] | None = None
    auto_started: bool = False
    workspace: str | None = None


class FactoryState(BaseModel):
    working: int
    waiting: int
    approved: int
    merged: int
    subtitle: str
    lanes: list[dict[str, Any]]
    cards_moved: int = 0
    worker_enabled: bool = False


class SettingsUpdate(BaseModel):
    values: dict[str, str]


class ProviderTestRequest(BaseModel):
    provider: str
    model: str
    base_url: str | None = None
    api_key: str


class BrowserStep(BaseModel):
    action: str
    selector: str | None = None
    value: str | None = None
    key: str | None = None
    url: str | None = None
    text: str | None = None
    path: str | None = None
    milliseconds: int | None = None
    timeout: int | None = None
    full_page: bool | None = None


class BrowserExecuteRequest(BaseModel):
    steps: list[BrowserStep] = Field(default_factory=list, max_length=30)


class WorkspaceFile(BaseModel):
    path: str = Field(min_length=1, max_length=500)
    content: str = Field(max_length=2_000_000)


class WorkspaceRunRequest(BaseModel):
    files: dict[str, str] | list[WorkspaceFile] = Field(default_factory=dict)
    test_command: str | None = Field(default=None, max_length=2_000)
    workspace: str | None = Field(default=None, max_length=1_000)
    timeout_seconds: int = Field(default=120, ge=1, le=600)


class PullRequestPrepareRequest(WorkspaceRunRequest):
    title: str | None = Field(default=None, max_length=200)
    body: str | None = Field(default=None, max_length=10_000)


class GitHubPullRequestRequest(BaseModel):
    title: str | None = Field(default=None, max_length=256)
    body: str | None = Field(default=None, max_length=65_536)
    head: str | None = Field(default=None, max_length=255)
    base: str | None = Field(default=None, max_length=255)
    draft: bool = False
    maintainer_can_modify: bool = True


class GitHubPublishRequest(BaseModel):
    workspace: str | None = Field(default=None, max_length=1_000)
    repository: str | None = Field(default=None, max_length=255)
    remote: str = Field(default="origin", min_length=1, max_length=64)
    head: str | None = Field(default=None, max_length=255)
    base: str | None = Field(default=None, max_length=255)
    title: str | None = Field(default=None, max_length=256)
    body: str | None = Field(default=None, max_length=65_536)
    commit_message: str | None = Field(default=None, max_length=200)
    paths: list[str] = Field(default_factory=list, max_length=200)
    include_all_changes: bool = False
    commit_changes: bool = True
    push: bool = False
    create_repository: bool = False
    repository_private: bool = True
    create_pr: bool = False
    draft: bool = False
    maintainer_can_modify: bool = True
    confirmation: str | None = Field(default=None, max_length=32)


@app.get("/api/health")
async def health() -> dict[str, str]:
    settings = read_settings()
    return {"status": "ok", "provider": settings.get("provider", "zhipu"), "model": settings.get("model", "glm-4-flash")}


@app.get("/api/activity", response_model=list[ActivityItem])
async def activity() -> list[ActivityItem]:
    return [ActivityItem(**item) for item in list_activities()]


@app.get("/api/factory/state", response_model=FactoryState)
async def factory() -> FactoryState:
    return FactoryState(**factory_state())


@app.get("/api/proofs")
async def proofs() -> list[dict[str, object]]:
    return list_table("proofs")


@app.get("/api/proofs/{proof_key}/video")
async def proof_video(proof_key: str) -> FileResponse:
    proof = get_proof(proof_key)
    if not proof or not proof.get("video_url") or not os.path.exists(str(proof["video_url"])):
        return JSONResponse(status_code=404, content={"message": "Proof video not found"})
    path = str(proof["video_url"])
    media_type = "image/png" if path.lower().endswith(".png") else "video/webm"
    filename = f"{proof_key}.png" if media_type == "image/png" else f"{proof_key}.webm"
    return FileResponse(path=path, media_type=media_type, filename=filename)


@app.get("/api/repositories")
async def repositories() -> list[dict[str, object]]:
    return list_table("repositories")


@app.get("/api/crew")
async def crew() -> list[dict[str, object]]:
    return list_table("crew")


@app.get("/api/settings")
async def settings() -> dict[str, str]:
    return _public_settings()


@app.put("/api/settings", dependencies=[Depends(_write_dependency)])
async def save_settings(payload: SettingsUpdate) -> dict[str, str]:
    _require_write_access()
    values = {key: value for key, value in payload.values.items() if key in {"provider", "model", "base_url", "api_key", "factory_mode", "approval_policy", "worker_permission", "workspace_path", "github_token", "github_repository", "auto_execute"}}
    if values.get("provider") and values["provider"] not in {"zhipu", "qwen", "custom"}:
        raise HTTPException(status_code=400, detail="unsupported provider")
    if values.get("approval_policy") and values["approval_policy"] not in {"sensitive_only", "all"}:
        raise HTTPException(status_code=400, detail="unsupported approval policy")
    if values.get("worker_permission") and values["worker_permission"] not in {"enabled", "disabled"}:
        raise HTTPException(status_code=400, detail="unsupported worker permission")
    if "workspace_path" in values:
        try:
            workspace_root(values["workspace_path"] or None)
        except WorkspacePathError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    add_activity("System", "设置已更新")
    update_settings(values)
    return _public_settings()


@app.get("/api/worker/status")
async def worker_status() -> dict[str, object]:
    settings = read_settings()
    enabled = str(os.getenv("NIGHTSHIFT_LOCAL_WORKER_ENABLED", "")).lower() in {"1", "true", "yes", "on", "enabled", "granted"} or settings.get("worker_permission", "").lower() in {"1", "true", "yes", "on", "enabled", "granted"}
    try:
        root_path = workspace_root()
        selected_path = workspace_root(settings.get("workspace_path") or None)
        root, selected = str(root_path), str(selected_path)
        workspace_ok = True
    except WorkspacePathError:
        root, selected, workspace_ok = "", "", False
    capabilities = ["browser_steps", "file_edits", "test_commands", "git_diff", "pr_draft"]
    try:
        if github_public_status().get("configured"):
            capabilities.append("github_pull_request")
    except ValueError:
        pass
    return {"enabled": enabled, "workspace": selected, "workspace_root": root, "workspace_ok": workspace_ok, "capabilities": capabilities}


@app.get("/api/workspaces")
async def workspaces() -> dict[str, object]:
    """List selectable folders below the configured workspace root."""
    try:
        root = workspace_root()
    except WorkspacePathError as exc:
        return {"root": "", "selected": "", "folders": [], "error": str(exc)}
    folders = [{"path": str(root), "relative": ".", "name": root.name}]
    ignored = {".git", ".venv", "node_modules", "__pycache__", ".pytest_cache"}
    for child in sorted(root.iterdir(), key=lambda item: item.name.lower()):
        if child.is_dir() and child.name not in ignored:
            folders.append({"path": str(child), "relative": child.relative_to(root).as_posix(), "name": child.name})
    try:
        selected = workspace_root(read_settings().get("workspace_path") or None)
    except WorkspacePathError as exc:
        return {"root": str(root), "selected": "", "folders": folders, "error": str(exc)}
    return {"root": str(root), "selected": str(selected), "folders": folders}


@app.get("/api/github/status")
async def github_status() -> dict[str, object]:
    return github_public_status()


@app.post("/api/github/test", dependencies=[Depends(_write_dependency)])
async def github_test() -> dict[str, object]:
    return await github_test_connection()


@app.get("/api/github/authorize")
async def github_authorize() -> dict[str, object]:
    return github_authorization_url()


@app.get("/api/github/oauth/callback", response_model=None)
async def github_oauth_callback(code: str = "", state: str = "") -> dict[str, object] | RedirectResponse:
    try:
        result = await github_complete_oauth(code, state)
        redirect_url = os.getenv("GITHUB_OAUTH_SUCCESS_URL", "http://127.0.0.1:5173/settings").strip()
        if redirect_url:
            separator = "&" if "?" in redirect_url else "?"
            return RedirectResponse(url=f"{redirect_url}{separator}github=connected", status_code=303)
        return result
    except GitHubConfigurationError as exc:
        return {"ok": False, "error": "github_oauth_config", "message": str(exc)}
    except GitHubAPIError as exc:
        return {"ok": False, "error": "github_api_error", "status_code": exc.status_code, "message": str(exc)}


@app.get("/api/workspace/runs")
async def workspace_runs(task_key: str | None = None) -> list[dict[str, object]]:
    return list_workspace_runs(task_key)


@app.get("/api/pull-request-drafts")
async def pull_request_drafts(task_key: str | None = None) -> list[dict[str, object]]:
    return list_pull_request_drafts(task_key)


@app.get("/api/reviews")
async def reviews(task_key: str | None = None) -> list[dict[str, object]]:
    return list_task_reviews(task_key)


@app.post("/api/providers/test", dependencies=[Depends(_write_dependency)])
async def test_provider(payload: ProviderTestRequest) -> dict[str, object]:
    if not payload.api_key:
        return {"ok": False, "message": "请填写 API Key"}
    url = _validate_provider_url(payload.provider, payload.base_url)
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(url, headers={"Authorization": f"Bearer {payload.api_key}"}, json={"model": payload.model, "temperature": 0, "messages": [{"role": "user", "content": "Reply with OK"}]})
            response.raise_for_status()
        return {"ok": True, "provider": payload.provider, "model": payload.model}
    except httpx.HTTPError as exc:
        return {"ok": False, "message": f"连接失败：{type(exc).__name__}"}


@app.post("/api/tasks/{task_key}/advance", dependencies=[Depends(_write_dependency)])
async def advance(task_key: str) -> dict[str, Any]:
    task = advance_task(task_key)
    if not task:
        return {"ok": False, "message": "任务不存在"}
    add_activity(task["role"], f"{task['title']} 已进入 {task['lane']}")
    return {"ok": True, "task": task, "state": factory_state(), "activity": list_activities()}


@app.post("/api/tasks/{task_key}/execute", dependencies=[Depends(_write_dependency)])
async def execute(task_key: str) -> dict[str, Any]:
    settings = read_settings()
    provider = settings.get("provider") or os.getenv("MODEL_PROVIDER", "zhipu")
    api_key = settings.get("api_key") or (os.getenv("ZHIPUAI_API_KEY") if provider == "zhipu" else os.getenv("QWEN_API_KEY") if provider == "qwen" else os.getenv("OPENAI_API_KEY"))
    if not api_key:
        task = fail_task(task_key, "未配置模型 API Key")
        if task:
            add_activity("Gatekeeper", f"{task['title']} 执行失败：未配置模型 Key")
        return {"ok": False, "message": "未配置模型 API Key", "state": factory_state(), "activity": list_activities()}
    task = claim_task(task_key)
    if not task:
        return {"ok": False, "message": "任务不在可执行阶段", "state": factory_state(), "activity": list_activities()}
    url = _validate_provider_url(provider, settings.get("base_url"))
    model = settings.get("model") or "glm-4-flash"
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(url, headers={"Authorization": f"Bearer {api_key}"}, json={"model": model, "temperature": 0.1, "messages": [{"role": "system", "content": "你是 OpenBOT 工厂执行 Agent。返回简短的执行结果和验证摘要，不要声称未执行的操作已经完成。"}, {"role": "user", "content": f"执行任务：{task['title']}。角色：{task['role']}。请给出实际可验证的执行计划和当前结果。"}]})
            response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        completed = complete_task(task_key, content)
        add_activity(task["role"], f"{task['title']} 执行完成，等待审批")
        return {"ok": True, "provider": provider, "model": model, "task": completed, "state": factory_state(), "activity": list_activities()}
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
        failed = fail_task(task_key, type(exc).__name__)
        add_activity("Gatekeeper", f"{task['title']} 执行失败")
        return {"ok": False, "message": f"执行失败：{type(exc).__name__}", "task": failed, "state": factory_state(), "activity": list_activities()}


@app.post("/api/tasks/{task_key}/approve", dependencies=[Depends(_write_dependency)])
async def approve(task_key: str) -> dict[str, Any]:
    task = approve_task(task_key)
    if not task:
        return {"ok": False, "message": "任务未完成验证，不能发货", "state": factory_state(), "activity": list_activities()}
    add_activity("Lead", f"{task['title']} 已审批并发货")
    return {"ok": True, "task": task, "state": factory_state(), "activity": list_activities()}


@app.get("/api/tasks/{task_key}/reviews")
async def task_reviews(task_key: str) -> list[dict[str, object]]:
    return list_task_reviews(task_key)


@app.post("/api/tasks/{task_key}/review", dependencies=[Depends(_write_dependency)])
async def review(task_key: str) -> dict[str, Any]:
    task = get_task(task_key)
    if not task:
        return {"ok": False, "message": "任务不存在", "state": factory_state(), "activity": list_activities()}
    proof = get_proof(f"proof-{task_key}")
    runs = list_workspace_runs(task_key)
    settings = read_settings()
    result = await review_task(task, proof, runs[0] if runs else None, settings)
    saved = save_task_review(task_key, result)
    status_text = "建议通过" if result["approved"] else "建议不通过"
    add_activity("Reviewer", f"{task['title']} 审核{status_text}")
    return {"ok": True, "review": saved, "state": factory_state(), "activity": list_activities()}


@app.post("/api/tasks/{task_key}/browser-execute", dependencies=[Depends(_write_dependency)])
async def browser_execute(task_key: str, payload: BrowserExecuteRequest | None = None) -> dict[str, Any]:
    task = claim_task(task_key, allow_ready=True)
    if not task:
        return {"ok": False, "message": "任务不在可验证阶段", "state": factory_state(), "activity": list_activities()}
    try:
        steps = [step.model_dump(exclude_none=True) for step in (payload.steps if payload else [])]
        result = await run_browser_check(task_key, task["title"], steps or None)
        completed = complete_task(task_key, result["summary"], result.get("video_path", ""))
        add_activity("App tester", f"{task['title']} 浏览器验证完成")
        return {"ok": True, "task": completed, "state": factory_state(), "activity": list_activities()}
    except Exception as exc:
        failed = fail_task(task_key, f"浏览器验证失败：{type(exc).__name__}")
        add_activity("App tester", f"{task['title']} 浏览器验证失败")
        return {"ok": False, "message": str(exc), "task": failed, "state": factory_state(), "activity": list_activities()}


def _workspace_payload(payload: WorkspaceRunRequest) -> dict[str, object]:
    files = payload.files
    if isinstance(files, list):
        files = [item.model_dump() for item in files]
    settings = read_settings()
    requested_workspace = payload.workspace or settings.get("workspace_path") or None
    return {"files": files, "test_command": payload.test_command, "requested_workspace": requested_workspace, "timeout_seconds": payload.timeout_seconds, "settings": settings}


@app.post("/api/workspace/edit", dependencies=[Depends(_write_dependency)])
async def workspace_edit(payload: WorkspaceRunRequest) -> dict[str, Any]:
    """Edit local files and inspect the diff without changing task state."""
    try:
        result = await asyncio.to_thread(run_workspace, **_workspace_payload(payload))
        saved = save_workspace_run("workspace", "succeeded" if result.passed else "failed", result.as_dict())
        add_activity("Builder", f"本地工作区已编辑 {len(result.edited_files)} 个文件")
        return {"ok": result.passed, "run": saved}
    except LocalWorkerDisabled as exc:
        return {"ok": False, "error": "local_worker_disabled", "message": str(exc)}
    except (WorkspacePathError, ValueError, OSError) as exc:
        return {"ok": False, "error": "workspace_error", "message": str(exc)}


@app.post("/api/tasks/{task_key}/workspace-execute", dependencies=[Depends(_write_dependency)])
async def workspace_execute(task_key: str, payload: WorkspaceRunRequest | None = None) -> dict[str, Any]:
    """Apply edits, run tests, and create a proof. No GitHub side effect occurs."""
    task = claim_task(task_key)
    if not task:
        return {"ok": False, "message": "任务不在可执行阶段", "state": factory_state(), "activity": list_activities()}
    try:
        result = await asyncio.to_thread(run_workspace, **_workspace_payload(payload or WorkspaceRunRequest()))
        saved = save_workspace_run(task_key, "succeeded" if result.passed else "failed", result.as_dict())
        if result.passed:
            completed = complete_task(task_key, f"Local worker completed {len(result.edited_files)} file edits; test return code {result.test_returncode}", "")
            add_activity(task["role"], f"{task['title']} 已完成本地编辑与测试")
            return {"ok": True, "task": completed, "run": saved, "state": factory_state(), "activity": list_activities()}
        failed = fail_task(task_key, f"测试命令失败：return code {result.test_returncode}")
        add_activity("App tester", f"{task['title']} 本地测试失败")
        return {"ok": False, "task": failed, "run": saved, "state": factory_state(), "activity": list_activities()}
    except LocalWorkerDisabled as exc:
        failed = fail_task(task_key, str(exc))
        return {"ok": False, "error": "local_worker_disabled", "message": str(exc), "task": failed, "state": factory_state(), "activity": list_activities()}
    except (WorkspacePathError, ValueError, OSError) as exc:
        failed = fail_task(task_key, str(exc))
        return {"ok": False, "error": "workspace_error", "message": str(exc), "task": failed, "state": factory_state(), "activity": list_activities()}


@app.post("/api/tasks/{task_key}/local-execute", dependencies=[Depends(_write_dependency)])
async def local_execute(task_key: str, payload: WorkspaceRunRequest | None = None) -> dict[str, Any]:
    """Compatibility alias for the explicit local workspace runner."""
    return await workspace_execute(task_key, payload)


@app.post("/api/tasks/{task_key}/pr-prepare", dependencies=[Depends(_write_dependency)])
async def pr_prepare(task_key: str, payload: PullRequestPrepareRequest) -> dict[str, Any]:
    """Prepare a reviewable PR draft. This never pushes, opens, or merges a PR."""
    task = get_task(task_key)
    if not task:
        return {"ok": False, "error": "task_not_found", "message": "任务不存在", "state": factory_state(), "activity": list_activities()}
    try:
        result = await asyncio.to_thread(run_workspace, **_workspace_payload(payload))
        run = save_workspace_run(task_key, "succeeded" if result.passed else "failed", result.as_dict())
        if not result.passed:
            return {"ok": False, "error": "tests_failed", "run": run, "message": "测试未通过，未生成 PR 草稿", "state": factory_state(), "activity": list_activities()}
        draft = save_pull_request_draft(task_key, prepare_pull_request(result, payload.title, payload.body))
        add_activity("Recorder", f"{task_key} 已生成 PR 草稿（未推送）")
        return {"ok": result.passed, "run": run, "draft": draft, "state": factory_state(), "activity": list_activities()}
    except LocalWorkerDisabled as exc:
        return {"ok": False, "error": "local_worker_disabled", "message": str(exc)}
    except (WorkspacePathError, ValueError, OSError) as exc:
        return {"ok": False, "error": "workspace_error", "message": str(exc)}


@app.post("/api/tasks/{task_key}/prepare-pr", dependencies=[Depends(_write_dependency)])
async def prepare_pr(task_key: str, payload: PullRequestPrepareRequest) -> dict[str, Any]:
    """Compatibility alias for local PR draft preparation."""
    return await pr_prepare(task_key, payload)


@app.post("/api/tasks/{task_key}/github/pr", dependencies=[Depends(_write_dependency)])
async def github_pr(task_key: str, payload: GitHubPullRequestRequest) -> dict[str, Any]:
    """Create a GitHub PR from a previously pushed branch.

    This is the only route that creates a remote GitHub resource. It never
    pushes local files and requires an explicit configured GitHub token.
    """
    task = get_task(task_key)
    if not task:
        return {"ok": False, "error": "task_not_found", "message": "Task not found."}
    status = github_public_status()
    if not status.get("configured"):
        return {"ok": False, "error": "github_not_configured", "message": "Set GITHUB_TOKEN and GITHUB_REPOSITORY first."}
    drafts = list_pull_request_drafts(task_key)
    latest = drafts[0] if drafts else {}
    title = (payload.title or str(latest.get("title", ""))).strip()
    body = (payload.body if payload.body is not None else str(latest.get("body", ""))).strip()
    head = (payload.head or str(latest.get("branch", ""))).strip()
    base = (payload.base or str(latest.get("base", "")) or str(status.get("base_branch", "main"))).strip()
    if not title or not head or not base:
        return {"ok": False, "error": "invalid_pull_request", "message": "Create a PR draft first or provide title, head, and base."}
    try:
        result = await github_create_pull_request(
            title=title,
            body=body,
            head=head,
            base=base,
            repository=str(status.get("repository", "")),
            draft=payload.draft,
            maintainer_can_modify=payload.maintainer_can_modify,
        )
    except GitHubConfigurationError as exc:
        return {"ok": False, "error": "invalid_github_config", "message": str(exc)}
    except GitHubAPIError as exc:
        return {"ok": False, "error": "github_api_error", "status_code": exc.status_code, "message": str(exc)}
    add_activity("Gatekeeper", f"{task['title']} GitHub PR #{result.get('number')} 已创建")
    return {"ok": True, "task_key": task_key, "pull_request": result, "activity": list_activities()}


def _truthy_environment(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on", "enabled"}


def _remote_repository(remote: str) -> str:
    value = str(remote or "").strip()
    if value.startswith("git@") and ":" in value:
        path = value.split(":", 1)[1]
    else:
        path = urlparse(value).path
    path = path.strip("/").removesuffix(".git")
    pieces = path.split("/")
    return "/".join(pieces[-2:]) if len(pieces) >= 2 else ""


def _github_clone_url(api_url: str, repository: str) -> str:
    parsed = urlparse(api_url)
    host = parsed.hostname or "github.com"
    if host.lower() == "api.github.com":
        host = "github.com"
    return f"https://{host}/{repository}.git"


@app.post("/api/tasks/{task_key}/github/publish", dependencies=[Depends(_write_dependency)])
async def github_publish(task_key: str, payload: GitHubPublishRequest) -> dict[str, Any]:
    """Optionally commit, push, create a repository, and open a GitHub PR.

    Publishing is disabled by default. Every request must opt in through the
    environment and send the literal ``PUBLISH`` confirmation. Secret-like
    additions and mismatched Git remotes stop the operation before any remote
    side effect.
    """
    if not _truthy_environment("GITHUB_PUBLISH_ENABLED"):
        return {"ok": False, "error": "github_publish_disabled", "message": "Set GITHUB_PUBLISH_ENABLED=true to enable publishing."}
    if payload.confirmation != "PUBLISH":
        return {"ok": False, "error": "confirmation_required", "message": "Send confirmation=PUBLISH to publish."}
    task = get_task(task_key)
    if not task:
        return {"ok": False, "error": "task_not_found", "message": "Task not found."}
    status = github_public_status()
    if not status.get("token_configured") or not status.get("api_url"):
        return {"ok": False, "error": "github_not_configured", "message": "Set GITHUB_TOKEN and GITHUB_API_URL first."}
    repository = (payload.repository or str(status.get("repository", ""))).strip().strip("/")
    configured_repository = str(status.get("repository", "")).strip()
    if not repository or not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository):
        return {"ok": False, "error": "invalid_repository", "message": "repository must use owner/name format."}
    if configured_repository and configured_repository.lower() != repository.lower():
        return {"ok": False, "error": "repository_mismatch", "message": "repository must match GITHUB_REPOSITORY."}
    try:
        root = workspace_root(payload.workspace)
        snapshot = git_publish_snapshot(root)
    except (WorkspacePathError, ValueError, OSError) as exc:
        return {"ok": False, "error": "workspace_error", "message": str(exc)}
    findings = [str(item) for item in snapshot.get("secret_findings", [])]
    safe_snapshot = {key: value for key, value in snapshot.items() if key not in {"diff"}}
    if findings:
        return {"ok": False, "error": "secret_scan_failed", "secret_findings": findings, "workspace": safe_snapshot}
    head = (payload.head or str(snapshot.get("branch", ""))).strip()
    base = (payload.base or str(status.get("base_branch", "main"))).strip()
    if not head:
        return {"ok": False, "error": "branch_required", "message": "A checked-out branch is required."}
    latest_draft = {}
    if payload.create_pr:
        drafts = list_pull_request_drafts(task_key)
        latest_draft = drafts[0] if drafts else {}
        pr_title = (payload.title or str(latest_draft.get("title", ""))).strip()
        if not pr_title:
            return {"ok": False, "error": "title_required", "message": "Provide title or create a PR draft first."}
    if payload.push and payload.commit_changes and not payload.paths and not payload.include_all_changes:
        return {"ok": False, "error": "paths_required", "message": "Provide paths or set include_all_changes=true before committing.", "workspace": safe_snapshot}
    remote = str(snapshot.get("remote", ""))
    if remote:
        remote_repository = _remote_repository(remote)
        if remote_repository and remote_repository.lower() != repository.lower():
            return {"ok": False, "error": "remote_mismatch", "message": "origin does not match the configured GitHub repository.", "workspace": safe_snapshot}
    elif not payload.create_repository and payload.push:
        return {"ok": False, "error": "remote_missing", "message": "Add origin or set create_repository=true before pushing.", "workspace": safe_snapshot}
    result: dict[str, Any] = {"workspace": safe_snapshot, "repository": repository, "branch": head}
    try:
        if payload.create_repository:
            result["repository_result"] = await github_create_repository(
                repository=repository,
                description=f"Nightshift Factory task {task_key}",
                private=payload.repository_private,
            )
            if not remote:
                add_git_remote(root, _github_clone_url(str(status["api_url"]), repository), payload.remote)
        if payload.push:
            result["push_result"] = await asyncio.to_thread(
                push_workspace_branch,
                root,
                head,
                payload.remote,
                payload.commit_message,
                payload.paths,
                payload.commit_changes,
            )
        if payload.create_pr:
            title = (payload.title or str(latest_draft.get("title", ""))).strip()
            body = (payload.body if payload.body is not None else str(latest_draft.get("body", ""))).strip()
            result["pull_request"] = await github_create_pull_request(
                title=title,
                body=body,
                head=head,
                base=base,
                repository=repository,
                draft=payload.draft,
                maintainer_can_modify=payload.maintainer_can_modify,
            )
    except GitHubConfigurationError as exc:
        return {"ok": False, "error": "invalid_github_config", "message": str(exc), "workspace": safe_snapshot}
    except GitHubAPIError as exc:
        return {"ok": False, "error": "github_api_error", "status_code": exc.status_code, "message": str(exc), "workspace": safe_snapshot}
    except (WorkspacePathError, ValueError, OSError) as exc:
        return {"ok": False, "error": "publish_failed", "message": str(exc), "workspace": safe_snapshot}
    add_activity("Gatekeeper", f"{task['title']} GitHub 发布流程已完成")
    return {"ok": True, **result, "activity": list_activities()}


async def _auto_execute_tasks(tasks: list[dict[str, Any]], command_text: str, settings: dict[str, str], context: dict[str, Any] | None = None) -> None:
    """Run a planned request in the background through the local worker."""
    context = context or {}
    if not settings.get("workspace_path"):
        add_activity("Gatekeeper", "自动执行已跳过：请先在设置中选择工作区")
        return
    base_files = normalise_file_plan(context.get("files"))
    test_command = default_test_command(settings, context.get("test_command"))
    for index, planned in enumerate(tasks):
        task_key = str(planned.get("task_key", ""))
        task = claim_task(task_key)
        if not task:
            continue
        files = dict(base_files) if base_files else generated_files(command_text, task, index)
        try:
            result = await asyncio.to_thread(
                run_workspace,
                files=files,
                test_command=test_command,
                requested_workspace=selected_workspace(settings),
                timeout_seconds=int(context.get("timeout_seconds") or 120),
                settings=settings,
            )
            save_workspace_run(task_key, "succeeded" if result.passed else "failed", result.as_dict())
            if result.passed:
                complete_task(task_key, f"Automatic worker wrote {len(result.edited_files)} file(s) in {result.workspace}", "")
                completed = get_task(task_key) or task
                review_result = await review_task(completed, get_proof(f"proof-{task_key}"), list_workspace_runs(task_key)[0], settings)
                save_task_review(task_key, review_result)
                approved = approve_task(task_key)
                written = ", ".join(result.edited_files[:3])
                if approved:
                    add_activity("Gatekeeper", f"{task['title']} 已写入 {written}，自动审核并发货")
                else:
                    add_activity(task["role"], f"{task['title']} 已写入 {written} 并等待审批")
            else:
                fail_task(task_key, f"自动执行测试失败：return code {result.test_returncode}")
                add_activity("Gatekeeper", f"{task['title']} 自动执行失败")
        except (LocalWorkerDisabled, WorkspacePathError, ValueError, OSError) as exc:
            fail_task(task_key, str(exc))
            add_activity("Gatekeeper", f"{task['title']} 自动执行失败：{type(exc).__name__}")


def _start_auto_execution(plan: list[PlanItem], command_text: str, settings: dict[str, str], context: dict[str, Any] | None = None) -> bool:
    if not automatic_execution_enabled(settings, context):
        return False
    if not local_worker_enabled(settings):
        add_activity("Gatekeeper", "自动执行未启动：请先启用本地 Worker 权限")
        return False
    if not selected_workspace(settings):
        add_activity("Gatekeeper", "自动执行未启动：请先选择目标工作区")
        return False
    tasks = []
    for item in plan:
        task = get_task_by_title(item.title)
        if task:
            tasks.append(task)
    if not tasks:
        return False
    asyncio.create_task(_auto_execute_tasks(tasks, command_text, settings, context))
    return True


def get_task_by_title(title: str) -> dict[str, Any] | None:
    """Resolve the newest planned task without exposing a new public route."""
    for task in list_tasks():
        if str(task.get("title")) == str(title):
            return task
    return None


async def _create_command(payload: CommandRequest) -> CommandResponse:
    settings = read_settings()
    provider = settings.get("provider") or os.getenv("MODEL_PROVIDER", "zhipu")
    api_key = settings.get("api_key") or (os.getenv("ZHIPUAI_API_KEY") if provider == "zhipu" else os.getenv("QWEN_API_KEY") if provider == "qwen" else os.getenv("OPENAI_API_KEY"))
    if not api_key:
        plan = [PlanItem(**item) for item in local_plan(payload.command)]
        for item in plan:
            create_task(item.title, item.role, item.risk)
        add_directive(payload.command, "local")
        add_activity("Lead", f"接受任务：{payload.command[:30]}")
        return CommandResponse(ok=False, mode="local", message="未配置 ZHIPUAI_API_KEY，已切换到本地编排。", plan=plan, activity=[ActivityItem(**item) for item in list_activities()], state=factory_state())

    url = _validate_provider_url(provider, settings.get("base_url"))
    model = settings.get("model") or os.getenv("MODEL_NAME", "glm-4-flash")
    body = {
        "model": model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": "你是 Nightshift Factory 的 Lead 编排器。把需求拆成 3-5 个可验证工程任务，只返回 JSON 数组。"},
            {"role": "user", "content": payload.command},
        ],
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(url, json=body, headers={"Authorization": f"Bearer {api_key}"})
            response.raise_for_status()
        data = response.json()
        content = data["choices"][0]["message"]["content"]
        plan = [PlanItem(**item) for item in parse_plan(content, payload.command)]
        for item in plan:
            create_task(item.title, item.role, item.risk)
        add_directive(payload.command, provider)
        add_activity("Lead", f"拆分了 {len(plan)} 个可验证任务")
        return CommandResponse(ok=True, mode=provider, model=model, plan=plan, activity=[ActivityItem(**item) for item in list_activities()], state=factory_state())
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
        logger.exception("Zhipu command failed")
        plan = [PlanItem(**item) for item in local_plan(payload.command)]
        for item in plan:
            create_task(item.title, item.role, item.risk)
        add_directive(payload.command, "fallback")
        add_activity("Gatekeeper", "智谱不可用，已用本地编排继续")
        return CommandResponse(ok=False, mode="fallback", message=f"智谱请求失败，已用本地编排继续。{type(exc).__name__}", plan=plan, activity=[ActivityItem(**item) for item in list_activities()], state=factory_state())


@app.post("/api/command", dependencies=[Depends(_write_dependency)])
async def command(payload: CommandRequest) -> CommandResponse:
    """Plan a request, then optionally run every planned task automatically."""
    response = await _create_command(payload)
    settings = read_settings()
    started = _start_auto_execution(response.plan, payload.command, settings, payload.context)
    response.auto_started = started
    response.workspace = settings.get("workspace_path") if started else None
    if started:
        response.message = f"任务已创建，自动执行已启动，文件将写入 {settings.get('workspace_path')}"
    return response


def local_plan(command: str) -> list[dict[str, str]]:
    return [
        {"title": "梳理需求与验收标准", "role": "Lead", "risk": "low", "acceptance": "输出可执行任务清单"},
        {"title": f"实现：{command[:28]}", "role": "Builder", "risk": "medium", "acceptance": "通过单元测试"},
        {"title": "打开真实应用完成回归", "role": "App tester", "risk": "medium", "acceptance": "录制验证视频"},
        {"title": "检查边界条件并生成报告", "role": "Reviewer", "risk": "high", "acceptance": "无阻塞问题"},
    ]


def parse_plan(content: str, command: str) -> list[dict[str, str]]:
    cleaned = re.sub(r"```(?:json)?", "", content, flags=re.IGNORECASE).replace("```", "").strip()
    parsed = json.loads(cleaned)
    if not isinstance(parsed, list) or not parsed:
        raise ValueError("智谱返回的任务计划不是数组")
    result: list[dict[str, str]] = []
    for index, item in enumerate(parsed[:6]):
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or item.get("task") or f"执行任务 {index + 1}")
        acceptance = str(item.get("acceptance") or item.get("verification_criteria") or "通过验收标准")
        result.append({"title": title, "role": str(item.get("role") or ("Builder" if index else "Lead")), "risk": str(item.get("risk") or "medium"), "acceptance": acceptance})
    if not result:
        raise ValueError(f"无法解析需求：{command[:32]}")
    return result
