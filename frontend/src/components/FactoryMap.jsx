import { CircleDot, Clock3, Command, Gauge, GitPullRequest, Plus, ShieldCheck, Terminal, Bot } from 'lucide-react'
import { Metric } from './Metric'
import { TaskLane } from './TaskLane'
import { ComputerCard } from './ComputerCard'

const cn = {
  stopped: '\u5de5\u5382\u5df2\u505c\u6b62',
  factory: '\u8f6f\u4ef6\u5de5\u5382',
  submit: '\u63d0\u4ea4\u4efb\u52a1',
  shipped: '\u5df2\u53d1\u8d27',
  working: '\u6267\u884c\u4e2d',
  approve: '\u5f85\u5ba1\u6279',
  moved: '\u5361\u7247\u79fb\u52a8',
  source: '\u6765\u81ea\u670d\u52a1',
  noWorker: '\u65e0 worker \u8fdb\u7a0b',
  needYou: '\u9700\u8981\u4f60',
  waiting: '\u7b49\u5f85\u6267\u884c\u5668',
  serviceState: '\u670d\u52a1\u7aef\u72b6\u6001 \u00b7 \u624b\u52a8\u63a8\u8fdb\u4efb\u52a1',
  add: '\u6dfb\u52a0\u4efb\u52a1',
  crew: '\u7b49\u5f85 worker \u63a5\u7ba1\u4efb\u52a1',
  computers: '\u8ba1\u7b97\u673a',
  noConnection: '\u6ca1\u6709 worker \u8fde\u63a5',
  shippedCount: '\u5df2\u53d1\u8d27',
  waitingExecution: '\u7b49\u5f85\u670d\u52a1\u7aef\u6267\u884c',
}

export function FactoryMap({ state, openCommand, onAdvanceTask, onExecuteTask, onApproveTask, onWorkspaceTask, onReview, tr }) {
  return <>
    <section className="hero-row"><div><div className="eyebrow"><span className="status-dot stopped" />{tr(cn.stopped, 'FACTORY STOPPED')}</div><h1>OpenBOT<span className="slash"> / </span><span>{tr(cn.factory, 'software factory')}</span></h1><p className="subtitle">{state.subtitle}</p></div><div className="hero-actions"><button className="primary-button" onClick={openCommand}><Command size={15} />{tr(cn.submit, 'Submit work')}</button></div></section>
    <section className="metric-strip"><Metric label={tr(cn.shipped, 'Shipped')} value={state.merged} trend={tr(cn.source, 'from service')} icon={<GitPullRequest size={16} />} /><Metric label={tr(cn.working, 'Working')} value={state.working} trend={tr(cn.noWorker, 'no worker process')} icon={<Bot size={16} />} /><Metric label={tr(cn.approve, 'To approve')} value={state.waiting} trend={tr(cn.needYou, 'need you')} icon={<ShieldCheck size={16} />} /><Metric label={tr(cn.moved, 'Cards moved')} value="-" trend={tr(cn.waiting, 'awaiting executor')} icon={<Gauge size={16} />} /></section>
    <section className="factory-map-panel"><div className="panel-head"><div><h2>Software factory</h2><p>{tr(cn.serviceState, 'Server state · manually advance tasks')}</p></div><div className="panel-head-actions"><span className="run-state stopped-state"><span className="status-dot stopped" />{tr(cn.stopped, 'stopped')}</span><button className="outline-button" onClick={openCommand}><Plus size={14} />{tr(cn.add, 'Add task')}</button></div></div><div className="map-canvas"><div className="goal-card"><div className="goal-top"><span><span className="goal-icon">⌘</span> CREW</span><small>{tr(cn.crew, 'Waiting for a worker process')}</small></div><div className="crew-grid">{['Atlas', 'Kasia', 'Forge', 'Bartek', 'Ola', 'Scout', 'Tomek', 'Zosia', 'Pulse', 'Kuba', 'Maja', 'Echo'].map((name, index) => <div className="crew-avatar" key={name}><span style={{ background: ['#32d583', '#f59e0b', '#8b5cf6', '#38bdf8', '#a3e635', '#6366f1', '#facc15', '#fbbf24', '#ef4444', '#14b8a6', '#ec4899', '#fde68a'][index] }}>{name.slice(0, 1)}</span><small>{name}</small></div>)}</div><div className="crew-chart"><div className="chart-empty">No execution records</div><span>Cards moved <strong>-</strong></span></div></div><div className="lanes">{state.lanes.map((lane, laneIndex) => <TaskLane key={lane.name} lane={lane} laneIndex={laneIndex} onAdvance={onAdvanceTask} onWorkspace={onWorkspaceTask} onReview={onReview} tr={tr} />)}</div><div className="computer-label"><span><Terminal size={13} /> {tr(cn.computers, 'COMPUTERS')}</span><small>{tr(cn.noConnection, 'No worker connected')}</small></div><div className="computer-row">{['Scout', 'Fixer 1', 'Katsu', 'Recorder'].map((agent, index) => <ComputerCard key={agent} name={agent} index={index} tr={tr} idle />)}</div></div><div className="map-footer"><div className="map-meta"><span><CircleDot size={12} /> {state.approved} {tr(cn.shippedCount, 'shipped')}</span><span><Clock3 size={12} /> {tr(cn.waitingExecution, 'waiting for service execution')}</span></div></div></section>
  </>
}
