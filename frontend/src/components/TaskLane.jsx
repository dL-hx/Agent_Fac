import { ArrowRight, Check, Play, ShieldCheck } from 'lucide-react'
import { agentColors } from '../data/factory'
import { cn } from '../lib/cn'
import { taskProgress } from '../lib/taskProgress'

export function TaskLane({ lane, laneIndex, onAdvance, onWorkspace, onReview, tr, searchQuery = '' }) {
  const laneName = lane.name === 'Todo' ? tr('待处理', 'Todo') : lane.name === 'Working' ? tr('工作中', 'Working') : lane.name === 'Ready' ? tr('待审核', 'Ready') : tr('已发货', 'Shipped')
  return <div className={cn('lane', lane.name === 'Ready' && 'needs-you')}>
    <div className="lane-head"><span>{laneName}</span><small>{lane.cards.length}</small></div>
    <div className="lane-cards">{lane.cards.filter(([title, , , taskKey]) => !searchQuery || `${title} ${taskKey}`.toLowerCase().includes(searchQuery.toLowerCase())).map(([title, role, risk, taskKey, executionStatus, executionError], index) => {
      const key = taskKey || String(501 + laneIndex * 8 + index).padStart(4, '0')
      const actionable = lane.name !== 'Shipped'
      return <div className={cn('task-card', `risk-${risk}`, executionStatus === 'failed' && 'task-failed')} key={`${title}-${index}`}>
        <div className="task-title"><span className="task-spark" />{title}</div>
        <div className="task-meta"><span className="agent-avatar mini" style={{ background: agentColors[role] || '#64748b' }}>{role.slice(0, 1)}</span><span>{role}</span><span className="task-id">#{key}</span></div>
        {executionError && <div className="task-error">{executionError}</div>}
        <div className="task-progress"><span style={{ width: `${taskProgress(executionStatus)}%` }} /></div>
        {actionable && <div className="task-actions">
          {(lane.name === 'Todo' || lane.name === 'Working') && <button className="task-advance" onClick={() => onWorkspace?.(key)}><Play size={11} />{tr('工作区测试', 'Workspace test')}</button>}
          {lane.name === 'Ready' && <button className="task-advance" onClick={() => onReview?.(key)}><ShieldCheck size={11} />{tr('AI 审核', 'AI review')}</button>}
          {lane.name === 'Ready' && <button className="task-advance" onClick={() => onAdvance?.(key, lane.name, 'browser')}><Play size={11} />{tr('浏览器验证', 'Browser proof')}</button>}
          <button className="task-advance" onClick={() => onAdvance?.(key, lane.name, 'normal')}>{lane.name === 'Ready' ? <Check size={11} /> : <Play size={11} />}{lane.name === 'Ready' ? tr('审批并发货', 'Approve and ship') : tr('执行任务', 'Execute task')} <ArrowRight size={11} /></button>
        </div>}
      </div>
    })}</div>
  </div>
}
