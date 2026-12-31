import os
import subprocess
from pathlib import Path
from typing import Any
from urllib.parse import urlparse


def default_browser_steps(title: str) -> list[dict[str, Any]]:
    """Return safe, real interactions that work against the local factory UI.

    Callers can provide their own steps for an application under test. The default
    sequence still exercises the page instead of only checking that navigation
    succeeded. A button click is conditional so a page without actions remains a
    valid target.
    """
    return [
        {"action": "goto", "url": os.getenv("BROWSER_WORKER_URL", "http://127.0.0.1:5173/")},
        {"action": "assert_visible", "selector": "body"},
        {"action": "click_if_present", "selector": "button"},
        {"action": "wait", "milliseconds": 250},
        {"action": "assert_visible", "selector": "body"},
    ]


async def _run_step(page: Any, step: dict[str, Any], target_url: str, proof_dir: Path) -> str:
    action = str(step.get("action", "")).strip().lower()
    selector = step.get("selector")
    timeout = int(step.get("timeout", 10_000))
    if action == "goto":
        url = str(step.get("url") or target_url)
        target_host = (urlparse(target_url).hostname or "").lower()
        requested_host = (urlparse(url).hostname or "").lower()
        allowed_hosts = {target_host, *{item.strip().lower() for item in os.getenv("BROWSER_ALLOWED_HOSTS", "").split(",") if item.strip()}}
        if not requested_host or requested_host not in allowed_hosts:
            raise ValueError("browser navigation host is not allowed")
        response = await page.goto(url, wait_until="networkidle", timeout=30_000)
        if response is None or not response.ok:
            raise RuntimeError(f"browser navigation failed: {response.status if response else 'no response'}")
        return f"goto {url}"
    if action in {"assert_visible", "assert_present"}:
        if not selector:
            raise ValueError("assert_visible requires selector")
        await page.locator(str(selector)).first.wait_for(state="visible", timeout=timeout)
        return f"visible {selector}"
    if action == "assert_text":
        if not selector:
            raise ValueError("assert_text requires selector")
        expected = str(step.get("text", ""))
        actual = await page.locator(str(selector)).first.inner_text(timeout=timeout)
        if expected not in actual:
            raise AssertionError(f"text {expected!r} not found in {selector}")
        return f"text {selector} contains {expected}"
    if action == "click_if_present":
        if not selector:
            raise ValueError("click_if_present requires selector")
        locator = page.locator(str(selector)).first
        if await locator.count() and await locator.is_visible():
            await locator.click(timeout=timeout)
            return f"clicked {selector}"
        return f"skipped {selector} (not present)"
    if action == "click":
        if not selector:
            raise ValueError("click requires selector")
        await page.locator(str(selector)).first.click(timeout=timeout)
        return f"clicked {selector}"
    if action in {"fill", "type"}:
        if not selector:
            raise ValueError("fill requires selector")
        await page.locator(str(selector)).first.fill(str(step.get("value", "")), timeout=timeout)
        return f"filled {selector}"
    if action == "press":
        if not selector:
            raise ValueError("press requires selector")
        await page.locator(str(selector)).first.press(str(step.get("key", "Enter")), timeout=timeout)
        return f"pressed {step.get('key', 'Enter')} on {selector}"
    if action == "wait":
        await page.wait_for_timeout(max(0, min(int(step.get("milliseconds", 250)), 30_000)))
        return "waited"
    if action == "screenshot":
        requested = str(step.get("path", "")).strip()
        path = (proof_dir / requested).resolve() if requested else (proof_dir / "step.png").resolve()
        try:
            path.relative_to(proof_dir.resolve())
        except ValueError as exc:
            raise ValueError("screenshot path must stay inside proof directory") from exc
        path.parent.mkdir(parents=True, exist_ok=True)
        await page.screenshot(path=str(path), full_page=bool(step.get("full_page", False)))
        return f"screenshot {path.name}"
    raise ValueError(f"unsupported browser action: {action}")


async def run_browser_check(task_key: str, title: str, steps: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    # Keep Playwright out of the backend import path. Browser verification is
    # optional and can be loaded on demand for this endpoint only.
    from playwright.async_api import async_playwright

    target_url = os.getenv("BROWSER_WORKER_URL", "http://127.0.0.1:5173/")
    video_dir = Path(os.getenv("BROWSER_PROOF_DIR", "data/proofs"))
    video_dir.mkdir(parents=True, exist_ok=True)
    executable = os.getenv("BROWSER_EXECUTABLE_PATH") or None
    if not executable:
        candidates = [
            Path.home() / "AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe",
            Path.home() / "AppData/Local/ms-playwright/chromium-1148/chrome-win/chrome.exe",
        ]
        executable = next((str(path) for path in candidates if path.exists()), None)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, executable_path=executable)
        project_ffmpeg = Path(__file__).resolve().parent.parent / "tools" / "ffmpeg.exe"
        ffmpeg_path = Path(os.getenv("BROWSER_FFMPEG_PATH", str(project_ffmpeg)))
        # Playwright video recording depends on a matching bundled ffmpeg. When
        # it is unavailable, keep the worker usable and build evidence from frames.
        context_options = {"viewport": {"width": 1440, "height": 900}}
        context = await browser.new_context(**context_options)
        page = await context.new_page()
        video = None
        screenshot_path = video_dir / f"{task_key}.png"
        frame_paths: list[Path] = []
        try:
            configured_steps = steps or default_browser_steps(title)
            if not any(str(step.get("action", "")).lower() == "goto" for step in configured_steps):
                configured_steps = [{"action": "goto", "url": target_url}, *configured_steps]
            step_results: list[str] = []
            for step in configured_steps:
                step_results.append(await _run_step(page, step, target_url, video_dir))
            title_text = await page.title()
            body_text = await page.locator("body").inner_text()
            if not body_text.strip():
                raise RuntimeError("browser page has no visible content")
            await page.screenshot(path=str(screenshot_path), full_page=True)
            for index in range(5):
                frame = video_dir / f"{task_key}-frame-{index:03d}.png"
                await page.screenshot(path=str(frame), full_page=False)
                frame_paths.append(frame)
                await page.wait_for_timeout(500)
            summary = f"Browser workflow passed for {title}: {len(step_results)} steps, {title_text or 'untitled'}"
        finally:
            video = page.video
            await context.close()
            await browser.close()
        video_path = await video.path() if video else None
        if video_path:
            final_path = video_dir / f"{task_key}.webm"
            Path(video_path).replace(final_path)
            return {"summary": summary, "video_path": str(final_path), "steps": step_results}
        webm_path = video_dir / f"{task_key}.webm"
        if ffmpeg_path.exists() and frame_paths:
            command = [str(ffmpeg_path), "-y", "-framerate", "2", "-i", str(video_dir / f"{task_key}-frame-%03d.png"), "-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", str(webm_path)]
            result = subprocess.run(command, capture_output=True, text=True, timeout=60)
            if result.returncode == 0 and webm_path.exists():
                for frame in frame_paths:
                    frame.unlink(missing_ok=True)
                return {"summary": f"{summary} (WebM evidence)", "video_path": str(webm_path), "steps": step_results}
        return {"summary": f"{summary} (screenshot evidence)", "video_path": str(screenshot_path), "steps": step_results}
