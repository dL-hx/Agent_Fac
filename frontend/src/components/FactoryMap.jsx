import { useMemo, useState } from 'react'
import { Activity, CheckCircle2, Clock3, Command, Filter, GitPullRequest, LayoutGrid, List, Pause, Play, Plus, RefreshCw, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react'
import { Metric } from './Metric'
import { AgentCollabVideo } from './AgentCollabVideo'
import { TaskDetailDrawer } from './TaskDetailDrawer'
import { TaskLane, normaliseTask } from './TaskLane'

const laneOrder = ['Todo', 'Working']

export function FactoryMap({ state, searchQuery, openCommand, onAdvanceTask, onWorkspaceTask, onReview, onRefresh, tr }) {
  const [view, setView] = useState('board')
  const [laneFilter, setLaneFilter] = useState('all')
  const [sort, setSort] = useState('default')
  const [selectedTask, setSelectedTask] = useState(null)
  const [demoPlaying, setDemoPlaying] = useState(true)

  const lanes = useMemo(() => {
    const source = Array.isArray(state.lanes) ? state.lanes : []
    return laneOrder.map(name => source.find(lane => lane.name === name) || { name, cards: [] })
  }, [state.lanes])
  const tasks = useMemo(() => lanes.flatMap((lane, laneIndex) => (lane.cards || []).map((card, index) => normaliseTask(lane, card, index, laneIndex))), [lanes])
  const query = String(searchQuery || '').trim().toLowerCase()
  const filteredTasks = useMemo(() => {
    const matching = tasks.filter(task => {
      const matchesText = !query || `${task.title} ${task.role} ${task.taskKey}`.toLowerCase().includes(query)
      const matchesLane = laneFilter === 'all' || task.lane === laneFilter
      return matchesText && matchesLane
    })
    if (sort === 'risk') return [...matching].sort((a, b) => ({ high: 0, medium: 1, low: 2 }[a.risk] ?? 3) - ({ high: 0, medium: 1, low: 2 }[b.risk] ?? 3))
    if (sort === 'progress') return [...matching].sort((a, b) => b.progress - a.progress)
    return matching
  }, [tasks, query, laneFilter, sort])
  const taskByLane = useMemo(() => Object.fromEntries(laneOrder.map(name => [name, filteredTasks.filter(task => task.lane === name)])), [filteredTasks])
  const total = tasks.length
  const completed = Number(state.merged || 0)
  const completion = completed + total ? Math.round((completed / (completed + total)) * 100) : 0

  return <>
    <section className="hero-row factory-hero"><div><div className="eyebrow"><span className={`status-dot ${state.worker_enabled ? 'running' : 'stopped'}`} />{state.worker_enabled ? tr('WORKER 已启用', 'WORKER ENABLED') : tr('手动模式', 'MANUAL MODE')}<span className="eyebrow-divider" />{tr('实时看板', 'LIVE BOARD')}</div><h1>OpenBOT<span className="slash"> / </span><span>{tr('软件工厂', 'software factory')}</span></h1><p className="subtitle">{state.subtitle || tr('从需求到发货的可验证执行闭环', 'A verifiable loop from request to release')}</p></div><div className="hero-actions"><button className="outline-button" onClick={onRefresh}><RefreshCw size={14} />{tr('刷新', 'Refresh')}</button><button className="primary-button" onClick={openCommand}><Command size={15} />{tr('提交任务', 'Submit work')}</button></div></section>

    <section className="factory-live-demo"><div className="factory-live-demo-actions"><span><span className="live-dot" />{tr('多 Agent 动态协作', 'MULTI-AGENT LIVE LOOP')}</span><button className="outline-button" onClick={() => setDemoPlaying(value => !value)} aria-pressed={demoPlaying}>{demoPlaying ? <Pause size={13} /> : <Play size={13} />}{demoPlaying ? tr('暂停演示', 'Pause demo') : tr('播放演示', 'Play demo')}</button></div><AgentCollabVideo compact title={tr('AI 员工协作演示', 'AI agent collaboration')} playing={demoPlaying} /></section>

    <section className="metric-strip factory-metrics">
      <Metric label={tr('已发货', 'Shipped')} value={state.merged ?? completed} trend={tr('已合并交付', 'released')} icon={<GitPullRequest size={16} />} />
      <Metric label={tr('执行中', 'Working')} value={state.working ?? 0} trend={state.worker_enabled ? tr('worker 活跃', 'worker active') : tr('手动运行', 'manual mode')} icon={<Activity size={16} />} />
      <Metric label={tr('待审批', 'To approve')} value={state.waiting ?? taskByLane.Ready?.length ?? 0} trend={tr('需要你的决定', 'needs your decision')} icon={<ShieldCheck size={16} />} />
      <Metric label={tr('卡片移动', 'Cards moved')} value={state.cards_moved ?? 0} trend={tr('服务端已记录', 'tracked by service')} icon={<CheckCircle2 size={16} />} />
    </section>

    <section className="factory-map-panel factory-board-panel">
      <div className="panel-head factory-panel-head"><div><div className="panel-kicker"><span className="live-dot" />{tr('工作流控制台', 'WORKFLOW CONSOLE')}</div><h2>{tr('软件工厂看板', 'Software factory board')}</h2><p>{tr('把规划、执行、验证和审批放在同一条可追踪流水线上。', 'Plan, execute, verify, and approve from one traceable workflow.')}</p></div><div className="panel-head-actions"><span className="run-state"><span className={`status-dot ${state.worker_enabled ? 'running' : 'stopped'}`} />{state.worker_enabled ? tr('Worker 在线', 'Worker online') : tr('手动模式', 'Manual mode')}</span><button className="outline-button" onClick={openCommand}><Plus size={14} />{tr('新建任务', 'New task')}</button></div></div>
      <div className="factory-toolbar-inner">
        <div className="factory-view-toggle" role="tablist" aria-label={tr('看板视图', 'Board view')}><button role="tab" aria-selected={view === 'board'} className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}><LayoutGrid size={13} />{tr('看板', 'Board')}</button><button role="tab" aria-selected={view === 'list'} className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}><List size={13} />{tr('列表', 'List')}</button></div>
        <div className="factory-filters"><label className="factory-filter"><Filter size={13} /><select value={laneFilter} onChange={event => setLaneFilter(event.target.value)} aria-label={tr('按状态筛选', 'Filter by status')}><option value="all">{tr('全部状态', 'All statuses')}</option>{laneOrder.map(name => <option key={name} value={name}>{name}</option>)}</select></label><label className="factory-filter"><SlidersHorizontal size={13} /><select value={sort} onChange={event => setSort(event.target.value)} aria-label={tr('排序任务', 'Sort tasks')}><option value="default">{tr('默认排序', 'Default sort')}</option><option value="risk">{tr('风险优先', 'Risk first')}</option><option value="progress">{tr('进度优先', 'Progress first')}</option></select></label><span className="factory-result-count">{filteredTasks.length}/{total} {tr('项任务', 'tasks')}</span></div>
      </div>
      <div className="map-canvas factory-canvas">
        <aside className="factory-brief"><div className="brief-heading"><span className="brief-icon"><Users size={15} /></span><div><strong>{tr('工作空间状态', 'Workspace status')}</strong><small>{tr('本地任务闭环', 'Local task loop')}</small></div></div><div className="brief-stat"><span>{tr('完成率', 'Completion')}</span><strong>{completion}%</strong></div><div className="brief-progress"><span style={{ width: `${completion}%` }} /></div><div className="brief-stat"><span>{tr('待审批队列', 'Approval queue')}</span><strong>{state.waiting ?? 0}</strong></div><div className="brief-stat"><span>{tr('运行 Worker', 'Running workers')}</span><strong>{state.working ?? 0}</strong></div><div className="brief-divider" /><p>{tr('每个任务都需要执行记录、验证证据和明确审批。', 'Every task needs execution records, proof, and an explicit approval.')}</p><button className="brief-link" onClick={() => setLaneFilter('Todo')}>{tr('查看当前任务', 'View active tasks')}<span>→</span></button></aside>
        {view === 'board' ? <div className="lanes factory-lanes">{lanes.map(lane => <TaskLane key={lane.name} lane={lane} tasks={taskByLane[lane.name]} onAdvance={onAdvanceTask} onWorkspace={onWorkspaceTask} onReview={onReview} onSelect={setSelectedTask} tr={tr} />)}</div> : <TaskList tasks={filteredTasks} onSelect={setSelectedTask} tr={tr} />}
      </div>
      <div className="map-footer factory-footer"><div className="map-meta"><span><CheckCircle2 size={12} /> {state.merged ?? completed} {tr('已发货', 'shipped')}</span><span><Clock3 size={12} /> {state.waiting ?? 0} {tr('项等待审批', 'awaiting approval')}</span><span><Users size={12} /> {total} {tr('项任务', 'tasks')}</span></div><span className="footer-sync"><span className="live-dot" />{tr('每 15 秒自动同步', 'Auto-sync every 15s')}</span></div>
    </section>
    <TaskDetailDrawer task={selectedTask} onClose={() => setSelectedTask(null)} onAdvance={onAdvanceTask} onWorkspace={onWorkspaceTask} onReview={onReview} tr={tr} />
  </>
}

function TaskList({ tasks, onSelect, tr }) {
  return <div className="task-list-view"><div className="task-list-head"><span>{tr('任务', 'Task')}</span><span>{tr('负责人', 'Owner')}</span><span>{tr('状态', 'Status')}</span><span>{tr('风险', 'Risk')}</span><span>{tr('进度', 'Progress')}</span></div>{tasks.length ? tasks.map(task => <button className="task-list-row" key={task.taskKey} onClick={() => onSelect(task)}><span className="task-list-title"><span className="task-spark" />{task.title}<small>#{task.taskKey}</small></span><span className="task-list-owner"><span className="agent-avatar mini" style={{ background: task.agentColor }}>{task.role.slice(0, 1)}</span>{task.role}</span><span className="task-list-status">{task.laneLabel}</span><span className={`risk-badge risk-${task.risk}`}>{task.risk}</span><span className="task-list-progress"><i><b style={{ width: `${task.progress}%` }} /></i>{task.progress}%</span></button>) : <div className="lane-empty">{tr('没有符合条件的任务', 'No matching tasks')}</div>}</div>
}
