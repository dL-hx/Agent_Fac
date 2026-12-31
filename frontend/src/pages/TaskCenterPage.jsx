import { useMemo, useState } from 'react'
import { CheckCircle2, Clock3, Filter, ListChecks, Search, ShieldCheck } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { normaliseTask } from '../components/TaskLane'
import { TaskDetailDrawer } from '../components/TaskDetailDrawer'
import '../task-center.css'

const laneOrder = ['Todo', 'Working', 'Ready', 'Shipped']
const labels = { all: ['全部任务', 'All tasks'], Todo: ['待处理', 'Todo'], Working: ['执行中', 'Working'], Ready: ['待审核', 'Ready'], Shipped: ['已发布', 'Shipped'] }

export function TaskCenterPage({ state, searchQuery, onAdvanceTask, onWorkspaceTask, onReview, onPublishGithub, tr }) {
  const [filter, setFilter] = useState('all')
  const [viewMode, setViewMode] = useState('team')
  const [localSearch, setLocalSearch] = useState('')
  const [selectedTask, setSelectedTask] = useState(null)
  const tasks = useMemo(() => laneOrder.flatMap((name, laneIndex) => {
    const lane = (state.lanes || []).find(item => item.name === name) || { name, cards: [] }
    return (lane.cards || []).map((card, index) => normaliseTask(lane, card, index, laneIndex))
  }), [state.lanes])
  const query = `${searchQuery || ''} ${localSearch}`.trim().toLowerCase()
  const visible = tasks.filter(task => (!query || `${task.title} ${task.role} ${task.taskKey}`.toLowerCase().includes(query)) && (filter === 'all' || task.lane === filter) && (viewMode === 'team' || task.lane === 'Ready'))
  return <section className="page-view task-center-page">
    <PageHeader eyebrow={tr('任务中心', 'TASK CENTER')} title={tr('工作空间任务中心', 'Workspace task center')} description={tr('集中管理同一工作空间的多次任务，从执行、审核到发布形成闭环。', 'Manage every run in one workspace from execution through review and release.')} />
    <div className="task-center-summary">
      <div><ListChecks size={18} /><strong>{tasks.length}</strong><span>{tr('总任务', 'Total tasks')}</span></div>
      <div><Clock3 size={18} /><strong>{tasks.filter(task => task.lane === 'Working').length}</strong><span>{tr('执行中', 'Working')}</span></div>
      <div><ShieldCheck size={18} /><strong>{tasks.filter(task => task.lane === 'Ready').length}</strong><span>{tr('待审核', 'Ready for review')}</span></div>
      <div><CheckCircle2 size={18} /><strong>{tasks.filter(task => task.lane === 'Shipped').length}</strong><span>{tr('已发布', 'Released')}</span></div>
    </div>
    <div className="task-center-toolbar">
      <div className="task-center-view-toggle" role="tablist" aria-label={tr('任务范围', 'Task scope')}><button role="tab" aria-selected={viewMode === 'team'} className={viewMode === 'team' ? 'active' : ''} onClick={() => setViewMode('team')}>{tr('当前工作空间', 'Workspace')}</button><button role="tab" aria-selected={viewMode === 'mine'} className={viewMode === 'mine' ? 'active' : ''} onClick={() => setViewMode('mine')}>{tr('待我处理', 'Needs me')}</button></div>
      <div className="task-center-tabs" role="tablist" aria-label={tr('任务状态筛选', 'Task status filter')}>
        {Object.keys(labels).map(key => <button key={key} role="tab" aria-selected={filter === key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{tr(...labels[key])}<em>{key === 'all' ? tasks.length : tasks.filter(task => task.lane === key).length}</em></button>)}
      </div>
      <label className="task-center-search"><Search size={14} /><input aria-label={tr('搜索任务中心', 'Search task center')} value={localSearch} onChange={event => setLocalSearch(event.target.value)} placeholder={tr('搜索任务、角色或编号', 'Search task, role, or ID')} /></label>
    </div>
    <div className="task-center-list">
      {visible.length ? visible.map(task => <article className={`task-center-row lane-${task.lane.toLowerCase()}`} key={task.taskKey} tabIndex={0} role="button" onClick={() => setSelectedTask(task)} onKeyDown={event => (event.key === 'Enter' || event.key === ' ') && setSelectedTask(task)}>
        <span className="task-center-status"><i />{tr(...(labels[task.lane] || [task.lane, task.lane]))}</span>
        <div className="task-center-main"><strong>{task.title}</strong><span>{task.role} · #{task.taskKey}</span></div>
        <div className="task-center-progress"><span><i><b style={{ width: `${task.progress}%` }} /></i>{task.progress}%</span></div>
        <div className="task-center-actions">
          {task.lane === 'Ready' && task.executionStatus === 'succeeded' && <button onClick={() => onReview?.(task.taskKey)}>{tr('AI 审核', 'AI review')}</button>}
          {task.lane === 'Ready' && task.executionStatus === 'succeeded' && <button onClick={() => onAdvanceTask?.(task.taskKey, task.lane, 'normal')}>{tr('审批并发布', 'Approve & release')}</button>}
          {(task.lane === 'Todo' || task.lane === 'Working') && <button onClick={() => onWorkspaceTask?.(task.taskKey)}>{tr('运行测试', 'Run tests')}</button>}
          {task.lane === 'Shipped' && <><span className="task-center-done">{tr('已完成', 'Complete')}</span><button onClick={event => { event.stopPropagation(); onPublishGithub?.(task.taskKey) }}>{tr('推送 GitHub', 'Push to GitHub')}</button></>}
        </div>
      </article>) : <div className="task-center-empty">{tr('没有符合筛选条件的任务', 'No tasks match this filter')}</div>}
    </div>
    <TaskDetailDrawer task={selectedTask} onClose={() => setSelectedTask(null)} onAdvance={onAdvanceTask} onWorkspace={onWorkspaceTask} onReview={onReview} onPublishGithub={onPublishGithub} tr={tr} />
  </section>
}
