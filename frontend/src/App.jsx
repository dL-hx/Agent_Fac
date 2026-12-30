import { useEffect, useState } from 'react'
import { ChevronDown, MessageSquare, Search } from 'lucide-react'
import { CommandModal } from './components/CommandModal'
import { FactoryMap } from './components/FactoryMap'
import { Sidebar } from './components/Sidebar'
import { ActivityPage } from './pages/ActivityPage'
import { CrewPage } from './pages/CrewPage'
import { ProofsPage } from './pages/ProofsPage'
import { RepositoriesPage } from './pages/RepositoriesPage'
import { SettingsPage } from './pages/SettingsPage'
import './task-execution.css'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'
const emptyState = { working: 0, waiting: 0, approved: 0, merged: 0, subtitle: 'Software factory · loading service state', lanes: [] }
const routes = ['factory', 'activity', 'proofs', 'repositories', 'crew', 'settings']

function routeFromPath() {
  const value = window.location.pathname.split('/')[1]
  return routes.includes(value) ? value : 'factory'
}

function routeLabel(route, tr) {
  const labels = { factory: ['软件工厂', 'Software factory'], activity: ['活动流', 'Activity'], proofs: ['验证证据', 'Proofs'], repositories: ['代码仓库', 'Repositories'], crew: ['AI 员工', 'Crew'], settings: ['设置', 'Settings'] }
  return tr(...labels[route])
}

export default function App() {
  const [lang, setLang] = useState('zh')
  const [route, setRoute] = useState(routeFromPath)
  const [showCommand, setShowCommand] = useState(false)
  const [command, setCommand] = useState('')
  const [commandStatus, setCommandStatus] = useState('idle')
  const [factoryState, setFactoryState] = useState(null)
  const [notice, setNotice] = useState('')
  const tr = (zh, en) => lang === 'zh' ? zh : en
  const state = factoryState || emptyState

  useEffect(() => {
    const onPopState = () => setRoute(routeFromPath())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
  useEffect(() => {
    fetch(`${API_BASE}/api/factory/state`).then(response => response.ok ? response.json() : null).then(value => value && setFactoryState(value)).catch(() => undefined)
  }, [])

  function navigate(nextRoute) {
    window.history.pushState({}, '', `/${nextRoute}`)
    setRoute(nextRoute)
  }
  function showResult(message) {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3200)
  }
  async function submitCommand() {
    const submittedCommand = command.trim()
    if (!submittedCommand) return
    setCommandStatus('loading')
    try {
      const response = await fetch(`${API_BASE}/api/command`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: submittedCommand }) })
      const result = await response.json()
      if (result.state) setFactoryState(result.state)
      if (result.message) showResult(result.message)
    } finally {
      setCommand('')
      setShowCommand(false)
      setCommandStatus('idle')
    }
  }
  async function advanceTask(taskKey, lane, mode = 'normal') {
    const action = mode === 'browser' ? 'browser-execute' : lane === 'Ready' ? 'approve' : 'execute'
    const response = await fetch(`${API_BASE}/api/tasks/${taskKey}/${action}`, { method: 'POST' })
    const result = await response.json()
    if (result.state) setFactoryState(result.state)
    showResult(result.ok ? (action === 'approve' ? tr('任务已审批并发货。', 'Task approved and shipped.') : tr('执行完成，等待审批。', 'Execution completed. Waiting for approval.')) : (result.message || tr('操作失败。', 'Action failed.')))
  }
  async function executeTask(taskKey) {
    const response = await fetch(`${API_BASE}/api/tasks/${taskKey}/execute`, { method: 'POST' })
    const result = await response.json()
    if (result.state) setFactoryState(result.state)
    showResult(result.ok ? tr('任务执行完成，等待审批。', 'Execution completed. Waiting for approval.') : (result.message || tr('任务执行失败。', 'Execution failed.')))
  }
  async function approveTask(taskKey) {
    const response = await fetch(`${API_BASE}/api/tasks/${taskKey}/approve`, { method: 'POST' })
    const result = await response.json()
    if (result.state) setFactoryState(result.state)
    showResult(result.ok ? tr('任务已审批并发货。', 'Task approved and shipped.') : (result.message || tr('审批失败。', 'Approval failed.')))
  }
  async function reviewTask(taskKey) {
    const response = await fetch(`${API_BASE}/api/tasks/${taskKey}/review`, { method: 'POST' })
    const result = await response.json()
    if (!result.ok || !result.review) {
      showResult(result.message || tr('?????', 'Review failed.'))
      return
    }
    const review = result.review
    const details = review.approved ? review.summary : `${review.summary} ${review.changes?.slice(0, 2).join('?') || ''}`
    showResult(`${review.approved ? tr('AI ????', 'AI recommends approval') : tr('AI ?????', 'AI requests changes')}: ${details}`)
  }
  async function workspaceTask(taskKey) {
    const response = await fetch(`${API_BASE}/api/tasks/${taskKey}/workspace-execute`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) })
    const result = await response.json()
    if (result.state) setFactoryState(result.state)
    showResult(result.ok ? tr('本地工作区测试完成，等待审批。', 'Workspace test completed. Waiting for approval.') : (result.message || tr('本地 Worker 未启用或执行失败。', 'Local worker is disabled or failed.')))
  }

  const content = route === 'activity' ? <ActivityPage tr={tr} /> : route === 'proofs' ? <ProofsPage tr={tr} /> : route === 'repositories' ? <RepositoriesPage tr={tr} /> : route === 'crew' ? <CrewPage tr={tr} /> : route === 'settings' ? <SettingsPage tr={tr} /> : <FactoryMap state={state} openCommand={() => setShowCommand(true)} onAdvanceTask={advanceTask} onExecuteTask={executeTask} onApproveTask={approveTask} onWorkspaceTask={workspaceTask} onReview={reviewTask} tr={tr} />
  return <div className="app-shell">
    <Sidebar route={route} onNavigate={navigate} tr={tr} />
    <main className="main-content">
      <header className="topbar"><div className="product-header"><span className="window-dots"><i /><i /><i /></span><div className="product-name">OpenBOT</div><span className="product-url">openbot.run</span></div><div className="top-actions"><div className="search"><Search size={14} /><span>{tr('搜索', 'Search')}</span><kbd>⌘K</kbd></div><button className="language-toggle" onClick={() => setLang(value => value === 'zh' ? 'en' : 'zh')}><span className={lang === 'zh' ? 'selected' : ''}>中</span><span>/</span><span className={lang === 'en' ? 'selected' : ''}>EN</span></button><button className="icon-button"><MessageSquare size={16} /></button><button className="user-button"><span className="user-avatar">LT</span><ChevronDown size={14} /></button></div></header>
      <div className="factory-toolbar"><div className="toolbar-tabs"><button className="toolbar-tab active">{routeLabel(route, tr)}</button></div><div className="toolbar-meta"><span>{tr('3 个来源', '3 sources')}</span><span>·</span><span>{tr('按计划运行', 'On a schedule')}</span><span className="night-clock">◷ 04:30</span></div></div>
      {content}
    </main>
    {showCommand && <CommandModal command={command} setCommand={setCommand} onClose={() => setShowCommand(false)} onSubmit={submitCommand} status={commandStatus} tr={tr} />}
    {notice && <div className="toast"><span className="toast-mark">✓</span>{notice}</div>}
  </div>
}
