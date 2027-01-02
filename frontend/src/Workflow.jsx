import { Check, Pause, Play, Undo2, ChevronsRight, Plus, CircleCheck, Circle, Trash2, Eraser } from 'lucide-react'
import { phases, remote } from './factory'
import { useDialog } from './Dialog'
import { useT } from './i18n'
import './workflow.css'

export function RunControls({ state, dispatch, open }) {
  const t = useT()
  const dialog = useDialog()
  const pauseLabel = state.paused ? t('Resume', '恢复调度') : t('Pause', '暂停领取新任务')
  const speedLabel = t('Playback speed', '演示速度')
  async function clearTasks() {
    if (!(await dialog.confirm({
      tone: 'warning',
      title: t('Clear tasks', '清空任务'),
      message: t('Delete all tasks? Running tasks are kept; everything else (including shipped) is removed.', '删除全部任务？正在执行中的任务会保留，其余任务（含已交付）将被删除。'),
      confirmLabel: t('Clear all', '清空'),
    }))) return
    await dispatch({ type: 'clearTasks', now: Date.now() })
  }
  return (
    <div className="run-controls">
      {!remote && <label className="auto-control">
        <input type="checkbox" role="switch" checked={state.auto} onChange={() => dispatch({ type: 'auto' })} />
        {t('Auto-approve', '自动审核')}
      </label>}

        {/* 将来可增加字段审核闭环 */}
    <label className="auto-control">
        <input type="checkbox" role="switch" checked={state.auto} onChange={() => dispatch({ type: 'auto' })} />
        {t('Auto-approve', '自动审核')}
      </label>


      <div className="speed-group">
        <button className="icon-button" title={pauseLabel} aria-label={pauseLabel} onClick={() => dispatch({ type: 'pause', now: Date.now() })}>
          {state.paused ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
        </button>
        {!remote && <label className="speed" title={speedLabel}>
          <ChevronsRight size={16} />{state.speed}×
          <select aria-label={speedLabel} value={state.speed} onChange={e => dispatch({ type: 'speed', speed: Number(e.target.value) })}>
            {[1, 2, 4].map(value => <option value={value} key={value}>{value}×</option>)}
          </select>
        </label>}
      </div>
      <button className="secondary" onClick={clearTasks} disabled={!state.tasks.length} title={t('Delete all tasks except running ones', '删除除执行中以外的全部任务')}>
        <Eraser size={15} />{t('Clear tasks', '清空任务')}
      </button>
      <button className="primary" onClick={() => open({ create: true })}>
        <Plus size={16} />{t('New task', '新建任务')}
      </button>
    </div>
  )
}

export function TaskFlow({ task, dispatch, close, children }) {
  const t = useT()
  const dialog = useDialog()
  const steps = Object.keys(phases)
  const current = steps.indexOf(task.phase)
  async function decide(type, stage) {
    let reason = ''
    if (remote && type === 'rework') {
      reason = await dialog.prompt({
        tone: 'warning',
        title: t('Request fixes', '退回修复'),
        message: t('Describe what needs to change. The notes are sent back to the assigned agent with the task.', '说明需要修改的内容，意见会随任务反馈给接单员工。'),
        label: t('Fix instructions', '修改意见'),
        placeholder: t('Optional…', '选填…'),
        confirmLabel: t('Request fixes', '退回修复'),
      })
      if (reason === null) return
    }
    if (await dispatch({ type, stage, id: task.id, now: Date.now(), reason }) === false) return
    close()
  }
  async function remove() {
    if (!(await dialog.confirm({
      tone: 'warning',
      title: t('Delete task', '删除任务'),
      message: t(`Delete task #${task.id}? Its history stays archived.`, `删除任务 #${task.id}？历史记录会保留归档。`),
      confirmLabel: t('Delete', '删除'),
    }))) return
    if (await dispatch({ type: 'removeTask', id: task.id, now: Date.now() }) === false) return
    close()
  }
  return (
    <>
      {remote && (task.error || task.phase === 'review') && (
        <div className="decision" style={{ flexWrap: 'wrap' }}>
          {task.error && <button className="primary" onClick={() => decide('retryStep')}>
            {t('Retry failed step', '重试失败步骤')}</button>}
          {task.recommended === false && <strong>{t('AI suggests changes', 'AI 建议修改')}</strong>}
          <select className="secondary" aria-label={t('Restart from', '选择重试步骤')} value=""
            onChange={e => decide('retryStep', e.target.value)}>
            <option value="" disabled>{t('Restart from…', '从指定步骤重试…')}</option>
            <option value="plan">{t('Plan', '重新规划')}</option>
            {task.plan && <option value="code">{t('Develop', '开发实现')}</option>}
            {!!task.files?.length && <option value="qa">{t('QA', '质量复核')}</option>}
            {task.qaPassed != null && <option value="lead">{t('Acceptance', '验收总结')}</option>}
          </select>
        </div>
      )}
      {task.phase === 'review' && (
        <div className="decision">
          <button className="secondary" onClick={() => decide('rework')}><Undo2 size={15} />{t('Request fixes','退回修复')}</button>
          <button className="primary" onClick={() => decide('approve')}><Check size={16} />{t('Approve','审核通过')}</button>
        </div>
      )}
      {['queue', 'done', 'fix', 'review'].includes(task.phase) && (
        <button className="secondary" onClick={remove}><Trash2 size={15} />{t('Delete task', '删除任务')}</button>
      )}
      {children}
      {!remote && <ol className="steps">
        {steps.map((phase, i) => (
          <li key={phase} aria-current={current === i ? 'step' : undefined}>
            {current > i || task.phase === 'done' ? <CircleCheck size={15} /> : <Circle size={15} />}
            {t(phases[phase].label)}
          </li>
        ))}
      </ol>}
    </>
  )
}
