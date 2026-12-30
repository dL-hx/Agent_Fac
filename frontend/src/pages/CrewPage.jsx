import { useEffect, useState } from 'react'
import { Bot, Power, ShieldCheck, Wrench } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export function CrewPage({ tr }) {
  const [crew, setCrew] = useState([])
  useEffect(() => { fetch(`${API_BASE}/api/crew`).then(response => response.ok ? response.json() : []).then(setCrew).catch(() => undefined) }, [])
  return <section className="page-view"><PageHeader eyebrow={tr('AI 员工', 'CREW')} title={tr('AI 员工', 'Crew')} description={tr('每个 Agent 都有明确角色和执行能力。', 'Every agent has a clear role and capability.')} /><div className="crew-page-grid">{crew.map(agent => <article className="crew-page-card" key={agent.agent_key}><div className="crew-card-head"><span className="crew-avatar-large">{agent.name.slice(0, 1)}</span><div><strong>{agent.name}</strong><span>{agent.role}</span></div><span className="offline-badge"><Power size={11} />{tr('离线', 'offline')}</span></div><div className="crew-capability"><Wrench size={14} />{agent.capability}</div><div className="crew-task-line"><ShieldCheck size={13} />{tr('负责任务', 'Tasks')}: {agent.tasks || tr('暂无', 'none')}</div></article>)}</div></section>
}
