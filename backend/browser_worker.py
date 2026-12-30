import os
import subprocess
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
        project_ffmpeg = Path(__file__).resolve().parent.parent / "tools" / "ffmpeg.exe"
        ffmpeg_path = Path(os.getenv("BROWSER_FFMPEG_PATH", str(project_ffmpeg)))
        context_options = {"viewport": {"width": 1440, "height": 900}}
        context = await browser.new_context(**context_options)
        page = await context.new_page()
        video = None
        screenshot_path = video_dir / f"{task_key}.png"
        frame_paths: list[Path] = []
        try:
            response = await page.goto(target_url, wait_until="networkidle", timeout=30_000)
            if response is None or not response.ok:
                raise RuntimeError(f"browser navigation failed: {response.status if response else 'no response'}")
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
        webm_path = video_dir / f"{task_key}.webm"
        if ffmpeg_path.exists() and frame_paths:
            command = [str(ffmpeg_path), "-y", "-framerate", "2", "-i", str(video_dir / f"{task_key}-frame-%03d.png"), "-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", str(webm_path)]
            result = subprocess.run(command, capture_output=True, text=True, timeout=60)
            if result.returncode == 0 and webm_path.exists():
                for frame in frame_paths:
                    frame.unlink(missing_ok=True)
                return {"summary": f"Browser check passed for {title} (WebM evidence)", "video_path": str(webm_path)}
        return {"summary": f"Browser check passed for {title} (screenshot evidence)", "video_path": str(screenshot_path)}
