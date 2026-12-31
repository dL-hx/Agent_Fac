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
  phases.claim.label = '主控分派'
  phases.code.label = '开发实现'
  phases.test.label = '质量复核'
  phases.fix.label = '需要处理'
}
export const categories = {
  Feature: 'purple', Safety: 'mint', Speed: 'amber', Bug: 'rose', Design: 'blue',
}

export const crew = [
  ['Atlas', '#13ce92', 'orb'],
  ['Kasia', '#ff8836', 'gem'],
  ['Forge', '#9854ff', 'bell'],
  ['Bartek', '#3698ff', 'cube'],
  ['Ola', '#93d422', 'drop'],
  ['Scout', '#37c7df', 'bean'],
  ['Tomek', '#ecc32e', 'pentagon'],
  ['Zosia', '#16b89f', 'bunny'],
  ['Pulse', '#fa534e', 'cube'],
  ['Kuba', '#13c992', 'drop'],
  ['Maja', '#fc58b8', 'bean'],
  ['Echo', '#8496ff', 'bell'],
  ['Hania', '#ef658e', 'bunny'],
  ['Nova', '#7549f5', 'orb'],
  ['Igor', '#ffae25', 'pentagon'],
  ['Lena', '#f6976c', 'gem'],
].map(([name, color, shape], id) => ({
  id, name, color, shape, enabled: true, role: '', prompt: '', modelId: '', archived: false,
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
  const { from, to } = phases[task.phase]
  return Math.floor(from + (to - from) * task.fraction)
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
