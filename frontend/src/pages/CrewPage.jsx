import { useEffect, useState } from 'react'
import { Power, ShieldCheck, Wrench } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { apiFetch } from '../lib/api'

export function CrewPage({ tr, workerStatus }) {
  const [crew, setCrew] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    apiFetch('/api/crew').then(value => active && setCrew(value)).catch(reason => active && setError(reason.message))
    return () => { active = false }
  }, [])
  return <section className="page-view"><PageHeader eyebrow={tr('AI 员工', 'CREW')} title={tr('AI 员工', 'Crew')} description={tr('每个 Agent 都有明确角色和执行能力。', 'Every agent has a clear role and capability.')} /><div className="page-panel page-status">{error || (workerStatus?.enabled ? tr('本地 Worker 已启用', 'Local worker enabled') : tr('本地 Worker 未启用', 'Local worker disabled'))}</div><div className="crew-page-grid">{crew.map(agent => { const online = agent.status === 'online' || workerStatus?.enabled; return <article className="crew-page-card" key={agent.agent_key}><div className="crew-card-head"><span className="crew-avatar-large">{agent.name.slice(0, 1)}</span><div><strong>{agent.name}</strong><span>{agent.role}</span></div><span className="offline-badge"><Power size={11} />{online ? tr('在线', 'online') : tr('离线', 'offline')}</span></div><div className="crew-capability"><Wrench size={14} />{agent.capability}</div><div className="crew-task-line"><ShieldCheck size={13} />{tr('负责任务', 'Tasks')}: {agent.tasks || tr('暂无', 'none')}</div></article> })}</div>{!error && !crew.length && <div className="empty-state">{tr('暂无智能体', 'No agents')}</div>}</section>
}
