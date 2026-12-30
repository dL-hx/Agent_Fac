import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, AlertTriangle, ArrowUpRight, Bot, Check, ChevronDown, CircleDot,
  Clock3, Command, Database, Gauge, GitPullRequest, LayoutDashboard,
  Menu, MessageSquare, MoreHorizontal, Pause, Play, Plus, Rocket, Search,
  Settings2, ShieldCheck, Sparkles, Terminal, Video, X, Zap
} from 'lucide-react'
import './styles.css'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

const agentColors = { Lead: '#ef4444', Builder: '#f59e0b', 'App tester': '#22d3ee', Reviewer: '#a78bfa', Recorder: '#34d399', Gatekeeper: '#f472b6' }
const factories = [
  { name: 'Night shift', repo: 'poteto/home', status: 'running', agents: 7, merged: 12, note: '每个 PR 都带视频证明', color: '#7c3aed' },
  { name: 'Outer loop', repo: 'cursor/plugins', status: 'running', agents: 5, merged: 8, note: '浏览器回归测试', color: '#0891b2' },
  { name: 'Build loop', repo: 'proto/macos', status: 'paused', agents: 4, merged: 3, note: '等待人工审批', color: '#f59e0b' },
  { name: 'Proof lab', repo: 'verification-skill', status: 'running', agents: 8, merged: 17, note: '正在录制证据', color: '#10b981' },
]

const boardStates = [
  { working: 37, waiting: 6, approved: 14, merged: 10926, subtitle: 'Factory map · 6 lead bots · 37 agents · 5 GitHub repos', lanes: [
    { name: 'Planned', cards: [['Patch stale cache', 'Builder 1', 'low'], ['Cut launch by 100 ms', 'Builder 3', 'medium'], ['Toast hides send', 'Builder 2', 'low']] },
    { name: 'Building', cards: [['Keep scroll position', 'Builder 1', 'medium'], ['Sidebar flickers', 'Builder 3', 'high'], ['Input focus lost', 'Builder 2', 'low']] },
    { name: 'Proving', cards: [['Unread badge stuck at 1', 'Reviewer', 'low'], ['Remove stray timers', 'Reviewer', 'medium'], ['Draw visible messages', 'App tester', 'low']] },
    { name: 'Needs you', cards: [['Bot shape picker', 'Builder 1', 'high'], ['Delete old theme API', 'Builder 2', 'high']] },
    { name: 'Merged', cards: [['Bar barrel imports', 'Builder 1', 'low'], ['Emoji picker focus', 'Builder 2', 'low'], ['New login screen', 'Builder 3', 'medium']] },
  ]},
  { working: 31, waiting: 3, approved: 9, merged: 11042, subtitle: 'Factory map · 6 lead bots · 31 agents · 5 GitHub repos', lanes: [
    { name: 'Planned', cards: [['Move checkout copy', 'Builder 2', 'low'], ['Add keyboard shortcut', 'Builder 3', 'low']] },
    { name: 'Building', cards: [['Loading state on mobile', 'Builder 1', 'medium'], ['Fix route fallback', 'Builder 3', 'high'], ['Token refresh loop', 'Builder 2', 'medium']] },
    { name: 'Proving', cards: [['Checkout with coupons', 'App tester', 'low'], ['Safari focus ring', 'Reviewer', 'medium']] },
    { name: 'Needs you', cards: [['Approve billing scope', 'Lead', 'high']] },
    { name: 'Merged', cards: [['Search debounce', 'Builder 1', 'low'], ['Empty state copy', 'Builder 2', 'low']] },
  ]},
  { working: 42, waiting: 8, approved: 18, merged: 11220, subtitle: 'Factory map · 8 lead bots · 42 agents · 6 GitHub repos', lanes: [
    { name: 'Planned', cards: [['Add audit events', 'Builder 1', 'medium'], ['Refactor queue', 'Builder 2', 'low'], ['Docs nav', 'Builder 3', 'low']] },
    { name: 'Building', cards: [['Realtime presence', 'Builder 3', 'high'], ['Split settings view', 'Builder 1', 'medium']] },
    { name: 'Proving', cards: [['Mobile invite flow', 'App tester', 'medium'], ['New permissions', 'Reviewer', 'high'], ['Email preferences', 'App tester', 'low']] },
    { name: 'Needs you', cards: [['Approve auth change', 'Lead', 'high'], ['Choose release train', 'Lead', 'medium']] },
    { name: 'Merged', cards: [['CLI help output', 'Builder 2', 'low']] },
  ]},
]

