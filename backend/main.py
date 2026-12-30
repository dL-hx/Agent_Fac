import os
import json
import logging
import re
from typing import Any

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from .browser_worker import run_browser_check
from .store import add_activity, add_directive, advance_task, approve_task, claim_task, complete_task, create_task, factory_state, fail_task, get_proof, init_store, list_activities, list_table, read_settings, update_settings

load_dotenv()
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("nightshift.factory")


def provider_base_url(provider: str) -> str:
    return {
        "zhipu": "https://open.bigmodel.cn/api/paas/v4/chat/completions",
        "qwen": "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
        "custom": "",
    }.get(provider, "")

app = FastAPI(title="Nightshift Factory API", version="1.0.0")
app.add_event_handler("startup", init_store)
configured_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in configured_origins if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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


class FactoryState(BaseModel):
    working: int
    waiting: int
    approved: int
    merged: int
    subtitle: str
    lanes: list[dict[str, Any]]


class SettingsUpdate(BaseModel):
    values: dict[str, str]


class ProviderTestRequest(BaseModel):
    provider: str
    model: str
    base_url: str | None = None
    api_key: str


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "model": "glm-4-flash"}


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
    return read_settings()


@app.put("/api/settings")
async def save_settings(payload: SettingsUpdate) -> dict[str, str]:
    values = {key: value for key, value in payload.values.items() if key in {"provider", "model", "base_url", "api_key", "factory_mode", "approval_policy"}}
    add_activity("System", "设置已更新")
    return update_settings(values)


@app.post("/api/providers/test")
async def test_provider(payload: ProviderTestRequest) -> dict[str, object]:
    if not payload.api_key:
        return {"ok": False, "message": "请填写 API Key"}
    url = payload.base_url or provider_base_url(payload.provider)
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(url, headers={"Authorization": f"Bearer {payload.api_key}"}, json={"model": payload.model, "temperature": 0, "messages": [{"role": "user", "content": "Reply with OK"}]})
            response.raise_for_status()
        return {"ok": True, "provider": payload.provider, "model": payload.model}
    except httpx.HTTPError as exc:
        return {"ok": False, "message": f"连接失败：{type(exc).__name__}"}


@app.post("/api/tasks/{task_key}/advance")
async def advance(task_key: str) -> dict[str, Any]:
    task = advance_task(task_key)
    if not task:
        return {"ok": False, "message": "任务不存在"}
    add_activity(task["role"], f"{task['title']} 已进入 {task['lane']}")
    return {"ok": True, "task": task, "state": factory_state(), "activity": list_activities()}


@app.post("/api/tasks/{task_key}/execute")
async def execute(task_key: str) -> dict[str, Any]:
    settings = read_settings()
    provider = settings.get("provider") or os.getenv("MODEL_PROVIDER", "zhipu")
    api_key = settings.get("api_key") or os.getenv("ZHIPUAI_API_KEY") or os.getenv("QWEN_API_KEY")
    if not api_key:
        task = fail_task(task_key, "未配置模型 API Key")
        if task:
            add_activity("Gatekeeper", f"{task['title']} 执行失败：未配置模型 Key")
        return {"ok": False, "message": "未配置模型 API Key", "state": factory_state(), "activity": list_activities()}
    task = claim_task(task_key)
    if not task:
        return {"ok": False, "message": "任务不在可执行阶段", "state": factory_state(), "activity": list_activities()}
    url = settings.get("base_url") or provider_base_url(provider)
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


@app.post("/api/tasks/{task_key}/approve")
async def approve(task_key: str) -> dict[str, Any]:
    task = approve_task(task_key)
    if not task:
        return {"ok": False, "message": "任务未完成验证，不能发货", "state": factory_state(), "activity": list_activities()}
    add_activity("Lead", f"{task['title']} 已审批并发货")
    return {"ok": True, "task": task, "state": factory_state(), "activity": list_activities()}


@app.post("/api/tasks/{task_key}/browser-execute")
async def browser_execute(task_key: str) -> dict[str, Any]:
    task = claim_task(task_key, allow_ready=True)
    if not task:
        return {"ok": False, "message": "任务不在可验证阶段", "state": factory_state(), "activity": list_activities()}
    try:
        result = await run_browser_check(task_key, task["title"])
        completed = complete_task(task_key, result["summary"], result.get("video_path", ""))
        add_activity("App tester", f"{task['title']} 浏览器验证完成")
        return {"ok": True, "task": completed, "state": factory_state(), "activity": list_activities()}
    except Exception as exc:
        failed = fail_task(task_key, f"浏览器验证失败：{type(exc).__name__}")
        add_activity("App tester", f"{task['title']} 浏览器验证失败")
        return {"ok": False, "message": str(exc), "task": failed, "state": factory_state(), "activity": list_activities()}


@app.post("/api/command")
async def command(payload: CommandRequest) -> CommandResponse:
    settings = read_settings()
    provider = settings.get("provider") or os.getenv("MODEL_PROVIDER", "zhipu")
    api_key = settings.get("api_key") or os.getenv("ZHIPUAI_API_KEY") or os.getenv("QWEN_API_KEY")
    if not api_key:
        plan = [PlanItem(**item) for item in local_plan(payload.command)]
        for item in plan:
            create_task(item.title, item.role, item.risk)
        add_directive(payload.command, "local")
        add_activity("Lead", f"接受任务：{payload.command[:30]}")
        return CommandResponse(ok=False, mode="local", message="未配置 ZHIPUAI_API_KEY，已切换到本地编排。", plan=plan, activity=[ActivityItem(**item) for item in list_activities()], state=factory_state())

    url = settings.get("base_url") or provider_base_url(provider)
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
