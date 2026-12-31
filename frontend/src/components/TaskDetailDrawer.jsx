import { Check, CheckCircle2, Clock3, FileCheck2, Play, ShieldCheck, X } from 'lucide-react'

export function TaskDetailDrawer({ task, onClose, onAdvance, onWorkspace, onReview, onPublishGithub, tr }) {
  if (!task) return null

  const ready = task.lane === 'Ready'
  const shipped = task.lane === 'Shipped'
  const laneLabel = task.lane === 'Todo' ? tr('待处理', 'Todo') : task.lane === 'Working' ? tr('执行中', 'Working') : task.lane === 'Ready' ? tr('待审核', 'Ready') : tr('已发货', 'Shipped')
  const statusLabel = task.executionStatus === 'succeeded'
    ? tr('执行成功', 'Execution passed')
    : task.executionStatus === 'failed'
      ? tr('执行失败', 'Execution failed')
      : task.executionStatus === 'running'
        ? tr('执行中', 'Running')
        : tr('等待执行', 'Waiting to run')

  function run(action) {
    if (action === 'workspace') onWorkspace?.(task.taskKey)
    if (action === 'review') onReview?.(task.taskKey)
    if (action === 'browser') onAdvance?.(task.taskKey, task.lane, 'browser')
    if (action === 'advance') onAdvance?.(task.taskKey, task.lane, 'normal')
  }

  return <div className="drawer-backdrop" onClick={onClose}>
    <aside className="task-drawer" onClick={event => event.stopPropagation()} aria-label={tr('任务详情', 'Task details')}>
      <div className="drawer-head">
        <div>
          <span className="eyebrow">TASK #{task.taskKey}</span>
          <h2>{task.title}</h2>
        </div>
        <button className="icon-button" onClick={onClose} aria-label={tr('关闭任务详情', 'Close task details')}><X size={16} /></button>
      </div>

      <div className="drawer-status">
        <span className={`status-chip ${task.lane === 'Ready' ? 'amber' : task.lane === 'Shipped' ? 'green' : ''}`}>{laneLabel}</span>
        <span className={`status-dot ${task.executionStatus === 'failed' ? 'stopped' : 'running'}`} />
        <span>{statusLabel}</span>
        <span className={`risk-badge risk-${task.risk}`}>{task.risk} risk</span>
      </div>

      <div className="drawer-block drawer-owner">
        <span className="drawer-label">{tr('负责人', 'Owner')}</span>
        <div className="drawer-owner-line"><span className="agent-avatar" style={{ background: task.agentColor }}>{task.role.slice(0, 1)}</span><strong>{task.role}</strong><small>{tr('由软件工厂分配', 'Assigned by the factory')}</small></div>
      </div>

      {task.executionError && <div className="drawer-error">{task.executionError}</div>}

      <div className="drawer-block">
        <span className="drawer-label">{tr('执行进度', 'Execution progress')}</span>
        <div className="drawer-progress"><span style={{ width: `${task.progress}%` }} /></div>
        <div className="drawer-progress-meta"><span>{task.progress}%</span><span>{task.laneLabel}</span></div>
      </div>

      <div className="drawer-timeline">
        <TimelineItem done={task.lane !== 'Todo'} icon={<Check size={11} />} title={tr('已加入任务队列', 'Added to task queue')} detail={tr('Lead 已完成拆解', 'Lead completed planning')} />
        <TimelineItem done={task.lane === 'Working' || ready || shipped} active={task.lane === 'Todo'} icon={<Play size={10} />} title={tr('执行任务', 'Execute task')} detail={task.lane === 'Todo' ? tr('等待 Worker 接管', 'Waiting for a worker') : tr('执行记录已同步', 'Execution record synced')} />
        <TimelineItem done={ready || shipped} active={task.lane === 'Working'} icon={<FileCheck2 size={11} />} title={tr('验证与审核', 'Verify and review')} detail={ready ? tr('等待你的审批', 'Waiting for your approval') : tr('需要浏览器证明和 AI 审核', 'Browser proof and AI review')} />
        <TimelineItem done={shipped} active={ready} icon={<CheckCircle2 size={11} />} title={tr('发货', 'Ship')} detail={shipped ? tr('已进入已发货列表', 'Task is in the shipped list') : tr('审批后进入发货', 'Approval moves the task to shipped')} />
      </div>

      <div className="drawer-actions">
        {!shipped && (task.lane === 'Todo' || task.lane === 'Working') && <>
          <button className="outline-button drawer-action" aria-label={tr(`对 ${task.title} 运行工作区测试`, `Run workspace test for ${task.title}`)} onClick={() => run('workspace')}><Play size={13} />{tr('工作区测试', 'Workspace test')}</button>
          <button className="primary-button drawer-action" aria-label={tr(`执行 ${task.title}`, `Execute ${task.title}`)} onClick={() => run('advance')}><Play size={13} />{tr('执行任务', 'Execute task')}</button>
        </>}
        {ready && <>
          <button className="outline-button drawer-action" aria-label={tr(`审核 ${task.title}`, `Review ${task.title}`)} onClick={() => run('review')}><ShieldCheck size={13} />{tr('AI 审核', 'AI review')}</button>
          <button className="outline-button drawer-action" aria-label={tr(`验证 ${task.title}`, `Verify ${task.title}`)} onClick={() => run('browser')}><Play size={13} />{tr('浏览器验证', 'Browser proof')}</button>
          <button className="primary-button drawer-action" aria-label={tr(`审批并发货 ${task.title}`, `Approve and ship ${task.title}`)} onClick={() => run('advance')}><Check size={13} />{tr('审批并发货', 'Approve and ship')}</button>
        </>}
        {shipped && <div className="drawer-complete"><CheckCircle2 size={15} />{tr('任务已完成并发货', 'Task completed and shipped')}</div>}
        {shipped && onPublishGithub && <button className="primary-button drawer-action" onClick={() => onPublishGithub(task.taskKey)}>{tr('推送 GitHub 并创建 PR', 'Push to GitHub and create PR')}</button>}
      </div>
    </aside>
  </div>
}

function TimelineItem({ done, active, icon, title, detail }) {
  return <div className={`timeline-item ${done ? 'done' : ''} ${active ? 'active' : ''}`}><span>{icon}</span><div><strong>{title}</strong><small>{detail}</small></div><Clock3 size={11} /></div>
}
