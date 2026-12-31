import { ArrowRight, Check, Play, ShieldCheck } from 'lucide-react'
import { agentColors } from '../data/factory'
import { cn } from '../lib/cn'
import { taskProgress } from '../lib/taskProgress'

const laneLabels = {
  Todo: ['待处理', 'Todo'],
  Working: ['执行中', 'Working'],
  Ready: ['待审核', 'Ready'],
  Shipped: ['已发货', 'Shipped'],
}

export function normaliseTask(lane, card, index, laneIndex) {
  const [title, role = 'Builder', risk = 'low', taskKey, executionStatus = 'pending', executionError = ''] = card
  return {
    title,
    role,
    risk,
    taskKey: taskKey || String(501 + laneIndex * 8 + index).padStart(4, '0'),
    executionStatus,
    executionError,
    lane: lane.name,
    laneLabel: laneLabels[lane.name]?.[0] || lane.name,
    agentColor: agentColors[role] || '#64748b',
    progress: taskProgress(executionStatus),
  }
}

export function TaskLane({ lane, tasks, onAdvance, onWorkspace, onReview, onSelect, tr }) {
  const [zh, en] = laneLabels[lane.name] || [lane.name, lane.name]
  const laneName = tr(zh, en)
  return <section className={cn('lane', lane.name === 'Ready' && 'needs-you')} aria-label={laneName}>
    <div className="lane-head"><div className="lane-heading"><span className="lane-dot" />{laneName}</div><small>{tasks.length}</small></div>
    <div className="lane-cards">
      {tasks.length ? tasks.map((task, index) => <TaskCard key={`${task.taskKey}-${task.title}-${index}`} task={task} onAdvance={onAdvance} onWorkspace={onWorkspace} onReview={onReview} onSelect={onSelect} tr={tr} />) : <div className="lane-empty">{tr('没有符合条件的任务', 'No matching tasks')}</div>}
    </div>
  </section>
}

function TaskCard({ task, onAdvance, onWorkspace, onReview, onSelect, tr }) {
  const actionable = task.lane !== 'Shipped'
  const verified = task.lane === 'Ready' && task.executionStatus === 'succeeded'
  const stop = event => event.stopPropagation()
  return <article className={cn('task-card', `risk-${task.risk}`, task.executionStatus === 'failed' && 'task-failed')} role="group" aria-label={`${task.title} #${task.taskKey}`} tabIndex={0} onClick={() => onSelect?.(task)} onKeyDown={event => (event.key === 'Enter' || event.key === ' ') && onSelect?.(task)}>
    <div className="task-card-top"><span className="task-title"><span className="task-spark" />{task.title}</span><span className={`risk-badge risk-${task.risk}`}>{task.risk}</span></div>
    <div className="task-meta"><span className="agent-avatar mini" style={{ background: task.agentColor }}>{task.role.slice(0, 1)}</span><span>{task.role}</span><span className="task-id">#{task.taskKey}</span></div>
    {task.executionError && <div className="task-error">{task.executionError}</div>}
    <div className="task-progress" aria-label={`${task.progress}%`}><span style={{ width: `${task.progress}%` }} /></div>
    {task.lane === 'Ready' && !verified && <div className="task-gate-note">{tr('等待真实执行证据', 'Waiting for verified execution')}</div>}
    {actionable && <div className="task-actions">
      {(task.lane === 'Todo' || task.lane === 'Working') && <button className="task-advance" aria-label={tr(`对 ${task.title} 运行工作区测试`, `Run workspace test for ${task.title}`)} onClick={event => { stop(event); onWorkspace?.(task.taskKey) }}><Play size={11} />{tr('工作区测试', 'Workspace test')}</button>}
      {verified && <button className="task-advance" aria-label={tr(`审核 ${task.title}`, `Review ${task.title}`)} onClick={event => { stop(event); onReview?.(task.taskKey) }}><ShieldCheck size={11} />{tr('AI 审核', 'AI review')}</button>}
      {verified && <button className="task-advance" aria-label={tr(`验证 ${task.title}`, `Verify ${task.title}`)} onClick={event => { stop(event); onAdvance?.(task.taskKey, task.lane, 'browser') }}><Play size={11} />{tr('浏览器验证', 'Browser proof')}</button>}
      {(task.lane !== 'Ready' || verified) && <button className="task-advance" aria-label={task.lane === 'Ready' ? tr(`审批并发货 ${task.title}`, `Approve and ship ${task.title}`) : tr(`执行 ${task.title}`, `Execute ${task.title}`)} onClick={event => { stop(event); onAdvance?.(task.taskKey, task.lane, 'normal') }}>{task.lane === 'Ready' ? <Check size={11} /> : <ArrowRight size={11} />}{task.lane === 'Ready' ? tr('审批并发货', 'Approve and ship') : tr('执行任务', 'Execute task')}</button>}
    </div>}
  </article>
}
