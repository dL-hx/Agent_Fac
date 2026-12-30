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

export function FactoryMap({ state, searchQuery, openCommand, onAdvanceTask, onWorkspaceTask, onReview, tr }) {
  return <>
    <section className="hero-row"><div><div className="eyebrow"><span className={`status-dot ${state.worker_enabled ? 'running' : 'stopped'}`} />{state.worker_enabled ? tr('WORKER 已启用', 'WORKER ENABLED') : tr('手动模式', 'MANUAL MODE')}</div><h1>OpenBOT<span className="slash"> / </span><span>{tr(cn.factory, 'software factory')}</span></h1><p className="subtitle">{state.subtitle}</p></div><div className="hero-actions"><button className="primary-button" onClick={openCommand}><Command size={15} />{tr(cn.submit, 'Submit work')}</button></div></section>
    <section className="metric-strip"><Metric label={tr(cn.shipped, 'Shipped')} value={state.merged} trend={tr(cn.source, 'from service')} icon={<GitPullRequest size={16} />} /><Metric label={tr(cn.working, 'Working')} value={state.working} trend={state.worker_enabled ? tr('worker active', 'worker active') : tr(cn.noWorker, 'manual mode')} icon={<Bot size={16} />} /><Metric label={tr(cn.approve, 'To approve')} value={state.waiting} trend={tr(cn.needYou, 'need you')} icon={<ShieldCheck size={16} />} /><Metric label={tr(cn.moved, 'Cards moved')} value={state.cards_moved ?? 0} trend={tr(cn.waiting, 'tracked by service')} icon={<Gauge size={16} />} /></section>
    <section className="factory-map-panel"><div className="panel-head"><div><h2>Software factory</h2><p>{tr(cn.serviceState, 'Server state · manually advance tasks')}</p></div><div className="panel-head-actions"><span className="run-state"><span className={`status-dot ${state.worker_enabled ? 'running' : 'stopped'}`} />{state.worker_enabled ? tr('worker enabled', 'worker enabled') : tr('manual', 'manual')}</span><button className="outline-button" onClick={openCommand}><Plus size={14} />{tr(cn.add, 'Add task')}</button></div></div><div className="map-canvas"><div className="lanes">{state.lanes.map((lane, laneIndex) => <TaskLane key={lane.name} lane={lane} laneIndex={laneIndex} searchQuery={searchQuery} onAdvance={onAdvanceTask} onWorkspace={onWorkspaceTask} onReview={onReview} tr={tr} />)}</div></div><div className="map-footer"><div className="map-meta"><span><CircleDot size={12} /> {state.merged} {tr(cn.shippedCount, 'shipped')}</span><span><Clock3 size={12} /> {state.waiting} {tr('项等待审批', 'awaiting approval')}</span></div></div></section>
  </>
}
