import { Check, Pause, Play, Undo2, ChevronsRight, Plus, CircleCheck, Circle } from 'lucide-react'
import { phases, remote } from './factory'
import { useDialog } from './Dialog'
import { useT } from './i18n'
import './workflow.css'

export function RunControls({ state, dispatch, open }) {
  const t = useT()
  const pauseLabel = state.paused ? t('Resume', '恢复调度') : t('Pause', '暂停领取新任务')
  const speedLabel = t('Playback speed', '演示速度')
  return (
    <div className="run-controls">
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
  async function decide(type) {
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
    if (await dispatch({ type, id: task.id, now: Date.now(), reason }) === false) return
    close()
  }
  return (
    <>
      {task.error && <button className="primary" onClick={()=>decide('retry')}>重新执行</button>}
      {task.phase === 'review' && (
        <div className="decision">
          <button className="secondary" onClick={() => decide('rework')}><Undo2 size={15} />{t('Request fixes','退回修复')}</button>
          <button className="primary" onClick={() => decide('approve')}><Check size={16} />{t('Approve','审核通过')}</button>
        </div>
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
