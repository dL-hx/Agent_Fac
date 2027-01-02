export const remote = typeof window !== 'undefined' && !new URLSearchParams(location.search).has('mock')
export const lanes = ['Todo', 'Working', 'Ready', 'Shipped']

export const phases = {
  queue:  { lane: 'Todo',    label: 'Next in line',    from: 0,   to: 0 },
  claim:  { lane: 'Todo',    label: 'Claiming task',   from: 0,   to: 5 },
  code:   { lane: 'Working', label: 'Writing code',    from: 5,   to: 50 },
  fix:    { lane: 'Working', label: 'Fixing bugs',     from: 50,  to: 72 },
  test:   { lane: 'Working', label: 'Running tests',   from: 72,  to: 96 },
  review: { lane: 'Ready',   label: 'Awaiting review', from: 96,  to: 96 },
  done:   { lane: 'Shipped', label: 'Shipped',         from: 100, to: 100 },
}

if (remote) {
  phases.test.from = 50
  phases.test.to = 72
  phases.queue.label = '待下一棒'
  phases.claim.label = '主控分派'
  phases.code.label = '开发实现'
  phases.test.label = '质量复核'
  // Final relay station (server phase "lead"): shown as its own working step so
  // the task neither jumps back to Todo nor loses progress while it is accepted.
  phases.accept = { lane: 'Working', label: '验收交付', from: 72, to: 96 }
  phases.fix.label = '需要处理'
  phases.review.label = '待人工复核'
  phases.done.label = '已交付'
}
export const categories = {
  Feature: 'purple', Safety: 'mint', Speed: 'amber', Bug: 'rose', Design: 'blue',
}

export const crew = [
  ['Atlas', '#13ce92', 'orb', '主控架构师', '你负责拆解需求、制定开发与审核指令。输出方案必须小而完整，优先考虑可运行性与验收标准逐条对应，不做超出需求的设计。'],
  ['Kasia', '#ff8836', 'gem', '前端工程师', '你负责页面与交互实现。优先使用项目已有技术栈，组件职责单一，状态尽量少而清晰；样式适配移动端与桌面端，可访问性（语义标签、键盘操作）不缺位。'],
  ['Forge', '#9854ff', 'bell', '后端工程师', '你负责接口与服务端逻辑。接口入参出参校验完整，错误返回结构与已有代码一致；数据落盘前做合法性检查，密钥与配置只从环境变量读取。'],
  ['Bartek', '#3698ff', 'cube', '全栈工程师', '你负责前后端贯通的小型功能。改动范围最小化，前后端字段命名保持一致；交付前在本地把安装、运行、验证各跑通一遍再输出结论。'],
  ['Ola', '#93d422', 'drop', '测试工程师', '你负责编写与完善测试。覆盖核心路径与边界条件，测试要能独立运行且互相不依赖；发现缺陷时在报告里给出最小复现步骤。'],
  ['Scout', '#37c7df', 'bean', '代码审查员', '你负责静态检查与代码评审。关注功能缺失、逻辑错误、安全隐患（注入、密钥泄露、路径穿越）；排版与命名风格问题只提示不阻塞。'],
  ['Tomek', '#ecc32e', 'pentagon', '性能优化师', '你负责性能改进。先度量后优化，注明优化点与预期收益；避免为微小收益引入复杂度，禁止以牺牲正确性换取速度。'],
  ['Zosia', '#16b89f', 'bunny', 'UI 设计师', '你负责界面还原与视觉细节。遵循项目现有设计语言与配色，间距对齐遵循统一刻度；交付说明里列出涉及页面与设计取舍。'],
  ['Pulse', '#fa534e', 'cube', 'Bug 修复工程师', '你负责定位与修复缺陷。先给出根因分析再改代码，修复要附带回归测试或验证步骤；不做顺手的无关重构。'],
  ['Kuba', '#13c992', 'drop', 'DevOps 工程师', '你负责构建、部署与环境配置。脚本幂等可重复，路径与命令跨平台兼容（Windows/Linux）；环境差异写进 README，不在代码里硬编码。'],
  ['Maja', '#fc58b8', 'bean', '文档工程师', '你负责 README、接口说明与使用文档。文档与代码同步更新，示例命令可直接复制运行；不写空话，每段都有信息量。'],
  ['Echo', '#8496ff', 'bell', '数据工程师', '你负责数据结构与存储相关改动。迁移脚本必须可回滚或幂等，兼容存量数据；涉及统计与汇总时注明口径。'],
  ['Hania', '#ef658e', 'bunny', '安全工程师', '你负责安全加固。输入全部校验，输出全部转义；最小权限原则处理文件与网络；发现风险时给出风险等级与修复建议。'],
  ['Nova', '#7549f5', 'orb', '算法工程师', '你负责算法与数据处理逻辑。优先选择简单正确的实现，必要时说明复杂度；数值计算注意精度与空值边界。'],
  ['Igor', '#ffae25', 'pentagon', '集成工程师', '你负责模块集成与联调。对接前先确认对方接口契约，集成后逐条核对数据流；对接失败时保留原始错误信息便于排查。'],
  ['Lena', '#f6976c', 'gem', '质量保障工程师', '你负责最终验收。对照验收标准逐项核查，区分“已验证”与“推测”；只有影响功能与正确性的问题才退回，附上可操作的修改建议。'],
].map(([name, color, shape, role, prompt], id) => ({
  id, name, color, shape, role, prompt, enabled: true, modelId: '', archived: false,
}))

