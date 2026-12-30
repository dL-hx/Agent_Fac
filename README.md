# Nightshift Factory

React + Vite frontend and FastAPI backend for an interactive AI software factory dashboard inspired by the reference video.

The target interaction model follows [CopilotKit/OpenBot](https://github.com/CopilotKit/OpenBot), including a crew of independent AI workers, Todo / Working / Ready / Shipped lanes, approval gates, activity history, and a self-hostable service boundary. The implementation here is an independent OpenBOT-style product surface and does not vendor the upstream repository.

The first product slice now includes routed Software factory, Activity, Proofs, Repositories, Crew, and Settings pages. Settings supports Zhipu, Qwen, and custom OpenAI-compatible providers with a configurable model, base URL, and local API key. The command planner uses the active provider to split work into persisted tasks.

The backend uses Alembic migrations under `backend/alembic`. A task can be executed through the configured provider, produces an execution result and Proof, then waits in Ready for an explicit approval before moving to Shipped. Missing credentials, provider failures, and invalid task transitions stay visible as failed service state.

Browser verification uses the local Playwright Worker in `backend/browser_worker.py`. It opens `BROWSER_WORKER_URL` in a real Chromium context, checks the page, saves screenshot evidence, and links that evidence to the Proof record. When ffmpeg is available it can also record WebM video. The default setup does not require Docker.

The Worker also supports an opt-in local coding loop. Set `NIGHTSHIFT_LOCAL_WORKER_ENABLED=true`, or save `worker_permission=enabled` in Settings, before enabling workspace operations. `POST /api/tasks/{task_key}/workspace-execute` applies relative file edits, runs the supplied test command, captures stdout and stderr, and records the Git status and diff. `POST /api/tasks/{task_key}/pr-prepare` returns a local pull-request draft with the diff and test result. It never pushes, creates a remote GitHub PR, or merges. Browser workflows can pass an ordered `steps` array to `POST /api/tasks/{task_key}/browser-execute` with actions such as `goto`, `click`, `fill`, `press`, `assert_visible`, `assert_text`, `wait`, and `screenshot`.

The Reviewer role is available at `POST /api/tasks/{task_key}/review`. It evaluates execution status, Proof status, workspace test results, and model output, then returns `approved`, `recommendation`, `reasons`, and `changes`. With a configured model it asks the provider for a strict JSON review. Without credentials it uses deterministic local evidence checks and recommends changes whenever evidence is missing or failed. Reviews are stored in `task_reviews` and can be listed from `/api/tasks/{task_key}/reviews`.

### GitHub integration

GitHub access is opt-in. Configure a fine-grained `GITHUB_TOKEN` with repository contents and pull-request write permission, plus `GITHUB_REPOSITORY=owner/repository` in `.env`. The Settings page also exposes `GET /api/github/authorize`, which opens GitHub's official authorization page. The app never asks for or stores a GitHub password. OAuth callback tokens are stored in the local service database only. Use `GET /api/github/status` and `POST /api/github/test` to inspect and verify the connection. `GITHUB_API_URL` may be changed for an HTTPS GitHub Enterprise origin.

Select the software factory folder from Settings. It must be the Git repository root inside `NIGHTSHIFT_WORKSPACE_ROOT`. This selection is used by workspace execution and publishing.

An optional publish endpoint is available at `POST /api/tasks/{task_key}/github/publish`. It remains disabled until `GITHUB_PUBLISH_ENABLED=true` and each request includes `confirmation: "PUBLISH"`. It validates that the selected workspace is the repository root, checks the configured remote, scans added diff content for private keys, API keys, tokens, passwords, and sensitive `.env` files, then can explicitly create a repository, commit selected paths, push a branch, and create a pull request. Set `include_all_changes: true` when the whole working tree should be committed. Publishing never runs through a shell and refuses repository or remote mismatches.

## Frontend preview

The current factory dashboard is captured below. The GIF shows the real local Vite interface and browser worker evidence flow.

![Nightshift Factory dashboard demo](docs/assets/factory-demo.gif)

![Nightshift Factory dashboard screenshot](docs/assets/factory-demo.png)

## P0 / P1 delivery

The implemented P0/P1 scope and acceptance commands are tracked in [`P0_P1_ROADMAP.md`](P0_P1_ROADMAP.md). Set `NIGHTSHIFT_API_TOKEN` for a protected deployment. The frontend sends `VITE_API_TOKEN` when configured. Settings responses redact the API key, workspace paths are constrained to the configured workspace root, local test commands run without a shell, and browser navigation and screenshot paths are constrained.

## Run

Create or activate the isolated Python environment first.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
```

Configure the local-only environment file with the Zhipu key.

```powershell
Copy-Item .env.example .env
# edit .env and set ZHIPUAI_API_KEY
```

Start the backend and frontend in separate terminals.

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
npm --prefix frontend install
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173/`.

### One-click scripts

The repository root contains launch scripts that resolve their own location, so they can be started from any working directory.

- Windows users can double-click `start_all.bat` to open the backend and frontend in separate terminal windows. `start_backend.bat` and `start_frontend.bat` start only one service.
- Git Bash, WSL, macOS, and Linux users can run `./start_all.sh`, `./start_backend.sh`, or `./start_frontend.sh`.
- `rebuild_backend_env.bat` or `./rebuild_backend_env.sh` removes and recreates `backend/.venv`, then installs `backend/requirements.txt`.
- `rebuild_dependencies.bat` or `./rebuild_dependencies.sh` rebuilds the backend environment and runs `npm ci` for the frontend.

The Playwright browser is optional because it is a large download. Set `INSTALL_PLAYWRIGHT_BROWSERS=1` before running a rebuild script when Chromium is needed. The scripts use `backend/.venv` by default and accept `BACKEND_VENV_DIR` when a different in-project location is required.

The `.sh` files require a Bash runtime. Native Windows Explorer does not execute `.sh` files by itself, so use the `.bat` files for double-click startup on Windows.

The frontend animates through factory states, exposes the task lanes, proof computers, operator activity, approval queue, and directive modal. The directive endpoint uses Zhipu `glm-4-flash` when `ZHIPUAI_API_KEY` is present. Without a key it returns a deterministic local plan so the workflow remains testable.

## Architecture

The repository is split into a Vite client and a FastAPI application. The API validates command payloads with Pydantic, delegates planning to the model adapter, normalizes model output into a stable task contract, and stores directives and activity events in SQLite. The factory workflow is represented as role-based stages for Lead, Builder, App tester, Reviewer, Recorder, and Gatekeeper. The client consumes `/api/activity` and `/api/command`, so a browser refresh keeps the operator log backed by the service.

## Security

`.env`, `.venv`, caches, and build output are ignored by Git. Only `.env.example` is committed, and it contains no secret value. Production deployments must set `NIGHTSHIFT_API_TOKEN`, restrict CORS, and review `ALLOW_PRIVATE_PROVIDER` before enabling custom providers or the local Worker.

The next release cycle tracks Docker packaging, production deployment, backups, rollback, and migration operations in [`NEXT_ITERATION.md`](NEXT_ITERATION.md).
