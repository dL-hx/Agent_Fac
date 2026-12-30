# P0 / P1 闭环目标

本文件是当前版本的交付清单。P0 解决安全和流程正确性，P1 解决前后端功能闭环、可验证证据和基础质量门禁。每项都包含可执行的验收条件。

## P0 安全与流程

- [x] **写接口认证开关**。设置 `NIGHTSHIFT_API_TOKEN` 后，任务推进、Provider 测试、命令编排、Worker、浏览器验证和 PR 草稿接口必须携带 Bearer token 或 `X-API-Key`。未配置 token 时保留本地开发模式。
- [x] **API Key 脱敏**。`GET /api/settings` 和设置保存响应不再返回明文 Key，只返回 `api_key_configured`。
- [x] **Provider 出站地址校验**。Provider 只接受 HTTP(S) URL，私有地址必须显式设置 `ALLOW_PRIVATE_PROVIDER=true`。
- [x] **工作区边界**。请求指定的工作区必须位于 `NIGHTSHIFT_WORKSPACE_ROOT` 之下，文件编辑继续禁止绝对路径、路径穿越和 `.git`。
- [x] **命令执行限制**。本地 Worker 改为参数数组执行，不使用 `shell=True`，测试命令必须以受批准的 Python、pytest、Node 或包管理器命令开头。
- [x] **浏览器步骤边界**。`goto` 仅允许目标域名和 `BROWSER_ALLOWED_HOSTS`，截图输出固定在 Proof 目录下。
- [x] **审批不可绕过**。Ready 任务必须具备 succeeded 执行状态、passed Proof，并在 `approval_policy=all` 或高风险任务下具备通过的 Reviewer 记录，才能进入 Shipped。
- [x] **并发认领保护**。任务认领更新带状态条件，running 任务不能被重复认领。
- [x] **SQLite 并发控制**。连接启用 WAL、busy timeout 和进程内写锁，避免并发写入直接失败。
- [x] **请求可观测性**。API 记录 JSON 格式的请求 ID、路径、状态码和耗时，并回写 `X-Request-ID`。

## P1 产品闭环

- [x] **动态工厂状态**。Working、Ready、Shipped、移动卡片数和 Worker 启用状态来自服务端，不再使用首页固定占位值。
- [x] **统一前端 API 层**。前端请求统一处理 HTTP 错误、API token、JSON 响应和用户提示。
- [x] **操作日志接入**。Factory 页面渲染 `ActivityRail`，显示真实活动、审批数量和 Worker 模式。
- [x] **任务操作反馈**。执行、浏览器验证、Reviewer、工作区测试和提交指令都刷新服务端状态，并提供失败提示。
- [x] **Proof 证据可查看**。Proofs 页面连接 `/api/proofs/{proof_key}/video`，有证据时可以打开视频或截图。
- [x] **仓库入口可用**。Repositories 页面外链按钮打开仓库地址，并提供真实数据为空时的状态提示。
- [x] **Crew / Worker 状态接入**。Crew 和 Settings 页面显示 `/api/worker/status` 结果，不再始终显示 offline。
- [x] **实时刷新基础能力**。Factory 页面每 15 秒刷新工厂状态、活动和 Worker 状态，执行操作后立即刷新。
- [x] **真实进度显示**。任务进度条由 execution status 映射，不再按卡片索引生成装饰值。
- [x] **浏览器证据输出**。Browser Worker 保留截图并在本地 ffmpeg 可用时合成为 WebM，录制环境缺失时仍返回截图证据。
- [x] **PR 草稿正确性**。不存在的任务不能生成草稿，测试失败时只保存运行记录，不生成可审阅的 PR 草稿。

## P1 质量门禁

- [x] **前端单测**。`frontend/src/lib/taskProgress.test.js` 使用 Node test 验证任务状态到进度的映射，运行 `npm --prefix frontend test`。
- [x] **后端回归测试**。现有测试扩展了设置脱敏、审批绕过保护和命令白名单验证，运行项目虚拟环境中的 `pytest`。
- [x] **依赖版本锁定**。前端生产依赖固定到 `package.json` 和 `package-lock.json` 中的已验证版本，不再使用 `latest`。

## P2 发布阶段

- [ ] **浏览器 E2E 套件**。在 CI 中启动前后端并覆盖真实 `goto/click/fill/assert/screenshot` 步骤。
- [ ] **CI 与发布配置**。增加 GitHub Actions、依赖锁定策略、Docker/生产部署、迁移回滚和备份说明。

## 验收命令

```powershell
\.\backend\.venv\Scripts\python.exe -m pytest -q
npm --prefix frontend test
npm --prefix frontend run build
```

当前验收结果为后端 13 项测试通过、前端 1 项单测通过、Vite 生产构建通过。未勾选的 E2E、CI 和生产部署属于 P2/发布阶段工作，不阻塞本轮 P0/P1 本地闭环。Docker、生产部署、备份、回滚和迁移运维任务详见 [`NEXT_ITERATION.md`](NEXT_ITERATION.md)。
