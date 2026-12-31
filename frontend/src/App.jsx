import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, MessageSquare, Search, Sun, Moon } from 'lucide-react'
import { ActivityRail } from './components/ActivityRail'
import { CommandModal } from './components/CommandModal'
import { FactoryMap } from './components/FactoryMap'
import { Sidebar } from './components/Sidebar'
import { ActivityPage } from './pages/ActivityPage'
import { CrewPage } from './pages/CrewPage'
import { ProofsPage } from './pages/ProofsPage'
import { RepositoriesPage } from './pages/RepositoriesPage'
import { SettingsPage } from './pages/SettingsPage'
import { OneBotPage } from './pages/OneBotPage'
import { TaskCenterPage } from './pages/TaskCenterPage'
import { ConversationPage } from './pages/ConversationPage'
import { apiFetch } from './lib/api'
import './task-execution.css'
import './factory-workspace.css'
import './auto-execute.css'

const emptyState = { working: 0, waiting: 0, approved: 0, merged: 0, cards_moved: 0, worker_enabled: false, subtitle: 'Software factory · loading service state', lanes: [] }
const routes = ['factory', 'tasks', 'conversation', 'onebot', 'activity', 'proofs', 'repositories', 'crew', 'settings']

function routeFromPath() {
  const value = window.location.pathname.split('/')[1]
  return routes.includes(value) ? value : 'factory'
}

function routeLabel(route, tr) {
  const labels = { factory: ['软件工厂', 'Software factory'], tasks: ['任务中心', 'Task center'], conversation: ['对话工作区', 'Conversation'], onebot: ['OneBot 面板', 'OneBot panel'], activity: ['活动流', 'Activity'], proofs: ['验证证据', 'Proofs'], repositories: ['代码仓库', 'Repositories'], crew: ['AI 员工', 'Crew'], settings: ['设置', 'Settings'] }
  return tr(...labels[route])
}

