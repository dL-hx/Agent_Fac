import { useEffect, useState } from 'react'
import { ChevronDown, MessageSquare, Search, X } from 'lucide-react'
import { CommandModal } from './components/CommandModal'
import { FactoryMap } from './components/FactoryMap'
import { Sidebar } from './components/Sidebar'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'
const emptyState = { working: 0, waiting: 0, approved: 0, merged: 0, subtitle: 'Software factory · loading service state', lanes: [] }

export default function App() {
  const [lang, setLang] = useState('zh')
  const [showCommand, setShowCommand] = useState(false)
  const [command, setCommand] = useState('')
  const [commandStatus, setCommandStatus] = useState('idle')
  const [submitted, setSubmitted] = useState(false)
  const [factoryState, setFactoryState] = useState(null)
  const tr = (zh, en) => lang === 'zh' ? zh : en
  const state = factoryState || emptyState

  useEffect(() => {
    fetch(`${API_BASE}/api/factory/state`).then(response => response.ok ? response.json() : null).then(value => value && setFactoryState(value)).catch(() => undefined)
  }, [])

  async function submitCommand() {
    const submittedCommand = command.trim()
    if (!submittedCommand) return
    setCommandStatus('loading')
    try {
      const response = await fetch(`${API_BASE}/api/command`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: submittedCommand }) })
      const result = await response.json()
      if (result.state) setFactoryState(result.state)
    } finally {
      setCommand('')
      setShowCommand(false)
      setSubmitted(true)
      setCommandStatus('idle')
    }
  }

  async function advanceTask(taskKey) {
    const response = await fetch(`${API_BASE}/api/tasks/${taskKey}/advance`, { method: 'POST' })
    if (!response.ok) return
    const result = await response.json()
    if (result.state) setFactoryState(result.state)
    setSubmitted(true)
  }

  return <div className="app-shell"><Sidebar tr={tr} /><main className="main-content"><header className="topbar"><div className="product-header"><span className="window-dots"><i /><i /><i /></span><div className="product-name">OpenBOT</div><span className="product-url">openbot.run</span></div><div className="top-actions"><div className="search"><Search size={14} /><span>{tr('搜索', 'Search')}</span><kbd>⌘K</kbd></div><button className="language-toggle" onClick={() => setLang(value => value === 'zh' ? 'en' : 'zh')}><span className={lang === 'zh' ? 'selected' : ''}>中</span><span>/</span><span className={lang === 'en' ? 'selected' : ''}>EN</span></button><button className="icon-button"><MessageSquare size={16} /></button><button className="user-button"><span className="user-avatar">LT</span><ChevronDown size={14} /></button></div></header><div className="factory-toolbar"><div className="toolbar-tabs"><button className="toolbar-tab active">{tr('软件工厂', 'Software factory')}</button></div><div className="toolbar-meta"><span>{tr('3 个来源', '3 sources')}</span><span>⌘</span><span>{tr('按计划运行', 'On a schedule')}</span><span className="night-clock">☾ 04:30</span></div></div><FactoryMap state={state} openCommand={() => setShowCommand(true)} onAdvanceTask={advanceTask} tr={tr} /></main>{showCommand && <CommandModal command={command} setCommand={setCommand} onClose={() => setShowCommand(false)} onSubmit={submitCommand} status={commandStatus} tr={tr} />}{submitted && <div className="toast"><span className="toast-mark">✓</span>{tr('状态已写入服务端。', 'State saved to the service.')}<button onClick={() => setSubmitted(false)}><X size={13} /></button></div>}</div>
}
