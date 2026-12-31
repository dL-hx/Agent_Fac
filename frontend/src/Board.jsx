import { memo, useEffect, useRef } from 'react'
import { Check, CircleCheck, CircleDashed, ArrowRight, X } from 'lucide-react'
import { crew, phases, progress, timeOf, lanes, categories } from './factory'
import { Sprite } from './Sprite'
import { useT } from './i18n'
import { useBoardMotion, useSpriteJumps } from './useBoardMotion'
import './board.css'

export function Category({ task }) {
  const t = useT()
  return (
    <span className="category">
      <i className="dot" style={{ background: `var(--${categories[task.category]})` }} />
      {t(task.category)}
    </span>
  )
}

export function ProgressBar({ task }) {
  const amount = progress(task)
  return (
    <span className="track" role="progressbar" aria-label={`#${task.id}`} aria-valuenow={amount}>
      <span style={{ width: amount + '%', background: crew[task.agent].color }} />
    </span>
  )
}

const TaskCard = memo(function TaskCard({ task, open }) {
  const t = useT()
  const { phase, id, title, agent } = task
  const active = phase !== 'queue' && phase !== 'review' && phase !== 'done'
  return (
    <button type="button" className="task surface" data-phase={phase} data-task={id}
      onClick={() => open({ task: id })}>
      <span className="card-meta"><span className="number">#{id}</span><Category task={task} /></span>
      <strong className="task-title">{t(title)}</strong>
      {active ? (
        <span className="in-progress">
          <span className="status"><span>{t(phases[phase].label)}</span> <span>{progress(task)}%</span></span>
          <ProgressBar task={task} />
          <span className="sprite-slot" data-dock={agent} style={{ '--ink': crew[agent].color }} title={crew[agent].name}>
            {phase !== 'claim' && <Sprite id={agent} />}
          </span>
        </span>
      ) : phase === 'review' ? (
        <span className="status review">
          <Check size={14} strokeWidth={2.5} />{t('Tests pass')}
          <span className="diff">+{12 + (id * 43) % 171} <span>−{2 + (id * 7) % 37}</span></span>
        </span>
      ) : phase === 'done' ? (
        <span className="status"><CircleCheck size={14} />{t('Shipped')} {timeOf(task.finished)}</span>
      ) : (
        <span className="status"><CircleDashed size={13} />{t('Next in line')}</span>
      )}
    </button>
  )
})