export default function App() {
  const [lang, setLang] = useState('zh')
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('openbot-theme') || 'light' } catch { return 'light' }
  })
  const [route, setRoute] = useState(routeFromPath)
  const [showCommand, setShowCommand] = useState(false)
  const [command, setCommand] = useState('')
  const [commandStatus, setCommandStatus] = useState('idle')
  const [autoExecute, setAutoExecute] = useState(true)
  const [factoryState, setFactoryState] = useState(null)
  const [activity, setActivity] = useState([])
  const [workerStatus, setWorkerStatus] = useState(null)
  const [notice, setNotice] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const tr = (zh, en) => lang === 'zh' ? zh : en
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('openbot-theme', theme) } catch {}
  }, [theme])
  const state = factoryState || emptyState

  function showResult(message) {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3200)
  }
  async function refresh() {
    try {
      const [nextState, nextActivity, nextWorker] = await Promise.all([apiFetch('/api/factory/state'), apiFetch('/api/activity'), apiFetch('/api/worker/status')])
      setFactoryState(nextState)
      setActivity(nextActivity)
      setWorkerStatus(nextWorker)
    } catch (error) { showResult(error.message) }
  }
  useEffect(() => {
    const onPopState = () => setRoute(routeFromPath())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, 15000)
    return () => window.clearInterval(timer)
  }, [])
  function navigate(nextRoute) {
    window.history.pushState({}, '', `/${nextRoute}`)
    setRoute(nextRoute)
  }
  async function submitCommand() {
    const submittedCommand = command.trim()
    if (!submittedCommand) return
    setCommandStatus('loading')
    try {
      const result = await apiFetch('/api/command', { method: 'POST', body: JSON.stringify({ command: submittedCommand, context: { auto_execute: autoExecute } }) })
      if (result.state) setFactoryState(result.state)
      showResult(result.message || tr('任务已创建。', 'Tasks created.'))
      await refresh()
    } catch (error) { showResult(error.message) }
    finally { setCommand(''); setShowCommand(false); setCommandStatus('idle') }
  }
  async function advanceTask(taskKey, lane, mode = 'normal') {
    const action = mode === 'browser' ? 'browser-execute' : lane === 'Ready' ? 'approve' : 'execute'
    try {
      const result = await apiFetch(`/api/tasks/${taskKey}/${action}`, { method: 'POST', body: mode === 'browser' ? JSON.stringify({ steps: [] }) : undefined })
      if (result.state) setFactoryState(result.state)
      showResult(result.ok ? (action === 'approve' ? tr('任务已审批并发货。', 'Task approved and shipped.') : tr('执行完成，等待审批。', 'Execution completed. Waiting for approval.')) : (result.message || tr('操作失败。', 'Action failed.')))
      await refresh()
    } catch (error) { showResult(error.message) }
  }
  async function reviewTask(taskKey) {
    try {
      const result = await apiFetch(`/api/tasks/${taskKey}/review`, { method: 'POST' })
      if (!result.ok || !result.review) throw new Error(result.message || tr('审核失败。', 'Review failed.'))
      const review = result.review
      const details = review.approved ? review.summary : `${review.summary} ${(review.changes || []).slice(0, 2).join('；')}`
      showResult(`${review.approved ? tr('AI 建议通过', 'AI recommends approval') : tr('AI 建议修改', 'AI requests changes')}: ${details}`)
      await refresh()
    } catch (error) { showResult(error.message) }
  }
  async function workspaceTask(taskKey) {
    try {
      const result = await apiFetch(`/api/tasks/${taskKey}/workspace-execute`, { method: 'POST', body: JSON.stringify({ test_command: import.meta.env.VITE_TEST_COMMAND || 'npm --prefix frontend test' }) })
      if (result.state) setFactoryState(result.state)
      showResult(result.ok ? tr('本地工作区测试完成，等待审批。', 'Workspace test completed. Waiting for approval.') : (result.message || tr('本地 Worker 未启用或执行失败。', 'Local worker is disabled or failed.')))
      await refresh()
    } catch (error) { showResult(error.message) }
  }
  async function publishGithub(taskKey) {
    try {
      const result = await apiFetch(`/api/tasks/${taskKey}/github/publish`, { method: 'POST', body: JSON.stringify({ confirmation: 'PUBLISH', push: true, create_pr: true, commit_changes: true, include_all_changes: true }) })
      showResult(result.ok ? tr('已推送 GitHub 并创建 Pull Request。', 'Pushed to GitHub and created a pull request.') : (result.message || tr('GitHub 发布未完成。', 'GitHub publish did not complete.')))
      await refresh()
    } catch (error) { showResult(error.message) }
  }
  const content = route === 'onebot' ? <OneBotPage tr={tr} /> : route === 'tasks' ? <TaskCenterPage state={state} searchQuery={searchQuery} onAdvanceTask={advanceTask} onWorkspaceTask={workspaceTask} onReview={reviewTask} onPublishGithub={publishGithub} tr={tr} /> : route === 'conversation' ? <ConversationPage state={state} onAdvanceTask={advanceTask} onWorkspaceTask={workspaceTask} onReview={reviewTask} tr={tr} /> : route === 'activity' ? <ActivityPage tr={tr} /> : route === 'proofs' ? <ProofsPage tr={tr} /> : route === 'repositories' ? <RepositoriesPage tr={tr} /> : route === 'crew' ? <CrewPage tr={tr} workerStatus={workerStatus} /> : route === 'settings' ? <SettingsPage tr={tr} workerStatus={workerStatus} /> : <FactoryMap state={state} searchQuery={searchQuery} openCommand={() => setShowCommand(true)} onAdvanceTask={advanceTask} onWorkspaceTask={workspaceTask} onReview={reviewTask} onRefresh={refresh} tr={tr} />
  const rail = useMemo(() => <ActivityRail activity={activity} state={state} setActiveView={navigate} openCommand={() => setShowCommand(true)} tr={tr} />, [activity, state, route, lang])
  return <div className="app-shell" data-theme={theme}>
    <Sidebar route={route} onNavigate={navigate} tr={tr} />
    <main className="main-content">
      <header className="topbar"><div className="product-header"><span className="window-dots"><i /><i /><i /></span><div className="product-name">OpenBOT</div><span className="product-url">openbot.run</span></div><div className="top-actions"><label className="search"><Search size={14} /><input aria-label={tr('搜索任务', 'Search tasks')} value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder={tr('搜索', 'Search')} /><kbd>⌘K</kbd></label><button className="theme-toggle" type="button" aria-label={theme === 'light' ? tr('切换到黑色主体', 'Switch to dark theme') : tr('切换到白色主题', 'Switch to light theme')} aria-pressed={theme === 'dark'} onClick={() => setTheme(value => value === 'light' ? 'dark' : 'light')}><span className="theme-toggle-icon">{theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}</span><span>{theme === 'light' ? tr('黑色主体', 'Dark') : tr('白色主题', 'Light')}</span></button><button className="language-toggle" onClick={() => setLang(value => value === 'zh' ? 'en' : 'zh')}><span className={lang === 'zh' ? 'selected' : ''}>中</span><span>/</span><span className={lang === 'en' ? 'selected' : ''}>EN</span></button><button className="icon-button" aria-label={tr('查看活动', 'View activity')} onClick={() => navigate('activity')}><MessageSquare size={16} /></button><div className="user-menu"><button className="user-button" onClick={() => setUserMenuOpen(value => !value)}><span className="user-avatar">LT</span><ChevronDown size={14} /></button>{userMenuOpen && <div className="user-popover"><button onClick={() => navigate('settings')}>{tr('账户设置', 'Account settings')}</button></div>}</div></div></header>
      <div className="factory-toolbar"><div className="toolbar-tabs"><button className="toolbar-tab active">{routeLabel(route, tr)}</button></div><div className="toolbar-meta"><span>{workerStatus?.workspace_ok ? tr('工作区已连接', 'Workspace connected') : tr('本地模式', 'Local mode')}</span><span>·</span><span>{workerStatus?.enabled ? tr('Worker 已启用', 'Worker enabled') : tr('手动运行', 'Manual mode')}</span></div></div>
      {content}
    </main>
    {route === 'factory' && rail}
    {showCommand && <CommandModal command={command} setCommand={setCommand} autoExecute={autoExecute} setAutoExecute={setAutoExecute} onClose={() => setShowCommand(false)} onSubmit={submitCommand} status={commandStatus} workerEnabled={workerStatus?.enabled} tr={tr} />}
    {notice && <div className="toast"><span className="toast-mark">✓</span>{notice}</div>}
  </div>
}
