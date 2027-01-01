# 任务面板：图片与详情（1 期前端 / 2 期后端联调）

目标：任务面板统一管理所有任务；新建/编辑任务时可以写详细描述、验收标准并上传图片；任务在领取、开发、修复、测试、审核、退回、重试、交付等任何流转后，图片信息都必须随任务保留，并在后端模式下由服务端持久化。

## 1 期（本次已交付，仅前端）

范围：`frontend/src`。本地模拟模式（`?mock`）已完整可用；服务端模式（默认，`remote`）的请求协议已按下面第 2 节的契约发送，后端未改造前不影响原有流程，图片字段会被旧后端忽略。

### 数据模型

任务对象新增字段（与既有 `description`、`acceptance` 并存）：

```jsonc
{
  "id": 437,
  "title": "为订单列表添加批量导出",
  "description": "多段详情文字，保留换行，≤ 10000 字",
  "acceptance": "每行一条验收标准，≤ 5000 字",
  "attachments": [
    {
      "id": "c3f1…",            // 稳定 ID，流转/更新时用它判断图片是否还在
      "name": "export-panel.png",
      "type": "image/png",       // 仅 png / jpeg / webp / gif
      "size": 184320,            // 原文件字节数
      "width": 1280, "height": 720,
      "dataUrl": "data:image/png;base64,…"  // 浏览器端压缩后的图片内容（最长边 ≤ 1600px）
    }
  ]
}
```

规则（`frontend/src/taskDetails.js`）：最多 6 张；单张原文件 ≤ 5 MB；仅 PNG/JPG/WebP/GIF，拒绝 SVG；超长边图片在浏览器用 canvas 缩放并转 WebP（GIF 不缩放以保留动画）；旧数据缺省按 `[]` 处理（`workspaces.js`、`remote.js` 归一化，`engine.js` 的 `detailOf()` 兼容旧任务）。

### 交互

- **任务面板 `/#tasks`**
  - 顶部概览：全部任务 / 进行中 / 待审核 / 我的任务 / 带图片（点击即筛选，数字实时来自当前工作区全部任务）。
  - 工具栏：关键词（标题、描述、验收标准、来源、负责人、模型、**图片文件名**）、阶段、优先级、分类、排序（最新 / 最早 / 按优先级）、清空筛选。
  - 列表行显示图片数量标记；右侧预览对未完成任务显示摘要（优先级、分类、图片数量、验收条数、描述截断预览与缩略图），已完成任务显示完整交付简报。
- **看板卡片**与**任务详情抽屉**显示图片数量标记；详情抽屉 `TaskBrief` 内展示图片缩略图条，可点开大图（`TaskImages`）。
- **新建 / 编辑任务抽屉**
  - 标题（必填、≤80，实时字数与就地错误提示）；任务描述多行输入（≤10000 字，带字数统计与提示）；验收标准（≤5000 字，带字数统计）。
  - **图片**：点击「添加图片」或把文件拖到虚线区域；已选图片以网格展示（缩略图、文件名、大小、移除按钮、清空全部）；读取中按钮禁用并显示进度文案；不支持的格式/超限文件逐个在下方给出原因，不会中断其它合法文件；达到 6 张后隐藏添加入口并提示上限。
  - 点击缩略图打开灯箱（`<dialog>` 模态，Esc 关闭，← → 切换，显示 `序号/总数`、尺寸、大小，焦点进入关闭按钮，关闭后焦点归还）。
  - 保存中按钮禁用并显示「保存中… / 提交中…」，成功后直接打开任务详情；失败保留草稿与已选图片；取消或有未保存修改关闭时仍走原有确认弹窗。
  - 对已进入处理阶段的任务修改范围时提示：会带着更新后的详情和图片重新进入流程。
- 所有新增文案均有中英文（走 `useT`），颜色只用既有主题变量，深/浅色主题一致。

### 前端文件

| 文件 | 变更 |
| --- | --- |
| `frontend/src/taskDetails.js` | 新增。图片/详情模型、校验、归一化、流转契约辅助（`withDetailPayload`、`flowImageExpectations`、`lostFlowImages`） |
| `frontend/src/TaskImages.jsx` | 新增。`readImageFile` 压缩读取、`ImageField` 编辑区、`TaskImages` 只读缩略图条、`ImageCount` 数量标记、`Lightbox` |
| `frontend/src/images.css` | 新增。缩略图、编辑网格、拖拽区、灯箱样式（含 `prefers-reduced-motion`、移动端断点） |
| `frontend/src/Tasks.jsx` | 任务面板概览/筛选/搜索/预览；`TaskBrief` 展示图片；`TaskEditor` 受控表单、字数、就地校验、图片上传、保存状态 |
| `frontend/src/tasks.css` | 概览卡片、预览、表单字段/错误/提示样式与响应式（≤1000 / ≤820 / ≤580px） |
| `frontend/src/engine.js` | 模拟引擎 `create`/`edit` 保存与替换 `attachments`；图片变化也视为范围变化触发重做；流转 `advance()` 用对象展开天然保留字段，旧数据缺省归一化 |
| `frontend/src/Board.jsx` | 看板卡片与详情抽屉头部增加图片数量标记 |
| `frontend/src/workspaces.js` | 读入旧工作区时为任务补齐 `attachments: []` |
| `frontend/src/remote.js` | `create`/`edit` 附带 `attachments` 与 `detail`；流转命令按契约校验返回的任务是否仍带图片（后端 2 期已完成，`expectImagesOnFlow` 已置 `true`，图片丢失会提示具体任务号） |
| `frontend/src/taskDetails.test.js` | 新增。模型校验、引擎流转保留/替换/触发重做、命令载荷与流转校验的单测 |

