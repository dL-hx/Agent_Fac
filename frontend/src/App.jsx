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

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'
const emptyState = { working: 0, waiting: 0, approved: 0, merged: 0, subtitle: 'Software factory · loading service state', lanes: [] }

function routeFromPath() {
  const value = window.location.pathname.split('/')[1]
  return ['factory', 'activity', 'proofs', 'repositories', 'crew', 'settings'].includes(value) ? value : 'factory'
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
  const tr = (zh, en) => lang === 'zh' ? zh : en
  const state = factoryState || emptyState

  useEffect(() => { const onPopState = () => setRoute(routeFromPath()); window.addEventListener('popstate', onPopState); return () => window.removeEventListener('popstate', onPopState) }, [])
  useEffect(() => { fetch(`${API_BASE}/api/factory/state`).then(response => response.ok ? response.json() : null).then(value => value && setFactoryState(value)).catch(() => undefined) }, [])

  function navigate(nextRoute) { window.history.pushState({}, '', `/${nextRoute}`); setRoute(nextRoute) }
  async function submitCommand() {
    const submittedCommand = command.trim()
    if (!submittedCommand) return
    setCommandStatus('loading')
    try {
      const response = await fetch(`${API_BASE}/api/command`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: submittedCommand }) })
      const result = await response.json()
      if (result.state) setFactoryState(result.state)
    } finally { setCommand(''); setShowCommand(false); setCommandStatus('idle') }
  }
  async function advanceTask(taskKey) {
    const response = await fetch(`${API_BASE}/api/tasks/${taskKey}/advance`, { method: 'POST' })
    if (response.ok) { const result = await response.json(); if (result.state) setFactoryState(result.state) }
  }

  const content = route === 'factory' ? <FactoryMap state={state} openCommand={() => setShowCommand(true)} onAdvanceTask={advanceTask} tr={tr} /> : route === 'activity' ? <ActivityPage tr={tr} /> : route === 'proofs' ? <ProofsPage tr={tr} /> : route === 'repositories' ? <RepositoriesPage tr={tr} /> : route === 'crew' ? <CrewPage tr={tr} /> : <SettingsPage tr={tr} />
  return <div className="app-shell"><Sidebar route={route} onNavigate={navigate} tr={tr} /><main className="main-content"><header className="topbar"><div className="product-header"><span className="window-dots"><i /><i /><i /></span><div className="product-name">OpenBOT</div><span className="product-url">openbot.run</span></div><div className="top-actions"><div className="search"><Search size={14} /><span>{tr('搜索', 'Search')}</span><kbd>⌘K</kbd></div><button className="language-toggle" onClick={() => setLang(value => value === 'zh' ? 'en' : 'zh')}><span className={lang === 'zh' ? 'selected' : ''}>中</span><span>/</span><span className={lang === 'en' ? 'selected' : ''}>EN</span></button><button className="icon-button"><MessageSquare size={16} /></button><button className="user-button"><span className="user-avatar">LT</span><ChevronDown size={14} /></button></div></header><div className="factory-toolbar"><div className="toolbar-tabs"><button className="toolbar-tab active">{routeLabel(route, tr)}</button></div><div className="toolbar-meta"><span>{tr('3 个来源', '3 sources')}</span><span>⌘</span><span>{tr('按计划运行', 'On a schedule')}</span><span className="night-clock">☾ 04:30</span></div></div>{content}</main>{showCommand && <CommandModal command={command} setCommand={setCommand} onClose={() => setShowCommand(false)} onSubmit={submitCommand} status={commandStatus} tr={tr} />}</div>
}