function cn(...parts) { return parts.filter(Boolean).join(' ') }

function App() {
  const [lang, setLang] = useState('zh')
  const [activeView, setActiveView] = useState('factory')
  const [selectedFactory, setSelectedFactory] = useState(0)
  const [boardIndex, setBoardIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(true)
  const [showCommand, setShowCommand] = useState(false)
  const [command, setCommand] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [commandStatus, setCommandStatus] = useState('idle')
  const [activity, setActivity] = useState([
    ['Lead', '拆分了 4 个任务', '刚刚'], ['App tester', '打开真实应用回归', '1 分钟前'], ['Recorder', '保存了验证视频', '2 分钟前'], ['Reviewer', '发现 1 个边界条件', '3 分钟前']
  ])
  const state = boardStates[boardIndex]
  const progress = useMemo(() => Math.min(100, 38 + boardIndex * 23), [boardIndex])
  const tr = (zh, en) => lang === 'zh' ? zh : en

  useEffect(() => {
    if (!isPlaying) return
    const timer = setInterval(() => setBoardIndex(i => (i + 1) % boardStates.length), 4200)
    return () => clearInterval(timer)
  }, [isPlaying])

  useEffect(() => {
    fetch(`${API_BASE}/api/activity`)
      .then(response => response.ok ? response.json() : [])
      .then(items => {
        if (Array.isArray(items) && items.length) setActivity(items.slice(0, 5).map(item => [item.role, item.text, item.time]))
      })
      .catch(() => undefined)
  }, [])

  async function runCommand() {
    if (!command.trim()) return
    const submittedCommand = command.trim()
    setCommandStatus('loading')
    try {
      const response = await fetch(`${API_BASE}/api/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: submittedCommand, context: { factory: factories[selectedFactory].name } }),
      })
      const result = await response.json()
      const firstPlan = Array.isArray(result.plan) ? result.plan[0] : null
      if (Array.isArray(result.activity) && result.activity.length) setActivity(result.activity.slice(0, 5).map(item => [item.role, item.text, item.time]))
      else setActivity(a => [[firstPlan?.role || 'Lead', firstPlan?.title || `接受任务：${submittedCommand.slice(0, 23)}`, result.mode === 'zhipu' ? '智谱刚刚返回' : '本地编排刚刚'], ...a].slice(0, 5))
    } catch {
      setActivity(a => [['Lead', `接受任务：${submittedCommand.slice(0, 23)}`, '本地模式刚刚'], ...a].slice(0, 5))
    }
    setSubmitted(true)
    setCommand('')
    setShowCommand(false)
    setBoardIndex(1)
    setCommandStatus('idle')
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Sparkles size={15} /></div><span>nightshift</span><small>factory</small></div>
      <div className="workspace-pill"><div className="workspace-avatar">L</div><div><strong>Lauren Tan</strong><span>{tr('个人工作区', 'personal workspace')}</span></div><ChevronDown size={14} /></div>
      <nav className="side-nav">
        <button className={cn('nav-item', activeView === 'factory' && 'active')} onClick={() => setActiveView('factory')}><LayoutDashboard size={17} />{tr('工厂地图', 'Factory map')}</button>
        <button className={cn('nav-item', activeView === 'activity' && 'active')} onClick={() => setActiveView('activity')}><Activity size={17} />{tr('活动流', 'Activity')}<span className="nav-badge">8</span></button>
        <button className={cn('nav-item', activeView === 'proofs' && 'active')} onClick={() => setActiveView('proofs')}><Video size={17} />{tr('验证证据', 'Proofs')}</button>
        <button className={cn('nav-item', activeView === 'repos' && 'active')} onClick={() => setActiveView('repos')}><GitPullRequest size={17} />{tr('代码仓库', 'Repositories')}</button>
      </nav>
      <div className="side-label">{tr('工作区', 'WORKSPACES')}</div>
      {factories.map((factory, i) => <button key={factory.name} className={cn('factory-nav', selectedFactory === i && 'selected')} onClick={() => { setSelectedFactory(i); setActiveView('factory') }}><span className="factory-dot" style={{ background: factory.color }} /><span>{factory.name}</span><em>{factory.agents}</em></button>)}
      <button className="new-factory" onClick={() => setShowCommand(true)}><Plus size={15} />{tr('新建工厂', 'New factory')}</button>
      <div className="sidebar-bottom"><button className="nav-item"><Settings2 size={17} />{tr('设置', 'Settings')}</button><div className="connection"><span className="pulse" />{tr('已连接 GitHub', 'Connected to GitHub')}</div></div>
    </aside>

    <main className="main-content">
      <header className="topbar"><div className="breadcrumbs"><span>{tr('工厂地图', 'Factory map')}</span><span>/</span><strong>{factories[selectedFactory].name}</strong></div><div className="top-actions"><div className="search"><Search size={14} /><span>{tr('搜索', 'Search')}</span><kbd>⌘K</kbd></div><button className="language-toggle" onClick={() => setLang(v => v === 'zh' ? 'en' : 'zh')}><span className={lang === 'zh' ? 'selected' : ''}>中</span><span>/</span><span className={lang === 'en' ? 'selected' : ''}>EN</span></button><button className="icon-button"><MessageSquare size={16} /></button><button className="user-button"><span className="user-avatar">LT</span><ChevronDown size={14} /></button></div></header>

      {activeView === 'factory' ? <>
        <section className="hero-row"><div><div className="eyebrow"><span className="live-dot" />{tr('实时工厂', 'LIVE FACTORY')}</div><h1>{factories[selectedFactory].name}<span className="slash"> / </span><span>{tr('软件交付', 'software delivery')}</span></h1><p className="subtitle">{state.subtitle}</p></div><div className="hero-actions"><button className={cn('run-button', isPlaying && 'running')} onClick={() => setIsPlaying(v => !v)}>{isPlaying ? <Pause size={15} /> : <Play size={15} />}{isPlaying ? tr('暂停运行', 'Pause run') : tr('继续运行', 'Resume run')}</button><button className="primary-button" onClick={() => setShowCommand(true)}><Command size={15} />{tr('交给工厂', 'Give it work')}</button></div></section>
        <section className="metric-strip"><Metric label={tr('已合并 PR', 'PRs merged')} value={state.merged.toLocaleString()} trend="+13x" icon={<GitPullRequest size={16} />} /><Metric label={tr('在线智能体', 'Active agents')} value={state.working} trend={tr('正在工作', 'working now')} icon={<Bot size={16} />} /><Metric label={tr('证据覆盖率', 'Proof coverage')} value="100%" trend={tr('强制要求', 'required')} icon={<ShieldCheck size={16} />} /><Metric label={tr('回滚率', 'Rollback rate')} value="0.5%" trend={tr('稳定', 'stable')} icon={<Gauge size={16} />} /></section>
        <section className="factory-map-panel"><div className="panel-head"><div><h2>{tr('工厂地图', 'Factory map')}</h2><p>{tr('智能体将意图推进到可验证合并', 'Agents move work from intent to verified merge')}</p></div><div className="panel-head-actions"><span className="run-state"><span className="pulse" />{state.working} {tr('正在工作', 'working')}</span><button className="outline-button" onClick={() => setShowCommand(true)}><Plus size={14} />{tr('添加任务', 'Add task')}</button></div></div><div className="map-canvas"><div className="goal-card"><div className="goal-top"><span><Zap size={13} /> {tr('目标', 'GOAL')}</span><small>{tr('当你入睡后', 'while you sleep')}</small></div><strong>{tr('醒来时看到修好的问题，', 'Wake up to fixed bugs,')}<br />{tr('而不是一堆报错', 'not bug reports')}</strong><div className="goal-checks"><span><Check size={12} /> {tr('每个 PR 必须有视频证据', 'Video proof required')}</span><span><Check size={12} /> {tr('敏感变更等待确认', 'Sensitive changes wait')}</span></div></div><div className="lanes">{state.lanes.map((lane, laneIndex) => <Lane key={lane.name} lane={lane} laneIndex={laneIndex} />)}</div><div className="computer-label"><span><Terminal size={13} /> {tr('计算机', 'COMPUTERS')}</span><small>{tr('4 台，每个智能体一台', '4 on, one per agent')}</small></div><div className="computer-row">{['Scout', 'Fixer 1', 'Katsu', 'Recorder'].map((agent, i) => <Computer key={agent} name={agent} index={i} />)}</div></div><div className="map-footer"><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><div className="map-meta"><span><CircleDot size={12} /> {state.approved} {tr('已批准', 'approved')}</span><span><Clock3 size={12} /> {tr('下次检查 04:32', 'next check in 04:32')}</span><button className="mini-play" onClick={() => setBoardIndex(i => (i + 1) % boardStates.length)}><ArrowUpRight size={13} />{tr('播放下一阶段', 'Step through run')}</button></div></div></section>
      </> : <ActivityView activeView={activeView} activity={activity} />}
    </main>

    <aside className="right-rail"><div className="rail-header"><div><span className="eyebrow">NIGHT SHIFT</span><h2>{tr('操作日志', 'Operator log')}</h2></div><button className="icon-button"><MoreHorizontal size={16} /></button></div><div className="operator-card"><div className="operator-icon"><Bot size={20} /></div><div><strong>{tr('工厂正在运行', 'Factory is running')}</strong><span>{tr('Lead 正在统筹', 'Lead has the wheel')}</span></div><span className="status-chip green">{tr('健康', 'healthy')}</span></div><div className="rail-section"><div className="section-title"><span>{tr('活动', 'Activity')}</span><button onClick={() => setActiveView('activity')}>{tr('查看全部', 'View all')} <ArrowUpRight size={12} /></button></div>{activity.map(([role, text, time], i) => <div className="activity-item" key={`${text}-${i}`}><span className="agent-avatar" style={{ background: agentColors[role] || '#64748b' }}>{role.slice(0, 1)}</span><div><p><strong>{role}</strong> {text}</p><span>{time}</span></div></div>)}</div><div className="rail-section"><div className="section-title"><span>{tr('审批队列', 'Approval queue')}</span><span className="queue-count">{state.waiting}</span></div><div className="approval-card"><div className="approval-icon"><AlertTriangle size={15} /></div><div><strong>{tr('2 项敏感变更', '2 sensitive changes')}</strong><span>{tr('合并前需要你的确认', 'Need your approval before merge')}</span></div><button className="small-button" onClick={() => setShowCommand(true)}>{tr('查看', 'Review')}</button></div></div><div className="rail-section agents-section"><div className="section-title"><span>{tr('在线智能体', 'Agents online')}</span><span className="online-count"><span className="pulse" />{state.working}</span></div><div className="agent-list">{Object.keys(agentColors).map((role, i) => <div className="agent-line" key={role}><span className="agent-avatar" style={{ background: agentColors[role] }}>{role.slice(0, 1)}</span><span>{role}</span><span className="agent-status">{i < 4 ? tr('工作中', 'working') : tr('空闲', 'idle')}</span></div>)}</div></div></aside>

    {showCommand && <div className="modal-backdrop" onClick={() => setShowCommand(false)}><div className="command-modal" onClick={e => e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">{tr('新指令', 'NEW DIRECTIVE')}</span><h2>{tr('这个工厂要做什么？', 'What should this factory do?')}</h2></div><button className="icon-button" onClick={() => setShowCommand(false)}><X size={18} /></button></div><div className="command-input"><span className="prompt">/poteto-mode</span><input autoFocus value={command} onChange={e => setCommand(e.target.value)} onKeyDown={e => e.key === 'Enter' && runCommand()} placeholder={tr('我要去睡觉了，天亮前把这些都合并好', "I'm going to bed. I want everything merged by morning")} /></div><div className="directive-grid"><div><span className="tiny-label">{tr('目标', 'GOAL')}</span><strong>{tr('醒来时看到修好的问题', 'Wake up to fixed bugs')}</strong></div><div><span className="tiny-label">{tr('角色', 'ROLES')}</span><strong>{tr('7 个智能体，各司其职', '7 agents, each with one job')}</strong></div><div><span className="tiny-label">{tr('流程', 'WORKFLOW')}</span><strong>{tr('发现 → 修复 → 验证', 'Found → Fixing → Proving')}</strong></div></div><div className="modal-foot"><span><ShieldCheck size={14} /> {tr('每个 PR 必须有证据', 'Proof is required for every PR')}</span><button className="primary-button" onClick={runCommand} disabled={commandStatus === 'loading'}><Rocket size={15} />{commandStatus === 'loading' ? tr('Lead 正在规划…', 'Lead is planning…') : tr('启动工厂', 'Start the factory')}</button></div></div></div>}
    {submitted && <div className="toast"><Check size={15} />Directive accepted. Lead is assigning work.<button onClick={() => setSubmitted(false)}><X size={13} /></button></div>}
  </div>
}

function Metric({ label, value, trend, icon }) { return <div className="metric"><div className="metric-icon">{icon}</div><div><span>{label}</span><strong>{value}</strong></div><em>{trend}</em></div> }
function Lane({ lane, laneIndex }) { return <div className={cn('lane', lane.name === 'Needs you' && 'needs-you')}><div className="lane-head"><span>{lane.name}</span><small>{lane.cards.length}</small></div><div className="lane-cards">{lane.cards.map(([title, role, risk], i) => <div className={cn('task-card', `risk-${risk}`)} key={`${title}-${i}`}><div className="task-title"><span className="task-spark" />{title}</div><div className="task-meta"><span className="agent-avatar mini" style={{ background: agentColors[role] || '#64748b' }}>{role.slice(0, 1)}</span><span>{role}</span><span className="task-id">#{String(501 + laneIndex * 8 + i).padStart(4, '0')}</span></div><div className="task-progress"><span style={{ width: `${34 + ((i + laneIndex) * 19) % 60}%` }} /></div></div>)}</div></div> }
function Computer({ name, index }) { return <div className="computer-card"><div className="computer-screen"><div className="screen-bar"><span /><span /><span /></div><div className="screen-lines"><i style={{ width: `${65 + index * 5}%` }} /><i style={{ width: `${44 + index * 8}%` }} /><i style={{ width: `${78 - index * 6}%` }} /><i style={{ width: `${31 + index * 7}%` }} /></div><span className="screen-pill">{index === 3 ? '0 fixed' : index === 2 ? 'ship' : 'working'}</span></div><div className="computer-meta"><span className="agent-avatar mini" style={{ background: Object.values(agentColors)[index] }}>{name.slice(0, 1)}</span><span>{name}</span><small>{index === 3 ? 'Saving the clip' : index === 2 ? 'Saying the goal back' : 'Writing the fix'}</small></div></div> }
function ActivityView({ activeView, activity }) { return <section className="activity-view"><div className="hero-row"><div><div className="eyebrow"><span className="live-dot" />{activeView.toUpperCase()}</div><h1>{activeView === 'activity' ? 'Activity stream' : activeView === 'proofs' ? 'Proof archive' : 'Repositories'}</h1><p className="subtitle">Everything your factory did while you were away.</p></div><button className="primary-button"><Plus size={15} />Create filter</button></div><div className="activity-feed">{[...activity, ['Gatekeeper', 'approved sensitive login change', '4 分钟前'], ['Builder', 'opened PR #5017', '6 分钟前'], ['Recorder', 'uploaded proof video', '8 分钟前']].map(([role, text, time], i) => <div className="feed-row" key={`${text}-${i}`}><span className="agent-avatar" style={{ background: agentColors[role] || '#64748b' }}>{role.slice(0, 1)}</span><div><strong>{role}</strong><p>{text}</p></div><time>{time}</time><button className="icon-button"><MoreHorizontal size={16} /></button></div>)}</div></section> }

createRoot(document.getElementById('root')).render(<App />)