## 2 期（后端改造清单，给后端开发工程师）

现状（`backend/server.py`）：`command()` 的 `create/edit` 分支只写 `title/description/acceptance/category/source/priority/model/...`，不保存 `attachments`；`/factory` 原样返回任务字典，所以只要存进任务字典就会自动回到前端。按以下清单改造即可，无需改接口路径。

1. **创建/编辑**（`command()` 约 732–758 行）
   - 读取 `a.get("attachments")`（数组，可为空），逐项校验：`id` 为非空字符串且列表内唯一（≤64 字符）、`type` ∈ `{image/png, image/jpeg, image/webp, image/gif}`、`dataUrl` 以 `data:image/<type>;base64,` 开头且能 `base64.b64decode(validate=True)` 成功、`name` ≤120 字符、`size` ≤ 5 MB、长度 ≤ 6 张；不合法返回 422 并给出明确中文原因。不信任客户端，**拒绝 SVG 与其它 MIME**。
   - 写入 `t["attachments"] = normalized`（保留 `id/name/type/size/width/height/dataUrl`，可额外存 `sha256`）。`edit` 以提交的数组整体替换；未提交 `attachments` 字段时保留原值（兼容旧客户端）。
   - 同时可校验 `len(description) <= 10000`、`len(acceptance) <= 5000`（目前用了切片截断）。
2. **流转保留**（`archive()`、`run()`、`update()`、`approve/rework/retry/approveAll`）
   - `archive(s,t)` 把任务移入交付历史/归档时同样保留 `attachments`。
   - `run()` 处理 `OPENBOT:` 行时不要覆盖 `attachments`；`team.py` 的输入 `job` 已带 `t`，图片随任务传入执行上下文（若要把图片交给模型，建议只传元数据 + 本地落盘的受控路径，避免把 base64 直接塞进提示词）。
   - `rework/retry` 只清理 `error/agent/plan/artifact/files/checks/audit/summary`，**不要**把 `attachments` 加入清理列表；`ship()`/`deliver()`/`make_delivery()` 交付时 `attachments` 仍在任务上。
3. **交付物落盘**（`deliver()`/`write_delivery_files()`，可选但建议）
   - 为每条任务把图片解码写入交付目录 `deliveries/<taskId>/images/<safe-id>.<ext>`（沿用 `clean_rel_path`/`safe_target` 的路径防护，文件名用服务端生成的 `id` 而非用户文件名）；`task["images"]` 记录相对路径与元数据，`GET /factory` 不必内联大图时可提供 `GET /api/v1/workspaces/{sid}/tasks/{tid}/images/{imageId}` 返回二进制，前端 `TaskImages` 只需把 `src` 换成该 URL 即可，无需改结构。
4. **体积与兼容**
   - SQLite 以 JSON 文本存 `workspaces` 整包，6 张压缩图约 1–4 MB 文本，可接受；`commands` 表只存 `answer`（不含图片字节），保持不变。
   - SSE `/events/stream` 只推游标，前端收到后 `GET /api/v1/workspaces` 全量刷新，图片随快照返回，无需改推送格式。
   - `GET /tasks/{tid}` 详情接口返回任务字典即可带出 `attachments`。
5. **联调验收**（服务端模式，`http://127.0.0.1:5174`）
   - 前端新建任务，填写多行描述 + 验收标准，上传 2 张图片（含 1 张 >5 MB 应被拒、1 张 `.svg` 应被拒、1 张 >1600px 应被压缩），提交后抽屉内显示缩略图与文字；刷新页面仍在。
   - 观察任务 领取 → 开发 → 修复 → 测试 → 待审核 全程（含暂停/恢复、退回修复并填写意见、重试、批准/批量批准），每个阶段打开详情图片均完整、可比对同一 `id`。
   - 编辑任务：替换描述、删除 1 张、新增 1 张，保存后进入重做流程，新图片集合被保留。
   - 重启后端进程后图片仍在；构造非法 `attachments`（SVG、错误前缀、7 张、超大）请求 `/commands` 应返回 422。
   - 后端 2 期已上线，`frontend/src/remote.js` 中 `expectImagesOnFlow` 已默认为 `true`：流转后若图片丢失，界面顶部错误条会提示具体任务号。

## 已知限制 / 说明

- 图片以 data URL 存放在任务快照中，适合当前本地演示与单机 SQLite；若后续图片体积增长，建议按第 2 节第 3 条切换为服务端二进制存储 + URL 引用（前端组件结构不变）。
- 当前机器缺少可用的 Python 运行时（`.venv` 指向不存在的 `E:\ProgramData\anaconda3`），因此后端未能在本机启动做真实联调；前端已用 `npm run build`、`npm test` 及 mock 模式验证。UI/UX 技能脚本 `search.py` 同样无法运行，已用等价的 Node 检索脚本读取同一份 CSV 数据库完成设计检索。