function Workstation({ agent, task, total, open }) {
  const t = useT()
  const { id, name, color } = agent
  const away = task && phases[task.phase].lane === 'Working'
  const assignment = task ? `#${task.id} ${t(task.title)} · ${t(phases[task.phase].label)} ${progress(task)}%` : t('Idle', '空闲')
  const info = `${name} · ${assignment} · ${total} ${t('shipped','项已交付')}`
  return (
    <button className="worker" onClick={() => open({ agent: id })} aria-label={info} title={info}>
      <span className="orbit" data-home={id} style={{ '--ink': color }}>
        <svg viewBox="0 0 48 48" className="meter" aria-hidden="true">
          <circle cx="24" cy="24" r="22" />
          {task && <circle cx="24" cy="24" r="22" pathLength="100" strokeDasharray={`${progress(task)} 100`} />}
        </svg>
        {away ? <span className="away-id">#{task.id}</span> : <Sprite id={id} />}
      </span>
      <span className="name">{name}</span>
      <span className="worker-meta">{task ? (away ? progress(task) + '%' : '#' + task.id) : t('Idle','空闲')} <Check size={11} />{total}</span>
    </button>
  )
}

function Overview({ groups, state, open, children }) {
  const t = useT()
  const current = new Map(state.tasks.filter(t => t.phase !== 'done').map(t => [t.agent, t]))
  return (
    <aside className="overview">
      <div className="stats">
        {[
          ['Shipped', state.totals.reduce((a, b) => a + b, 0)],
          ['Working', groups.Working.length],
          ['To approve', groups.Ready.length],
        ].map(([label, count]) => (
          <div key={label} className="panel stat"><span>{t(label)}</span><strong>{count}</strong></div>
        ))}
      </div>
      <section className="panel crew">
        <div className="crew-title"><h2>{t('Crew')}</h2><span><i className="dot" />{crew.length} {t('online')}</span></div>
        <div className="people">
          {crew.map(agent => (
            <Workstation key={agent.id} agent={agent} task={current.get(agent.id)}
              total={state.totals[agent.id]} open={open} />
          ))}
        </div>
      </section>
      {children}
    </aside>
  )
}

export function Board({ groups, state, open, children, actions }) {
  const t = useT()
  const rootRef = useRef(null)
  useSpriteJumps(rootRef, state.tasks, state.paused)
  useBoardMotion(rootRef, state.tasks, state.paused)
  return (
    <div className="workspace" ref={rootRef}>
      <Overview groups={groups} state={state} open={open}>{children}</Overview>
      {lanes.map(lane => (
        <section key={lane} className="panel lane" data-lane={lane} aria-label={t(lane)}>
          <div className="lane-title">
            <h2><i className="dot" />{t(lane)}
              {!(lane === 'Ready' && actions) && (
                <span>{lane === 'Shipped' ? state.totals.reduce((a, b) => a + b, 0) : groups[lane].length}</span>
              )}
            </h2>
            {lane === 'Ready' && actions}
          </div>
          <div className="cards">
            {groups[lane].length === 0 && (
              <div className="empty-lane">
                {lane === 'Todo' && <button className="secondary" onClick={() => open({create:true})}>+ {t('New task','新建任务')}</button>}
                {lane === 'Ready' && t('No pending reviews','暂无待审核任务')}
                {lane === 'Working' && t('No active tasks','暂无进行中的任务')}
                {lane === 'Shipped' && t('No deliveries yet','暂无交付')}
              </div>
            )}
            {groups[lane].map(task => <TaskCard key={task.id} task={task} open={open} />)}
          </div>
        </section>
      ))}
    </div>
  )
}

export function Drawer({ title, close, children }) {
  const t = useT()
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog className="drawer" ref={ref} onCancel={close} aria-label={title}
      onClick={event => { if (event.target === ref.current) close() }}>
      <div className="drawer-body">
        <div className="drawer-title">
          <h2>{title}</h2>
          <button className="icon-button" onClick={close} aria-label={t('Close')}><X size={19} /></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Details({ view, state, open, close, actions }) {
  const t = useT()
  const task = state.tasks.find(t => view.task ? t.id === view.task : t.agent === view.agent && t.phase !== 'done')
  if (!task && view.agent != null) return (
    <Drawer title={t('Agent details')} close={close}>
      <div className="profile">
        <Sprite id={view.agent} />
        <div>
          <h1>{crew[view.agent].name}</h1>
          <span>{t('Idle','空闲')} · {state.totals[view.agent]} {t('shipped','项已交付')}</span>
        </div>
      </div>
      {state.tasks.filter(item => item.agent === view.agent && item.phase === 'done').slice(0,8).map(item => (
        <button key={item.id} className="row" onClick={() => open({ task: item.id })}>
          <span>#{item.id}</span>{t(item.title)}<ArrowRight size={16} />
        </button>
      ))}
    </Drawer>
  )
  if (!task) return (
    <Drawer title={t('Task details')} close={close}>
      #{view.task} · {t('Archived', '已归档')}
    </Drawer>
  )
  const agent = crew[task.agent]
  return (
    <Drawer key={task.id + '-' + (view.task ? 'task' : 'agent')} title={t(view.task ? 'Task details' : 'Agent details')} close={close}>
      {agent && (
        <div className="profile">
          <Sprite id={agent.id} />
          <div><h1>{agent.name}</h1><span>{state.totals[agent.id]} {t('shipped','项已交付')}</span></div>
        </div>
      )}
      <div className="detail-card">
        <div className="card-meta"><span>#{task.id}</span><Category task={task} /></div>
        <h1>{t(task.title)}</h1>
        <p>{task.source}</p>
        <div className="detail-status">{t(phases[task.phase].label)} <strong>{progress(task)}%</strong></div>
        {agent && <ProgressBar task={task} />}
        {task.phase === 'done' && <p>{timeOf(task.finished, true)}</p>}
      </div>
      {actions?.(task)}
      {view.agent != null && (
        <>
          <h2>{t('Recently shipped')}</h2>
          {state.tasks.filter(item => item.agent === view.agent && item.phase === 'done').slice(0, 8).map(item => (
            <button key={item.id} className="row" onClick={() => open({ task: item.id })}>
              <span>#{item.id}</span>{t(item.title)}<ArrowRight size={16} />
            </button>
          ))}
        </>
      )}
    </Drawer>
  )
}

export function CrewList({ state, open, close }) {
  const t = useT()
  const current = new Map(state.tasks.filter(item => item.phase !== 'done').map(item => [item.agent, item]))
  return (
    <Drawer title={t('Crew') + ' · ' + crew.length + ' ' + t('online')} close={close}>
      {crew.map(({ id, name }) => {
        const task = current.get(id)
        return (
          <button className="crew-row" key={id} onClick={() => open({ agent: id })}>
            <Sprite id={id} />
            <span className="crew-info">
              <span><strong>{name}</strong>{state.totals[id]} {t('shipped', '项已交付')}</span>
              {task ? <>
                <span>#{task.id} {t(task.title)}</span>
                <span>{t(phases[task.phase].label)}<b>{progress(task)}%</b></span>
                <ProgressBar task={task} />
              </> : <span>{t('Idle','空闲')}</span>}
            </span>
          </button>
        )
      })}
    </Drawer>
  )
}
