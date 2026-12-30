import { useEffect, useMemo, useState } from 'react'
import { Filter, MoreHorizontal } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { apiFetch } from '../lib/api'
import './page.css'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export function ActivityPage({ tr }) {
  const [items, setItems] = useState([])
  const [filter, setFilter] = useState('all')
  const [timeFilter, setTimeFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { let active = true; apiFetch('/api/activity').then(value => active && setItems(value)).catch(reason => active && setError(reason.message)); return () => { active = false } }, [])
  const visible = useMemo(() => items.filter(item => (filter === 'all' || item.role === filter) && (timeFilter === 'all' || (timeFilter === 'today' && item.time.includes('刚刚')) || (timeFilter === 'older' && !item.time.includes('刚刚')))), [filter, timeFilter, items])
  return <section className="page-view"><PageHeader eyebrow={tr('活动流', 'ACTIVITY')} title={tr('活动流', 'Activity')} description={tr('查看任务、Agent、审批和错误事件。', 'Task, agent, approval, and error events from the service.')} action={<div className="filter-group"><label className="select-control"><Filter size={14} /><select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">{tr('全部角色', 'All roles')}</option>{[...new Set(items.map(item => item.role))].map(role => <option key={role} value={role}>{role}</option>)}</select></label><label className="select-control"><select value={timeFilter} onChange={event => setTimeFilter(event.target.value)}><option value="all">{tr('全部时间', 'All time')}</option><option value="today">{tr('刚刚', 'Recent')}</option><option value="older">{tr('更早', 'Older')}</option></select></label></div>} /> {error && <div className="page-status error-state">{error}</div>}<div className="page-panel event-list">{visible.length ? visible.map(item => <button className="event-row" key={item.id} onClick={() => setSelected(item)}><span className="agent-avatar">{item.role.slice(0, 1)}</span><div><strong>{item.role}</strong><p>{item.text}</p></div><time>{item.time}</time><MoreHorizontal size={15} /></button>) : <EmptyState tr={tr} />}</div>{selected && <div className="inline-detail"><strong>{selected.role}</strong><span>{selected.text}</span><time>{selected.time}</time></div>}</section>
}

function EmptyState({ tr }) { return <div className="empty-state">{tr('暂无活动记录', 'No activity recorded')}</div> }
