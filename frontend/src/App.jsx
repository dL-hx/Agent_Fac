import { useState, useEffect, useEffectEvent } from 'react'
import { LayoutGrid, Users, Boxes, Clock3, CheckCheck, Activity, Settings2, Folder, ChevronsUpDown, ListChecks, Pencil } from 'lucide-react'
import { ThemeSwitch } from './Theme'
import { LanguageSwitch, useT } from './i18n'
import { SpriteLibrary } from './Sprite'
import { Board, Details, CrewList } from './Board'
import { crew, groupTasks } from './factory'
import { useWorkspaces } from './workspaces'
import { WorkspaceMenu } from './WorkspaceMenu'
import { Models, starterModels } from './Models'
import { RunControls, TaskFlow } from './Workflow'
import { Tasks, TaskBrief, TaskEditor } from './Tasks'
import { ActivityChart, ActivityPage, ActivityTicker } from './Activity'
import { GitCommitHorizontal } from 'lucide-react'
import { Commits } from './Commits.jsx'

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
  const t = useT()
  const { state, dispatch, spaces, failed } = useWorkspaces(starterModels)
  const [view, open] = useState(null)
  const tick = useEffectEvent(() => {
    if (!document.hidden) dispatch({ type: 'tick', now: Date.now(), holdTask: view?.task, holdAgent: view?.agent, editingTask: view?.edit })
  })
  useEffect(() => {
    if (state.paused) return
    const timer = setInterval(() => tick(), 500)
    return () => clearInterval(timer)
  }, [state.paused])
  const [route, setRoute] = useState(() => window.location.hash.slice(1))
  const pages = {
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
    <div className="factory" data-paused={state.paused}>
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
        <button className="icon-button" onClick={() => open({ crew: true })} title={t('Crew')} aria-label={t('Crew')}>
          <Users size={20} />
        </button>
        {navLink('models', Settings2)}
      </nav>
      <main key={state.workspace.id}>
        <div className="board-heading">
          <div>
            <h1>{pages[page]}</h1>
            {page === 'commits' ? <div className="metadata">
              <span>GitHub · {t('Local demo only', '仅本地演示')}</span>
              <span className="mock-badge">{t('No remote changes', '不会写入远程仓库')}</span>
            </div> : <div className="metadata">
              <span><Users size={14} />{crew.length} {t('agents')}</span>
              <span className="source-count"><Boxes size={14} />{state.sources.length} {t('sources')}</span>
              <span><Clock3 size={14} />{state.paused ? t('Paused','已暂停') : t('On a schedule')}</span>
              <span className="mock-badge">{t('Simulation', '模拟运行')}</span>
            </div>}
          </div>
          {page !== 'models' && page !== 'commits' && <RunControls state={state} dispatch={dispatch} open={open} />}
        </div>
        {page === 'models' && <Models state={state} dispatch={dispatch} />}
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
      {failed && <p className="save-error" role="alert">{t('Browser storage unavailable. Changes are temporary.', '无法保存到浏览器，本次修改仅临时有效。')}</p>}
      {view?.spaces && <WorkspaceMenu state={state} spaces={spaces} dispatch={dispatch} close={close} />}
      {(view?.create || (view?.edit && state.tasks.some(item => item.id === view.edit))) && (
        <TaskEditor key={view.edit ?? 'new'} state={state} task={state.tasks.find(item => item.id === view.edit)}
          dispatch={dispatch} open={open} close={close} />
      )}
      {view?.crew && <CrewList state={state} open={open} close={close} />}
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
