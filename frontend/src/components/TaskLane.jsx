import { ArrowRight } from 'lucide-react'
import { agentColors } from '../data/factory'
import { cn } from '../lib/cn'

export function TaskLane({ lane, laneIndex, onAdvance, tr }) {
  const laneName = lane.name === 'Todo' ? tr('\u5f85\u5904\u7406', 'Todo') : lane.name === 'Working' ? tr('\u5de5\u4f5c\u4e2d', 'Working') : lane.name === 'Ready' ? tr('\u5f85\u5ba1\u6279', 'Ready') : tr('\u5df2\u53d1\u8d27', 'Shipped')
  return <div className={cn('lane', lane.name === 'Ready' && 'needs-you')}><div className="lane-head"><span>{laneName}</span><small>{lane.cards.length}</small></div><div className="lane-cards">{lane.cards.map(([title, role, risk, taskKey], index) => { const key = taskKey || String(501 + laneIndex * 8 + index).padStart(4, '0'); return <div className={cn('task-card', `risk-${risk}`)} key={`${title}-${index}`}><div className="task-title"><span className="task-spark" />{title}</div><div className="task-meta"><span className="agent-avatar mini" style={{ background: agentColors[role] || '#64748b' }}>{role.slice(0, 1)}</span><span>{role}</span><span className="task-id">#{key}</span></div><div className="task-progress"><span style={{ width: `${34 + ((index + laneIndex) * 19) % 60}%` }} /></div>{onAdvance && lane.name !== 'Shipped' && <button className="task-advance" onClick={() => onAdvance(key)}>{tr('\u63a8\u8fdb', 'Advance')} <ArrowRight size={11} /></button>}</div> })}</div></div>
}
