import { useState, useEffect, useReducer } from 'react'
import { LayoutGrid, Users, Boxes, Clock3, CheckCheck } from 'lucide-react'
import { ThemeSwitch } from './Theme'
import { LanguageSwitch, useT } from './i18n'
import { SpriteLibrary } from './Sprite'
import { Board, Details } from './Board'
import { crew, groupTasks, sources } from './factory'
import { factoryReducer, initFactory } from './engine'
import { NewTask, RunControls, TaskFlow } from './Workflow'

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
  useEffect(() => {
    if (state.paused) return
    const timer = setInterval(() => dispatch({ type: 'tick', now: Date.now() }), 500)
    return () => clearInterval(timer)
  }, [state.paused])
  const [view, open] = useState(null)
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
        <button className="icon-button current" onClick={close} aria-current="page" aria-label={t('Software factory')}>
          <LayoutGrid size={19} />
        </button>
      </nav>
      <main>
        <div className="board-heading">
          <div>
            <h1>{t('Software factory')}</h1>
            <div className="metadata">
              <span><Users size={14} />{crew.length} {t('agents')}</span>
              <span><Boxes size={14} />{sources.length} {t('sources')}</span>
              <span><Clock3 size={14} />{state.paused ? t('Paused','已暂停') : t('On a schedule')}</span>
            </div>
          </div>
          <RunControls state={state} dispatch={dispatch} open={open} />
        </div>
        <Board state={state} groups={groups} open={open} actions={approveAll} />
      </main>
      {view?.create ? <NewTask state={state} dispatch={dispatch} open={open} close={close} />
        : view && <Details state={state} view={view} open={open} close={close}
            actions={task => <TaskFlow task={task} dispatch={dispatch} close={close} />} />}
    </div>
  )
}
