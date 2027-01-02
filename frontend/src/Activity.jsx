import { memo, useState } from 'react'
import { Activity, ArrowRight, ChevronRight, Pause, Play, Search, UserRound } from 'lucide-react'
import { remote, timeOf } from './factory'
import { useT } from './i18n'
import { Sprite } from './Sprite'
import './activity.css'

const actions = {
  blocked: ['Blocked','需要处理','rose'],
  edit: ['Edited task', '编辑任务', 'blue'],
  queue: ['Created', '新建任务', 'idle'],
  claim: ['Claimed', '领取任务', 'blue'],
  code: ['Started coding', '编写代码', 'purple'],
  fix: ['Started debugging', '修复缺陷', 'rose'],
  test: ['Started tests', remote?'复核成果':'运行测试', 'blue'],
  accept: ['Accepting delivery', '验收交付', 'mint'],
  review: ['Requested review', '提交审核', 'amber'],
  done: ['Approved and shipped', '审核通过并交付', 'mint'],
  rework: ['Requested changes', '退回修改', 'rose'],
}

const movePhases = new Set(['code', 'review', 'done', 'rework'])

function movementBins(events) {
  // Anchor the histogram to the available log so it also works at faster demo speeds.
  const last = events[0]?.at ?? 0
  const first = events.at(-1)?.at ?? last
  const count = 24
  const step = Math.max(1000, Math.ceil((last - first + 1) / count))
  const start = last + 1 - count * step
  const bins = Array.from({ length: count }, (_, i) => ({
    at: start + i * step, agents: 0, you: 0,
  }))
  for (const event of events) {
    if (!movePhases.has(event.phase)) continue
    const bin = bins[Math.floor((event.at - start) / step)]
    if (bin) bin[event.manual ? 'you' : 'agents']++
  }
  return bins
}

const MovementPlot = memo(function MovementPlot({ events, onClick }) {
  const t = useT()
  const agents = t('Agents', '员工')
  const you = t('You', '你')
  const bins = movementBins(events)
  const peak = Math.max(1, ...bins.map(bin => bin.agents + bin.you))
  return (
    <button type="button" className="panel movement-plot" onClick={onClick}
      aria-label={t('Cards moved · View activity', '卡片流转 · 查看活动记录')}>
      <span className="movement-labels">
        <strong>{t('Cards moved', '卡片流转')}</strong>
        <span><i />{agents}</span>
        <span><i />{you}</span>
      </span>
      <span className="movement-bars" aria-hidden="true">
        {bins.map((bin, i) => (
          <span key={i} title={`${timeOf(bin.at, true)} · ${agents} ${bin.agents} · ${you} ${bin.you}`}>
            <i style={{ height: (bin.you / peak) * 100 + '%' }} />
            <i style={{ height: (bin.agents / peak) * 100 + '%' }} />
          </span>
        ))}
      </span>
      <span className="movement-times">
        {events.length > 0 && <>
          <time>{timeOf(bins[0].at, true)}</time>
          <time>{timeOf(bins[12].at, true)}</time>
          <time>{timeOf(events[0].at, true)}</time>
        </>}
      </span>
    </button>
  )
})

export function ActivityChart({ state, onClick }) {
  return <MovementPlot events={state.events} onClick={onClick} />
}

function EventDetail({ event, agent }) {
  const t = useT()
  const [name, translated, color] = actions[event.phase] ?? ['Updated', '更新', 'idle']
  return (
    <>
      <time>{timeOf(event.at, true)}</time>
      <span className="event-actor">
        {agent ? <Sprite agent={agent} /> : <UserRound size={16} />}
        <span title={agent?.name}>{agent?.name ?? t('You', '你')}</span>
      </span>
      <span className="event-action" style={{ color: `var(--${color})` }}>
        {t(name, translated)}
        {event.manual && agent && <span> · {t('by you', '你操作')}</span>}
      </span>
      <span className="event-task"><span>#{event.taskId}</span> {t(event.title)}</span>
    </>
  )
}

export function ActivityTicker({ state, onClick }) {
  const t = useT()
  const latest = state.events[0]
  return (
    <button type="button" className="activity-ticker" onClick={onClick}>
      <Activity size={16} style={{ color: state.paused ? 'var(--amber)' : 'var(--mint)' }} />
      <strong>{state.paused ? t('Paused', '已暂停') : t('Activity', '实时动态')}</strong>
      {latest && <span className="ticker-line" key={latest.id}><EventDetail event={latest} agent={state.crew[latest.agent]} /></span>}
      <ArrowRight size={15} />
    </button>
  )
}

const EventRow = memo(function EventRow({ event, agent, available, open }) {
  return (
    <button type="button" className="event-row" disabled={!available}
      onClick={() => open({ task: event.taskId })}>
      <EventDetail event={event} agent={agent} />
      {available && <ChevronRight size={15} />}
    </button>
  )
})

export function ActivityPage({ state, open }) {
  const t = useT()
  const [query, setQuery] = useState('')
  const [actor, setActor] = useState('')
  const [phase, setPhase] = useState('')
  const [snapshot, setSnapshot] = useState(null)
  const needle = query.trim().toLowerCase()
  const events = (snapshot ?? state.events).filter(event => {
    if (phase && event.phase !== phase) return false
    if (actor === 'you' ? !event.manual : actor && String(event.agent) !== actor) return false
    return !needle || `#${event.taskId} ${event.title} ${t(event.title)}`.toLowerCase().includes(needle)
  })
  const available = new Set(state.tasks.map(task => task.id))
  const freezeLabel = snapshot ? t('Resume live updates', '恢复日志更新') : t('Pause live updates', '暂停日志更新')
  return (
    <section className="activity-page" aria-label={t('Activity log', '活动记录')}>
      <div className="event-filters">
        <label className="event-search">
          <Search size={16} />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)}
            aria-label={t('Search tasks', '搜索任务')} placeholder={t('Task name or ID', '任务名称或编号')} />
        </label>
        <select value={actor} aria-label={t('Filter by agent', '筛选员工')} onChange={e => setActor(e.target.value)}>
          <option value="">{t('Everyone', '全部成员')}</option>
          <option value="you">{t('You', '我的操作')}</option>
          {state.crew.map(agent => <option key={agent.id} value={agent.id}>{agent.name}{agent.archived && t(' (removed)', '（已移除）')}</option>)}
        </select>
        <select value={phase} aria-label={t('Filter by event', '筛选动态')} onChange={e => setPhase(e.target.value)}>
          <option value="">{t('All events', '全部动态')}</option>
          {Object.entries(actions).map(([key, [en, zh]]) => <option key={key} value={key}>{t(en, zh)}</option>)}
        </select>
        <span className="event-count">{events.length} {t('events', '条记录')}</span>
        <button className="icon-button" title={freezeLabel} aria-label={freezeLabel}
          onClick={() => setSnapshot(snapshot ? null : state.events)}>
          {snapshot ? <Play size={16} /> : <Pause size={16} />}
        </button>
      </div>
      <div className="event-stream" key={`${actor}/${phase}/${query}`}>
        {events.map(event => (
          <EventRow key={event.id} event={event} agent={state.crew[event.agent]} available={available.has(event.taskId)} open={open} />
        ))}
        {!events.length && <p>{t('No matching events', '暂无匹配的活动记录')}</p>}
      </div>
    </section>
  )
}
