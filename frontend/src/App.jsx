import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, ChevronDown, MessageSquare, Search, X } from 'lucide-react'
import { ActivityRail } from './components/ActivityRail'
import { CommandModal } from './components/CommandModal'
import { FactoryMap } from './components/FactoryMap'
import { Sidebar } from './components/Sidebar'
import { boardStates, factories } from './data/factory'
import { cn } from './lib/cn'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export default function App() {
  const [lang, setLang] = useState('zh')
  const [activeView, setActiveView] = useState('factory')
  const [selectedFactory, setSelectedFactory] = useState(0)
  const [boardIndex, setBoardIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(true)
  const [showCommand, setShowCommand] = useState(false)
  const [command, setCommand] = useState('')
  const [commandStatus, setCommandStatus] = useState('idle')
  const [submitted, setSubmitted] = useState(false)
  const [selectedTask, setSelectedTask] = useState(null)
  const [serverFactoryState, setServerFactoryState] = useState(null)
  const [activity, setActivity] = useState([
    ['Lead', '拆分了 4 个任务', '刚刚'], ['App tester', '打开真实应用回归', '1 分钟前'], ['Recorder', '保存了验证视频', '2 分钟前'], ['Reviewer', '发现 1 个边界条件', '3 分钟前'],
  ])
  const state = serverFactoryState || boardStates[boardIndex]
  const tr = (zh, en) => lang === 'zh' ? zh : en

  useEffect(() => {
    if (!isPlaying) return undefined
    const timer = setInterval(() => setBoardIndex(index => (index + 1) % boardStates.length), 4200)
    return () => clearInterval(timer)
  }, [isPlaying])

  useEffect(() => {
    fetch(`${API_BASE}/api/activity`).then(response => response.ok ? response.json() : []).then(items => {
      if (Array.isArray(items) && items.length) setActivity(items.slice(0, 5).map(item => [item.role, item.text, item.time]))
    }).catch(() => undefined)
  }, [])

  useEffect(() => {
    fetch(`${API_BASE}/api/factory/state`).then(response => response.ok ? response.json() : null).then(value => value && setServerFactoryState(value)).catch(() => undefined)
  }, [])

  async function submitCommand() {
    const submittedCommand = command.trim()
    if (!submittedCommand) return
    setCommandStatus('loading')
    try {
      const response = await fetch(`${API_BASE}/api/command`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: submittedCommand, context: { factory: factories[selectedFactory].name } }) })
      const result = await response.json()
      if (Array.isArray(result.activity) && result.activity.length) setActivity(result.activity.slice(0, 5).map(item => [item.role, item.text, item.time]))
    } catch {
      setActivity(items => [['Lead', `接受任务：${submittedCommand.slice(0, 23)}`, '本地编排刚刚'], ...items].slice(0, 5))
    }
    setCommand('')
    setShowCommand(false)
    setSubmitted(true)
    setBoardIndex(1)
    setCommandStatus('idle')
  }

  async function advanceTask(taskKey) {
    const response = await fetch(`${API_BASE}/api/tasks/${taskKey}/advance`, { method: 'POST' })
    if (!response.ok) return
    const result = await response.json()
    if (result.state) setServerFactoryState(result.state)
    if (Array.isArray(result.activity)) setActivity(result.activity.slice(0, 5).map(item => [item.role, item.text, item.time]))
    setSelectedTask(null)
  }

  return <div className="app-shell">
    <Sidebar activeView={activeView} selectedFactory={selectedFactory} setActiveView={setActiveView} setSelectedFactory={setSelectedFactory} openCommand={() => setShowCommand(true)} tr={tr} />
    <main className="main-content">
      <header className="topbar"><div className="product-header"><span className="window-dots"><i /><i /><i /></span><div className="product-name">OpenBOT</div><span className="product-url">openbot.run</span></div><div className="top-actions"><div className="search"><Search size={14} /><span>{tr('搜索', 'Search')}</span><kbd>⌘K</kbd></div><button className="language-toggle" onClick={() => setLang(value => value === 'zh' ? 'en' : 'zh')}><span className={lang === 'zh' ? 'selected' : ''}>中</span><span>/</span><span className={lang === 'en' ? 'selected' : ''}>EN</span></button><button className="icon-button"><MessageSquare size={16} /></button><button className="user-button"><span className="user-avatar">LT</span><ChevronDown size={14} /></button></div></header>
      <div className="factory-toolbar"><div className="toolbar-tabs"><button className="toolbar-tab active">{tr('软件工厂', 'Software factory')}</button><button className="toolbar-tab">{tr('运行日志', 'Run log')}</button></div><div className="toolbar-meta"><span>{tr('3 个来源', '3 sources')}</span><span>⌘</span><span>{tr('按计划运行', 'On a schedule')}</span><span className="night-clock">☾ 04:30</span></div></div>
      {activeView === 'factory' ? <FactoryMap selectedFactory={selectedFactory} state={state} isPlaying={isPlaying} setIsPlaying={setIsPlaying} openCommand={() => setShowCommand(true)} boardIndex={boardIndex} setBoardIndex={setBoardIndex} onSelectTask={setSelectedTask} tr={tr} /> : <ActivityView activeView={activeView} activity={activity} tr={tr} />}
    </main>
    <ActivityRail activity={activity} state={state} setActiveView={setActiveView} openCommand={() => setShowCommand(true)} tr={tr} />
    {showCommand && <CommandModal command={command} setCommand={setCommand} onClose={() => setShowCommand(false)} onSubmit={submitCommand} status={commandStatus} tr={tr} />}
    {selectedTask && <TaskDrawer task={selectedTask} onClose={() => setSelectedTask(null)} onAdvance={() => advanceTask(selectedTask.id)} tr={tr} />}
    {submitted && <div className="toast"><span className="toast-mark">✓</span>{tr('指令已接受，Lead 正在分配任务。', 'Directive accepted. Lead is assigning work.')}<button onClick={() => setSubmitted(false)}><X size={13} /></button></div>}
  </div>
}