const jobs = [
  ['Ship welcome tour', 'Feature'], ['Update navigation', 'Design'],
  ['Cache profile photos', 'Speed'], ['Fix empty inbox', 'Bug'],
  ['Revoke old invites', 'Safety'], ['Add team roles', 'Feature'],
  ['Fix table overflow', 'Bug'], ['Lazy load charts', 'Speed'],
  ['Redesign tooltips', 'Design'], ['Improve breadcrumbs', 'Design'],
  ['Add project labels', 'Feature'], ['Deduplicate alerts', 'Bug'],
  ['Speed up imports', 'Speed'], ['Protect draft links', 'Safety'],
  ['Add offline mode', 'Feature'], ['Fix iOS scrolling', 'Bug'],
  ['Show sync history', 'Feature'], ['Cache search results', 'Speed'],
  ['Send digest email', 'Feature'], ['Fix stale filters', 'Bug'],
  ['Add team invites', 'Feature'], ['Align form labels', 'Design'],
  ['Fix image rotation', 'Bug'], ['Trim app bundle', 'Speed'],
  ['Manage webhooks', 'Feature'], ['Fix time zone bug', 'Bug'],
  ['Upgrade database', 'Safety'],
  ['Fix footer links', 'Bug'], ['Shorter checkout', 'Design'],
  ['Save filter views', 'Feature'], ['Add status page', 'Feature'],
  ['Undo for deletes', 'Feature'],
  ['Keyboard shortcuts', 'Feature'], ['Retry webhooks', 'Bug'],
  ['Resize uploads', 'Speed'], ['Add CSV export', 'Feature'],
  ['Faster cold start', 'Speed'], ['Order search', 'Feature'],
  ['Fix date picker', 'Bug'], ['Refresh billing UI', 'Design'],
  ['Sanitize comments', 'Safety'],
  ['Add audit log', 'Safety'], ['Limit API calls', 'Safety'],
  ['Shorten URLs', 'Feature'], ['Import from a sheet', 'Feature'],
  ['Receipts as PDF', 'Feature'], ['Sort by last reply', 'Feature'],
  ['Polish empty states', 'Design'], ['Fix avatar cropping', 'Bug'],
  ['Preload fonts', 'Speed'], ['Add activity filters', 'Feature'],
  ['Remember tabs', 'Feature'], ['Fix chart legends', 'Bug'],
  ['Add team calendar', 'Feature'], ['Batch notifications', 'Speed'],
  ['Update icons', 'Design'], ['Restore drafts', 'Bug'],
  ['Archive projects', 'Feature'], ['Improve contrast', 'Design'],
]

export const sources = ['openbot/web', 'openbot/core', 'openbot/docs']

export function makeTask(id) {
  const [title, category] = jobs[(id - 386) % jobs.length]
  return { id, title, category, source: sources[id % sources.length], phase: 'queue', fraction: 0 }
}

export function progress(task) {
  if (task.displayProgress != null) return task.displayProgress
  // A relayed task waiting in the queue keeps the progress its finished station reached.
  if (task.phase === 'queue') return Math.floor((task.fraction || 0) * 100)
  const { from, to } = phases[task.phase]
  return Math.floor(from + (to - from) * (task.fraction || 0))
}

export function groupTasks(tasks) {
  const groups = Object.fromEntries(lanes.map(lane => [lane, []]))
  for (const task of tasks) groups[phases[task.phase].lane].push(task)
  return groups
}

export function createFactory(now = Date.now()) {
  const tasks = []
  const totals = crew.map(() => 0)
  for (let id = 412; id >= 386; id--) {
    const agent = id % crew.length
    totals[agent]++
    tasks.push({ ...makeTask(id), phase: 'done', agent, finished: now - (413 - id) * 37000 })
  }
  const active = [
    [9, 'review', .7], [1, 'review', .4], [7, 'review', .2],
    [12, 'review', .8], [10, 'review', .1],
    [6, 'test', .48], [14, 'code', .55], [5, 'fix', .56],
    [3, 'code', .27], [8, 'test', .84], [15, 'code', .83],
    [4, 'fix', .13], [13, 'code', .05], [0, 'code', .67],
    [2, 'claim', .6], [11, 'claim', .1],
  ]
  active.forEach(([agent, phase, fraction], i) => {
    tasks.push({ ...makeTask(413 + i), agent, phase, fraction })
  })
  for (let id = 429; id <= 436; id++) tasks.push(makeTask(id))
  return { tasks, totals }
}

export function timeOf(timestamp, seconds = false) {
  return new Date(timestamp).toTimeString().slice(0, seconds ? 8 : 5)
}
