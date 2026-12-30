import { AlertTriangle, ArrowUpRight, Bot } from 'lucide-react'
import { agentColors } from '../data/factory'

export function ActivityRail({ activity, state, setActiveView, openCommand, tr }) {
  const recent = (activity || []).slice(0, 5)
  return <aside className="right-rail">
    <div className="rail-header"><div><span className="eyebrow">NIGHT SHIFT</span><h2>{tr('操作日志', 'Operator log')}</h2></div></div>
    <div className="operator-card"><div className="operator-icon"><Bot size={20} /></div><div><strong>{state.worker_enabled ? tr('Worker 已启用', 'Worker enabled') : tr('手动模式', 'Manual mode')}</strong><span>{state.subtitle}</span></div><span className="status-chip green">{tr('已连接', 'connected')}</span></div>
    <div className="rail-section"><div className="section-title"><span>{tr('活动', 'Activity')}</span><button onClick={() => setActiveView('activity')}>{tr('查看全部', 'View all')} <ArrowUpRight size={12} /></button></div>{recent.length ? recent.map(item => <div className="activity-item" key={item.id}><span className="agent-avatar" style={{ background: agentColors[item.role] || '#64748b' }}>{item.role?.slice(0, 1)}</span><div><p><strong>{item.role}</strong> {item.text}</p><span>{item.time}</span></div></div>) : <div className="empty-state">{tr('暂无活动', 'No activity')}</div>}</div>
    <div className="rail-section"><div className="section-title"><span>{tr('审批队列', 'Approval queue')}</span><span className="queue-count">{state.waiting}</span></div><div className="approval-card"><div className="approval-icon"><AlertTriangle size={15} /></div><div><strong>{tr(`${state.waiting} 项待审批`, `${state.waiting} awaiting approval`)}</strong><span>{tr('需要验证证据和审批记录', 'Proof and review are required')}</span></div><button className="small-button" onClick={() => setActiveView('factory')}>{tr('查看', 'Review')}</button></div></div>
    <div className="rail-section agents-section"><div className="section-title"><span>{tr('工作中', 'Working')}</span><span className="online-count">{state.working}</span></div><div className="agent-list">{Object.keys(agentColors).slice(0, 6).map(role => <div className="agent-line" key={role}><span className="agent-avatar" style={{ background: agentColors[role] }}>{role.slice(0, 1)}</span><span>{role}</span><span className="agent-status">{state.working ? tr('活跃', 'active') : tr('空闲', 'idle')}</span></div>)}</div></div>
    <button className="outline-button" onClick={openCommand}>{tr('提交新任务', 'Submit work')}</button>
  </aside>
}
