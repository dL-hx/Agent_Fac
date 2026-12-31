# OpenBOT 软件工厂 1.0.0

基于 React 和 Vite 的前端演示。任务、员工、代码增删行数和测试结果均为模拟数据。页面不会调用模型、执行代码、访问仓库或发送审批请求。刷新页面会重置本轮任务，只保留主题和语言。

## 启动

使用 Node.js 22.12+ 或更新的 LTS 版本。在仓库根目录运行以下命令。

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev -- --host 127.0.0.1
```

打开终端显示的本地地址。看板使用 `/#factory`，活动页使用 `/#activity`。Windows PowerShell 可直接用上面的命令。其他平台将 `npm.cmd` 换成 `npm`。

## 一分钟演示

1. 点击顶栏「中」切换中文。使用太阳或月亮按钮展示两套主题。
2. 保持「自动审核」开启，选择 2× 速度。点击「新建任务」，输入「为订单列表添加批量导出」，选择来源和类型，加入队列。新任务优先于示例队列，空出的员工会自动领取。
3. 在详情中跟踪领取、编码、修复和测试。详情打开时，该任务会保留在待审核阶段。选择「退回修复」，观察卡片回到进行中。
4. 关闭自动审核后，在待审核列点开任务单独批准，或点击列头的批准按钮批量交付。交付计数增加，员工领取下一项。开启自动审核即可恢复连续演示。
5. 点击工位查看个人交付历史，或通过侧栏员工图标查看全员进度。点击下方实时动态或柱状图，按任务编号或员工筛选事件。活动页的暂停仅冻结日志列表，顶栏暂停会停止整个模拟时钟。

## 数据与构建

- `frontend/src/factory.js` 提供 16 位员工、任务模板、阶段与进度范围。
- `frontend/src/engine.js` 处理任务、指派、审批和日志。保留最近 80 项交付和 160 条动态，累计完成数独立计数。
- `frontend/src/useBoardMotion.js` 处理跨列动效，遵循系统减少动态效果偏好。
- `npm.cmd --prefix frontend run build` 生成 `frontend/dist`，可通过静态 HTTP 服务部署。

## 参考

界面依据[小红书演示](https://www.xiaohongshu.com/explore/6b3237e4000000000d038ed6)中可见的看板与移卡场景独立实现。产品概念参考 [CopilotKit/OpenBot](https://github.com/CopilotKit/OpenBot) 和 [Routines 文档](https://github.com/CopilotKit/OpenBot/blob/main/docs/routines.md)。本项目是独立演示，未接入官方服务。
