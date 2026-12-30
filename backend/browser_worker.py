import os
from pathlib import Path
from playwright.async_api import async_playwright


async def run_browser_check(task_key: str, title: str) -> dict[str, str]:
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
        ffmpeg_path = Path.home() / "AppData/Local/ms-playwright/ffmpeg-1010/ffmpeg-win64/ffmpeg.exe"
        record_video = ffmpeg_path.exists() or bool(os.getenv("BROWSER_RECORD_VIDEO"))
        context_options = {"viewport": {"width": 1440, "height": 900}}
        if record_video:
            context_options["record_video_dir"] = str(video_dir)
        context = await browser.new_context(**context_options)
        page = await context.new_page()
        video = None
        screenshot_path = video_dir / f"{task_key}.png"
        try:
            response = await page.goto(target_url, wait_until="networkidle", timeout=30_000)
            if response is None or not response.ok:
                raise RuntimeError(f"browser navigation failed: {response.status if response else 'no response'}")
            title_text = await page.title()
            body_text = await page.locator("body").inner_text()
            if not body_text.strip():
                raise RuntimeError("browser page has no visible content")
            await page.screenshot(path=str(screenshot_path), full_page=True)
            summary = f"Browser check passed for {title}: {title_text or 'untitled'}"
        finally:
            video = page.video
            await context.close()
            await browser.close()
        video_path = await video.path() if video else None
        if video_path:
            final_path = video_dir / f"{task_key}.webm"
            Path(video_path).replace(final_path)
            return {"summary": f"Browser check passed for {title}", "video_path": str(final_path)}
        return {"summary": f"Browser check passed for {title} (screenshot evidence)", "video_path": str(screenshot_path)}