function ActivityView({ activeView, activity, tr }) {
  return <section className="activity-view"><div className="hero-row"><div><div className="eyebrow"><span className="live-dot" />{activeView.toUpperCase()}</div><h1>{activeView === 'activity' ? tr('活动流', 'Activity stream') : activeView === 'proofs' ? tr('验证证据', 'Proof archive') : tr('代码仓库', 'Repositories')}</h1><p className="subtitle">{tr('查看工厂完成的全部工作。', 'Everything your factory did while you were away.')}</p></div><button className="primary-button"><ArrowUpRight size={15} />{tr('创建筛选', 'Create filter')}</button></div><div className="activity-feed">{[...activity, ['Gatekeeper', 'approved sensitive login change', '4 分钟前'], ['Builder', 'opened PR #5017', '6 分钟前'], ['Recorder', 'uploaded proof video', '8 分钟前']].map(([role, text, time], index) => <div className="feed-row" key={`${text}-${index}`}><span className="agent-avatar">{role.slice(0, 1)}</span><div><strong>{role}</strong><p>{text}</p></div><time>{time}</time></div>)}</div></section>
}

function TaskDrawer({ task, onClose, onAdvance, tr }) {
  const shipped = task.lane === 'Shipped'
  return <div className="drawer-backdrop" onClick={onClose}><aside className="task-drawer" onClick={event => event.stopPropagation()}><div className="drawer-head"><div><span className="eyebrow">TASK #{task.id}</span><h2>{task.title}</h2></div><button className="icon-button" onClick={onClose}><X size={18} /></button></div><div className="drawer-status"><span className={cn('status-chip', task.risk === 'high' ? 'amber' : 'green')}>{task.risk === 'high' ? tr('敏感变更', 'sensitive') : tr('可自动合并', 'auto-merge')}</span><span>{task.lane}</span></div><div className="drawer-block"><span className="tiny-label">{tr('负责人', 'OWNER')}</span><strong>{task.role}</strong></div><div className="drawer-block"><span className="tiny-label">{tr('验收标准', 'ACCEPTANCE')}</span><strong>{tr('通过真实应用验证，并保存视频证据。', 'Verify in the real app and save video proof.')}</strong></div><div className="drawer-timeline"><div className="timeline-item done"><span>✓</span><div><strong>{tr('任务已拆分', 'Task planned')}</strong><small>Lead · 2 分钟前</small></div></div><div className="timeline-item active"><span>•</span><div><strong>{shipped ? tr('已完成并发货', 'Shipped successfully') : tr('智能体正在处理', 'Agent is working')}</strong><small>{task.role} · now</small></div></div><div className="timeline-item"><span>○</span><div><strong>{shipped ? tr('继续领取下一张卡', 'Take the next card') : tr('等待验证证据', 'Waiting for proof')}</strong><small>{shipped ? tr('Crew 已准备好', 'Crew is ready') : tr('由 App tester 完成', 'App tester will complete')}</small></div></div></div><button className="primary-button drawer-action" onClick={onAdvance} disabled={shipped}>{shipped ? tr('已发货', 'Shipped') : task.lane === 'Ready' ? tr('批准并发货', 'Approve and ship') : tr('推进到下一阶段', 'Advance to next stage')}</button></aside></div>
}
