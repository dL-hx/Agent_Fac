# OpenBOT Factory Task Context

## Current State

- Project path is `C:\Users\Lenovo\Desktop\Agent_Fac`.
- Frontend is React + Vite under `frontend/`.
- Backend is FastAPI under `backend/`.
- Routed pages are `/factory`, `/activity`, `/proofs`, `/repositories`, `/crew`, and `/settings`.
- Database migrations live under `backend/alembic` and current schema revision is `0004_reviews`.
- Providers support Zhipu, Qwen, and custom OpenAI-compatible endpoints.
- Tasks persist in SQLite and flow through Todo, Working, Ready, and Shipped.
- Browser Worker uses local Playwright Chromium and `tools/ffmpeg.exe` to generate WebM evidence.
- Worker entrypoint is `POST /api/tasks/{task_key}/browser-execute`.
- Worker supports browser validation, opt-in workspace edits and test execution, local Git diff capture, and local PR draft generation. It does not push, create a remote GitHub PR, or merge.

## Verification

- `npm --prefix frontend run build` passes.
- `pytest` passes with 13 tests.
- A real browser run for task `0401` generated `data/proofs/0401.webm` and moved the task to `Ready`.

## Recent Commits

- `7952f23` local Playwright browser worker proofs
- `fb4a47c` Alembic-backed task execution lifecycle
- `54d7cdd` OpenBOT workspace pages and provider orchestration

## Delivery Status

P0/P1 implementation is tracked in [`P0_P1_ROADMAP.md`](P0_P1_ROADMAP.md). The local security and workflow gates are implemented and verified. Remaining release work is browser E2E automation, CI, production packaging, migration operations, and remote GitHub integration.
