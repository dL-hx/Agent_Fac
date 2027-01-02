import { useState, useEffect, useEffectEvent } from 'react'
import { ChartColumn } from 'lucide-react'
import { Usage } from './Usage'
import { LayoutGrid, Users, Boxes, Clock3, CheckCheck, Activity, Settings2, Folder, ChevronsUpDown, ListChecks, Pencil } from 'lucide-react'
import { ThemeSwitch } from './Theme'
import { LanguageSwitch, useT } from './i18n'
import { SpriteLibrary } from './Sprite'
import { Board, Details } from './Board'
import { Agents } from './Agents'
import { groupTasks, remote } from './factory'
import { useRemote } from './remote'
import { useWorkspaces } from './workspaces'
import { WorkspaceMenu } from './WorkspaceMenu'
import { Models, starterModels } from './Models'
import { RunControls, TaskFlow } from './Workflow'
import { Tasks, TaskBrief, TaskEditor } from './Tasks'
import { ActivityChart, ActivityPage, ActivityTicker } from './Activity'
import { GitCommitHorizontal } from 'lucide-react'
import { Commits } from './Commits.jsx'
import { DialogProvider } from './Dialog'

function showActivity() {
  window.location.hash = 'activity'
}

function Clock() {
  const [time, setTime] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return <time className="clock">{time.toTimeString().slice(0, 5)}</time>
}

export function App() {
  const useStore = remote ? useRemote : useWorkspaces
  const store = useStore(starterModels)
  if (!store.state) return <div style={{padding:36}}>正在连接本机 CrewAI 服务… <button onClick={store.refresh}>重试</button></div>
  return <DialogProvider><Workspace {...store} /></DialogProvider>
}
function Workspace({state,dispatch,spaces,failed,offline,error}) {
  const t = useT()
  const [view, open] = useState(null)
  const tick = useEffectEvent(() => {
    if (!document.hidden) dispatch({ type: 'tick', now: Date.now(), holdTask: view?.task, holdAgent: view?.agent, editingTask: view?.edit })
  })
  useEffect(() => {
    if (remote || state.paused) return
    const timer = setInterval(() => tick(), 500)
    return () => clearInterval(timer)
  }, [state.paused])
  const [route, setRoute] = useState(() => window.location.hash.slice(1))
  const pages = {
    ...(remote && { usage: t('Token usage','Token 统计') }),
    agents: t('AI agents', 'AI 员工管理'),
    tasks: t('Tasks', '任务面板'),
    commits: t('Git commits', 'Git 提交管理'),
    factory: t('Software factory'), activity: t('Activity log','活动记录'), models: t('Configuration','配置中心'),
  }
  const page = Object.hasOwn(pages, route) ? route : 'factory'
  function navLink(name, Icon) {
    return (
      <a className={page === name ? 'icon-button current' : 'icon-button'} href={'#' + name}
        aria-current={page === name ? 'page' : undefined} aria-label={pages[name]} title={pages[name]}>
        <Icon size={19} />
      </a>
    )
  }
  useEffect(() => {
    function navigate() {
      open(null)
      setRoute(window.location.hash.slice(1))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const groups = groupTasks(state.tasks)
  const close = () => open(null)
  const approveLabel = t('Approve all', '全部批准') + ' (' + groups.Ready.length + ')'
  const approveAll = groups.Ready.length > 0 && (
    <button className="approve" title={approveLabel} aria-label={approveLabel}
      onClick={() => dispatch({ type: 'approveAll', now: Date.now() })}>
      <CheckCheck size={15} /><span>{t('Approve', '批准')}</span>{groups.Ready.length}
    </button>
  )
  return (
    <div className={remote ? "factory real" : "factory"} data-paused={state.paused}>
      <SpriteLibrary />
      <header className="topbar">
        <span className="brand"><img width="29" height="29" src="/bot.svg" alt="" />OpenBOT</span>
        <button className="ws-toggle" onClick={() => open({ spaces: true })} title={t('Workspaces','工作区')}>
          <Folder size={16} /><span>{state.workspace.name}</span><ChevronsUpDown size={14} />
        </button>
        <div className="controls">
          <LanguageSwitch />
          <ThemeSwitch />
          <Clock />
        </div>
      </header>
      <nav className="rail">
        {navLink('factory', LayoutGrid)}
        {navLink('tasks', ListChecks)}
        {navLink('commits', GitCommitHorizontal)}
        {navLink('activity', Activity)}
        {remote && navLink('usage', ChartColumn)}
        {navLink('agents', Users)}
        <span className="rail-end">{navLink('models', Settings2)}</span>
      </nav>
      <main key={state.workspace.id}>
        <div className="board-heading">
          <div>
            <h1>{pages[page]}</h1>
            {page === 'commits' ? <div className="metadata">
              <span>GitHub · {remote ? t('Server pushes', '服务端推送') : t('Simulation', '模拟运行')}</span>
              <span className="mock-badge">{remote ? t('Server-side credentials', '凭据保存在服务端') : t('Local only', '仅保存在浏览器')}</span>
            </div> : <div className="metadata">
              <span><Users size={14} />{state.crew.filter(a => !a.archived).length} {t('agents')}</span>
              <span className="source-count"><Boxes size={14} />{state.sources.length} {t('sources')}</span>
              <span><Clock3 size={14} />{state.paused ? t('Paused','已暂停') : t('On a schedule')}</span>
              <span className="mock-badge">{remote ? 'CrewAI 驱动' : t('Simulation', '模拟运行')}</span>
            </div>}
          </div>
          {!['usage','models','commits','agents'].includes(page) && <RunControls state={state} dispatch={dispatch} open={open} />}
        </div>
        {page === 'agents' && <Agents state={state} dispatch={dispatch} open={open} />}
        {page === 'models' && <Models state={state} dispatch={dispatch} />}
        {page === 'usage' && <Usage state={state} />}
        {page === 'commits' && <Commits state={state} dispatch={dispatch} />}

        {page === 'tasks' && <Tasks state={state} open={open} />}
        {page === 'activity' && <ActivityPage state={state} open={open} />}
        {page === 'factory' && (
          <>
            <Board state={state} groups={groups} open={open} actions={approveAll}>
              <ActivityChart state={state} onClick={showActivity} />
            </Board>
            <ActivityTicker state={state} onClick={showActivity} />
          </>
        )}
      </main>
      {(offline || error) && <p className="save-error" role="alert">{offline ? '连接中断，正在重连，写入已停用' : error}</p>}
      {failed && <p className="save-error" role="alert">{t('Browser storage unavailable. Changes are temporary.', '无法保存到浏览器，本次修改仅临时有效。')}</p>}
      {view?.spaces && <WorkspaceMenu state={state} spaces={spaces} dispatch={dispatch} close={close} />}
      {(view?.create || (view?.edit && state.tasks.some(item => item.id === view.edit))) && (
        <TaskEditor key={view.edit ?? 'new'} state={state} task={state.tasks.find(item => item.id === view.edit)}
          dispatch={dispatch} open={open} close={close} />
      )}
      {(view?.agent != null || view?.task != null) && (
        <Details state={state} view={view} open={open} close={close}
          actions={task => <>
            {task.phase !== 'done' && (
              <button className="secondary edit-button" onClick={() => open({ edit: task.id })}>
                <Pencil size={14} />{t('Edit task','编辑任务')}
              </button>
            )}
            <TaskFlow task={task} dispatch={dispatch} close={close}>
              <TaskBrief task={task} state={state} />
            </TaskFlow>
          </>} />
      )}
    </div>
  )
}
