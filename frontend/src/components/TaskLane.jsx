import { agentColors } from '../data/factory'
import { cn } from '../lib/cn'

export function TaskLane({ lane, laneIndex, onSelect, tr }) {
  return <div className={cn('lane', lane.name === 'Ready' && 'needs-you')}><div className="lane-head"><span>{tr(lane.name === 'Todo' ? '待处理' : lane.name === 'Working' ? '工作中' : lane.name === 'Ready' ? '待审批' : '已发货', lane.name)}</span><small>{lane.cards.length}</small></div><div className="lane-cards">{lane.cards.map(([title, role, risk, taskKey], i) => <button className={cn('task-card', `risk-${risk}`)} key={`${title}-${i}`} onClick={() => onSelect({ title, role, risk, id: taskKey || String(501 + laneIndex * 8 + i).padStart(4, '0'), lane: lane.name })}><div className="task-title"><span className="task-spark" />{title}</div><div className="task-meta"><span className="agent-avatar mini" style={{ background: agentColors[role] || '#64748b' }}>{role.slice(0, 1)}</span><span>{role}</span><span className="task-id">#{taskKey || String(501 + laneIndex * 8 + i).padStart(4, '0')}</span></div><div className="task-progress"><span style={{ width: `${34 + ((i + laneIndex) * 19) % 60}%` }} /></div></button>)}</div></div>
}
