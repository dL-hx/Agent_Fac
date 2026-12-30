"""Evidence-based task review for the Reviewer agent."""

from __future__ import annotations

import json
import re
from typing import Any

import httpx

def _clip(value: Any, limit: int = 8_000) -> str:
    return str(value or "")[:limit]


def _normalise_review(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError("review response must be an object")
    approved = value.get("approved", value.get("recommendation") in {"approve", "通过", "pass"})
    if isinstance(approved, str):
        approved = approved.strip().lower() in {"true", "1", "yes", "approve", "approved", "通过"}
    reasons = value.get("reasons", value.get("reason", []))
    changes = value.get("changes", value.get("suggestions", []))
    if isinstance(reasons, str):
        reasons = [reasons]
    if isinstance(changes, str):
        changes = [changes]
    return {
        "approved": bool(approved),
        "recommendation": "approve" if approved else "changes_requested",
        "summary": str(value.get("summary") or ("证据满足审核要求" if approved else "证据不足，需要修改"))[:1_000],
        "reasons": [str(item)[:500] for item in reasons if str(item).strip()][:10],
        "changes": [str(item)[:1_000] for item in changes if str(item).strip()][:10],
    }


def parse_review(content: str) -> dict[str, Any]:
    cleaned = re.sub(r"```(?:json)?", "", content, flags=re.IGNORECASE).replace("```", "").strip()
    return _normalise_review(json.loads(cleaned))


def local_review(task: dict[str, Any], proof: dict[str, Any] | None, run: dict[str, Any] | None) -> dict[str, Any]:
    reasons: list[str] = []
    changes: list[str] = []
    execution_status = str(task.get("execution_status") or "pending")
    if execution_status != "succeeded":
        reasons.append(f"任务执行状态为 {execution_status}，还没有成功执行结果")
        changes.append("先执行任务并记录可复现的执行结果")
    if not proof:
        reasons.append("没有找到验证证据")
        changes.append("补充浏览器、测试命令或其他可审计的验证证据")
    elif str(proof.get("status")) != "passed":
        reasons.append(f"验证证据状态为 {proof.get('status')}")
        changes.append("修复验证失败项后重新生成 Proof")
    if run:
        result = run.get("result") if isinstance(run.get("result"), dict) else run
        test = result.get("test") if isinstance(result, dict) else {}
        if isinstance(test, dict) and test.get("returncode") not in (None, 0):
            reasons.append(f"测试命令返回码为 {test.get('returncode')}")
            changes.append("修复测试失败并重新运行测试命令")
    error = str(task.get("execution_error") or "").strip()
    if error:
        reasons.append(f"任务存在执行错误：{error[:300]}")
        changes.append("处理执行错误并重新提交审核")
    approved = not reasons
    return _normalise_review({
        "approved": approved,
        "summary": "本地证据检查通过" if approved else "本地证据检查未通过",
        "reasons": reasons or ["执行状态、验证证据和测试结果均满足要求"],
        "changes": changes,
    })


async def review_task(task: dict[str, Any], proof: dict[str, Any] | None, run: dict[str, Any] | None, settings: dict[str, str]) -> dict[str, Any]:
    provider = settings.get("provider") or "zhipu"
    api_key = settings.get("api_key")
    if not api_key:
        return {**local_review(task, proof, run), "mode": "local", "model": "local-reviewer"}
    url = settings.get("base_url")
    if not url:
        url = {
            "zhipu": "https://open.bigmodel.cn/api/paas/v4/chat/completions",
            "qwen": "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
        }.get(provider, "")
    model = settings.get("model") or "glm-4-flash"
    evidence = {
        "task": {key: task.get(key) for key in ("task_key", "title", "role", "risk", "lane", "execution_status", "execution_result", "execution_error")},
        "proof": proof or {},
        "workspace_run": run or {},
    }
    prompt = """你是 Nightshift Factory 的 Reviewer。只根据提供的证据判断任务是否建议通过审核。没有证据时必须不通过。只返回 JSON 对象，不要 Markdown。格式为 {\"approved\":true,\"summary\":\"...\",\"reasons\":[\"...\"],\"changes\":[\"...\"]}。approved 为 false 时 changes 必须给出具体、可执行的修改意见。"""
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            response = await client.post(url, headers={"Authorization": f"Bearer {api_key}"}, json={"model": model, "temperature": 0, "messages": [{"role": "system", "content": prompt}, {"role": "user", "content": json.dumps(evidence, ensure_ascii=False)[:24_000]}]})
            response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        return {**parse_review(content), "mode": provider, "model": model}
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, json.JSONDecodeError) as exc:
        fallback = local_review(task, proof, run)
        fallback["reasons"].append(f"模型审核不可用，已回退本地规则：{type(exc).__name__}")
        return {**fallback, "mode": "fallback", "model": model}
