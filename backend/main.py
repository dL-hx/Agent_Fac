import os
import json
import logging
import re
from typing import Any

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from .store import add_activity, add_directive, advance_task, create_task, factory_state, init_store, list_activities

load_dotenv()
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("nightshift.factory")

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


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "model": "glm-4-flash"}


@app.get("/api/activity", response_model=list[ActivityItem])
async def activity() -> list[ActivityItem]:
    return [ActivityItem(**item) for item in list_activities()]


@app.get("/api/factory/state", response_model=FactoryState)
async def factory() -> FactoryState:
    return FactoryState(**factory_state())


@app.post("/api/tasks/{task_key}/advance")
async def advance(task_key: str) -> dict[str, Any]:
    task = advance_task(task_key)
    if not task:
        return {"ok": False, "message": "任务不存在"}
    add_activity(task["role"], f"{task['title']} 已进入 {task['lane']}")
    return {"ok": True, "task": task, "state": factory_state(), "activity": list_activities()}


@app.post("/api/command")
async def command(payload: CommandRequest) -> CommandResponse:
    api_key = os.getenv("ZHIPUAI_API_KEY")
    if not api_key:
        plan = [PlanItem(**item) for item in local_plan(payload.command)]
        for item in plan:
            create_task(item.title, item.role, item.risk)
        add_directive(payload.command, "local")
        add_activity("Lead", f"接受任务：{payload.command[:30]}")
        return CommandResponse(ok=False, mode="local", message="未配置 ZHIPUAI_API_KEY，已切换到本地编排。", plan=plan, activity=[ActivityItem(**item) for item in list_activities()], state=factory_state())

    url = os.getenv("ZHIPUAI_BASE_URL", "https://open.bigmodel.cn/api/paas/v4/chat/completions")
    body = {
        "model": "glm-4-flash",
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
        add_directive(payload.command, "zhipu")
        add_activity("Lead", f"拆分了 {len(plan)} 个可验证任务")
        return CommandResponse(ok=True, mode="zhipu", plan=plan, activity=[ActivityItem(**item) for item in list_activities()], state=factory_state())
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
