import { useState, useEffect, useReducer, useEffectEvent } from 'react'
import { LayoutGrid, Users, Boxes, Clock3, CheckCheck, Activity } from 'lucide-react'
import { ThemeSwitch } from './Theme'
import { LanguageSwitch, useT } from './i18n'
import { SpriteLibrary } from './Sprite'
import { Board, Details, CrewList } from './Board'
import { crew, groupTasks, sources } from './factory'
import { factoryReducer, initFactory } from './engine'
import { NewTask, RunControls, TaskFlow } from './Workflow'
import { ActivityChart, ActivityPage, ActivityTicker } from './Activity'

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
  const [state, dispatch] = useReducer(factoryReducer, undefined, initFactory)
  const [view, open] = useState(null)
  const tick = useEffectEvent(() => {
    dispatch({ type: 'tick', now: Date.now(), holdTask: view?.task, holdAgent: view?.agent })
  })
  useEffect(() => {
    if (state.paused) return
    const timer = setInterval(() => tick(), 500)
    return () => clearInterval(timer)
  }, [state.paused])
  const [activity, setActivity] = useState(() => window.location.hash === '#activity')
  useEffect(() => {
    function navigate() {
      open(null)
      setActivity(window.location.hash === '#activity')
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
        <div className="controls">
          <LanguageSwitch />
          <ThemeSwitch />
          <Clock />
        </div>
      </header>
      <nav className="rail">
        <a className={activity ? 'icon-button' : 'icon-button current'} href="#factory"
          aria-current={activity ? undefined : 'page'} aria-label={t('Software factory')} title={t('Software factory')}>
          <LayoutGrid size={19} />
        </a>
        <a className={activity ? 'icon-button current' : 'icon-button'} href="#activity"
          aria-current={activity ? 'page' : undefined} aria-label={t('Activity log','活动记录')} title={t('Activity log','活动记录')}>
          <Activity size={20} />
        </a>
        <button className="icon-button" onClick={() => open({ crew: true })} title={t('Crew')} aria-label={t('Crew')}>
          <Users size={20} />
        </button>
      </nav>
      <main>
        <div className="board-heading">
          <div>
            <h1>{activity ? t('Activity log','活动记录') : t('Software factory')}</h1>
            <div className="metadata">
              <span><Users size={14} />{crew.length} {t('agents')}</span>
              <span><Boxes size={14} />{sources.length} {t('sources')}</span>
              <span><Clock3 size={14} />{state.paused ? t('Paused','已暂停') : t('On a schedule')}</span>
            </div>
          </div>
          <RunControls state={state} dispatch={dispatch} open={open} />
        </div>
        {activity ? <ActivityPage state={state} open={open} /> : (
          <>
            <Board state={state} groups={groups} open={open} actions={approveAll}>
              <ActivityChart state={state} onClick={showActivity} />
            </Board>
            <ActivityTicker state={state} onClick={showActivity} />
          </>
        )}
      </main>
      {view?.create && <NewTask state={state} dispatch={dispatch} open={open} close={close} />}
      {view?.crew && <CrewList state={state} open={open} close={close} />}
      {(view?.agent != null || view?.task != null) && (
        <Details state={state} view={view} open={open} close={close}
          actions={task => <TaskFlow task={task} dispatch={dispatch} close={close} />} />
      )}
    </div>
  )
}
