export const agentColors = {
  Lead: '#ef4444',
  Builder: '#f59e0b',
  'App tester': '#22d3ee',
  Reviewer: '#a78bfa',
  Recorder: '#34d399',
  Gatekeeper: '#f472b6',
}

export const factories = [
  { name: 'Night shift', repo: 'poteto/home', status: 'running', agents: 7, merged: 12, note: '每个 PR 都带视频证明', color: '#7c3aed' },
  { name: 'Outer loop', repo: 'cursor/plugins', status: 'running', agents: 5, merged: 8, note: '浏览器回归测试', color: '#0891b2' },
  { name: 'Build loop', repo: 'proto/macos', status: 'paused', agents: 4, merged: 3, note: '等待人工审批', color: '#f59e0b' },
  { name: 'Proof lab', repo: 'verification-skill', status: 'running', agents: 8, merged: 17, note: '正在录制证据', color: '#10b981' },
]

export const boardStates = [
  { working: 37, waiting: 6, approved: 14, merged: 10926, subtitle: 'Factory map · 6 lead bots · 37 agents · 5 GitHub repos', lanes: [
    { name: 'Todo', cards: [['Patch stale cache', 'Builder 1', 'low'], ['Cut launch by 100 ms', 'Builder 3', 'medium'], ['Toast hides send', 'Builder 2', 'low']] },
    { name: 'Working', cards: [['Keep scroll position', 'Builder 1', 'medium'], ['Sidebar flickers', 'Builder 3', 'high'], ['Input focus lost', 'Builder 2', 'low']] },
    { name: 'Ready', cards: [['Unread badge stuck at 1', 'Reviewer', 'low'], ['Remove stray timers', 'Reviewer', 'medium'], ['Draw visible messages', 'App tester', 'low']] },
    { name: 'Shipped', cards: [['Barrel imports', 'Builder 1', 'low'], ['Emoji picker focus', 'Builder 2', 'low'], ['New login screen', 'Builder 3', 'medium']] },
  ]},
  { working: 31, waiting: 3, approved: 9, merged: 11042, subtitle: 'Factory map · 6 lead bots · 31 agents · 5 GitHub repos', lanes: [
    { name: 'Todo', cards: [['Move checkout copy', 'Builder 2', 'low'], ['Add keyboard shortcut', 'Builder 3', 'low']] },
    { name: 'Working', cards: [['Loading state on mobile', 'Builder 1', 'medium'], ['Fix route fallback', 'Builder 3', 'high'], ['Token refresh loop', 'Builder 2', 'medium']] },
    { name: 'Ready', cards: [['Checkout with coupons', 'App tester', 'low'], ['Safari focus ring', 'Reviewer', 'medium']] },
    { name: 'Shipped', cards: [['Search debounce', 'Builder 1', 'low'], ['Empty state copy', 'Builder 2', 'low']] },
  ]},
  { working: 42, waiting: 8, approved: 18, merged: 11220, subtitle: 'Factory map · 8 lead bots · 42 agents · 6 GitHub repos', lanes: [
    { name: 'Todo', cards: [['Add audit events', 'Builder 1', 'medium'], ['Refactor queue', 'Builder 2', 'low'], ['Docs nav', 'Builder 3', 'low']] },
    { name: 'Working', cards: [['Realtime presence', 'Builder 3', 'high'], ['Split settings view', 'Builder 1', 'medium']] },
    { name: 'Ready', cards: [['Mobile invite flow', 'App tester', 'medium'], ['New permissions', 'Reviewer', 'high'], ['Email preferences', 'App tester', 'low']] },
    { name: 'Shipped', cards: [['Approve auth change', 'Lead', 'high'], ['CLI help output', 'Builder 2', 'low']] },
  ]},
]
