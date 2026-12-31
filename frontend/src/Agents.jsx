import { useRef, useState } from 'react'
import { Check, CircleCheck, Cpu, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { Drawer, ProgressBar } from './Board'
import { useDialog } from './Dialog'
import { Sprite, spriteShapes } from './Sprite'
import { remote, crew as presets, phases, progress } from './factory'
import { useT } from './i18n'
import './agents.css'

const colors = presets.slice(0, 8).map(a => a.color).concat(['#fa534e', '#fc58b8'])
const titles = ['圆形', '菱形', '铃铛', '方形', '水滴', '豆子', '五边形', '兔子']

function AgentEditor({ initial, state, dispatch, close }) {
  const t = useT()
  const dialog = useDialog()
  const [draft, set] = useState(initial)
  const [saving, setSaving] = useState(false)
  const creating = initial.id == null
  const name = draft.name.trim()
  const duplicate = state.crew.some(a => !a.archived && a.id !== draft.id && a.name.toLowerCase() === name.toLowerCase())
  const busy = !creating && state.tasks.some(task => task.agent === draft.id && task.phase !== 'done')
  async function cancel(e) {
    if (saving) {
      e?.preventDefault()
      return
    }
    if (draft !== initial && !(await dialog.confirm({
      tone: 'warning',
      title: t('Discard changes?', '放弃更改？'),
      message: t('Discard unsaved changes?', '放弃未保存的更改？'),
      confirmLabel: t('Discard', '放弃更改'),
      cancelLabel: t('Keep editing', '继续编辑'),
    }))) {
      e?.preventDefault()
      return
    }
    close()
  }
  async function save(e) {
    e.preventDefault()
    if (!name || duplicate || saving) return
    setSaving(true)
    const result = await dispatch({ type: 'saveAgent', id: draft.id, agent: { ...draft, name, role: draft.role.trim(), prompt: draft.prompt.trim() }, now: Date.now() })
    setSaving(false)
    if (result !== false) close(true)
  }
  async function remove() {
    if (busy || saving) return
    const ok = await dialog.confirm({
      tone: 'danger',
      title: t('Remove agent', '移除员工'),
      message: t(`Remove ${initial.name}? Past tasks and activity will be kept.`, `移除「${initial.name}」？历史任务和活动记录会保留。`),
      confirmLabel: t('Remove', '移除'),
    })
    if (!ok) return
    setSaving(true)
    const result = await dispatch({ type: 'removeAgent', id: initial.id })
    setSaving(false)
    if (result !== false) close()
  }
  const palette = colors.includes(initial.color) ? colors : [...colors, initial.color]
  return <Drawer title={creating ? t('Add agent', '新增员工') : t('Edit agent', '编辑员工')} close={cancel}>
    <form className="task-editor agent-form" onSubmit={save}>
      <div className="agent-preview" style={{ '--ink': draft.color }}>
        <Sprite agent={draft} />
        <div><strong>{name || t('New agent','新员工')}</strong><small>{draft.role.trim() || t('Software engineer','软件工程师')}</small></div>
      </div>
      <div className="task-editor-pair">
        <label>{t('Name','员工名称')}
          <input required maxLength={24} value={draft.name} placeholder="Atlas" aria-invalid={duplicate}
            onChange={e => set({ ...draft, name: e.target.value })} />
        </label>
        <label>{t('Role','岗位')}
          <input maxLength={40} value={draft.role} placeholder={t('Software engineer','软件工程师')}
            onChange={e => set({ ...draft, role: e.target.value })} />
        </label>
      </div>
      {duplicate && <small role="alert">{t('This name is already in use.', '该员工名称已存在。')}</small>}
      <fieldset><legend>{t('Avatar', '头像样式')}</legend>
        <div className="agent-picker">{spriteShapes.map((shape, i) =>
          <button key={shape} type="button" aria-label={t(shape, titles[i])} aria-pressed={draft.shape === shape}
            onClick={() => set({ ...draft, shape })}><Sprite agent={{ ...draft, shape }} /></button>)}</div>
      </fieldset>
      <fieldset><legend>{t('Color','员工颜色')}</legend>
        <div className="agent-picker">{palette.map(color =>
          <button key={color} type="button" aria-label={color} aria-pressed={draft.color === color}
            onClick={() => set({ ...draft, color })}><i style={{ background: color }} /></button>)}</div>
      </fieldset>
      <label>{t('Preferred model','首选模型')}
        <select value={draft.modelId} onChange={e => set({ ...draft, modelId: e.target.value })}>
          <option value="">{t('Workspace default','工作区默认')}</option>
          {state.models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <small>{remote
          ? t('Used for tasks set to follow the assigned agent.', '用于选择「跟随接单员工」的任务。')
          : t('Used for demo tasks and tasks set to follow the assigned agent.', '用于示例任务和选择「跟随接单员工」的任务。')}</small>
      </label>
      <label>{t('System instructions','系统提示词')}
        <textarea rows="4" maxLength={4000} value={draft.prompt} onChange={e => set({ ...draft, prompt: e.target.value })}
          placeholder={t('Describe responsibilities and coding standards…', '描述工作职责、开发规范和交付要求…')} />
        <small>{remote
          ? t('Appended to the CrewAI instructions for tasks this agent claims.', '接单后作为附加要求写入 CrewAI 任务指令。')
          : t('Saved locally. No model requests are sent.', '仅保存在本地，暂不调用模型。')}</small>
      </label>
      <label className="agent-enabled"><input type="checkbox" checked={draft.enabled}
        onChange={e => set({ ...draft, enabled: e.target.checked })} />{t('Accept new tasks','允许领取新任务')}</label>
      {busy && <small>{t('Disable first and finish the current task before removal.', '请先停用，当前任务交付后即可移除。')}</small>}
      <div className="task-actions">
        {!creating && <button type="button" className="remove-agent" disabled={busy || saving} onClick={remove}><Trash2 size={15} />{t('Remove','移除')}</button>}
        <button type="button" className="secondary" disabled={saving} onClick={cancel}>{t('Cancel','取消')}</button>
        <button className="primary" disabled={!name || duplicate || saving}><Check size={15} />{creating ? t('Add agent','新增员工') : t('Save changes','保存修改')}</button>
      </div>
    </form>
  </Drawer>
}

export function Agents({ state, dispatch, open }) {
  const t = useT()
  const grid = useRef(null)
  const [editing, edit] = useState(null)
  const [query, search] = useState('')
  const [filter, select] = useState('all')
  const current = new Map(state.tasks.filter(task => task.phase !== 'done').map(task => [task.agent, task]))
  const labels = { all: t('All','全部'), busy: t('Working','忙碌'), idle: t('Idle','空闲'), off: t('Disabled','已停用') }
  const counts = { all: 0, busy: 0, idle: 0, off: 0 }
  const custom = state.crew.slice(presets.length).reverse()
  const roster = [...custom, ...state.crew.slice(0, presets.length)]
  const agents = roster.filter(a => !a.archived).map(agent => {
    const task = current.get(agent.id)
    const status = !agent.enabled ? 'off' : task ? 'busy' : 'idle'
    const model = state.models.find(m => m.id === (agent.modelId || state.defaultModelId))
    const role = agent.role || t('Software engineer','软件工程师')
    counts.all++
    counts[status]++
    return { agent, task, status, role, model }
  }).filter(({ agent, status, role, model }) => (filter === 'all' || status === filter) &&
    [agent.name, role, model?.name].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  function clear() {
    search('')
    select('all')
  }
  function create() {
    edit({ name: '', role: '', color: colors[state.crew.length % colors.length], shape: 'orb', enabled: true, prompt: '', modelId: '' })
  }
  return <section className="agents-page">
    <div className="tasks-toolbar">
      <div className="tasks-scope">{Object.entries(labels).map(([key, label]) =>
        <button key={key} aria-pressed={filter === key} onClick={() => select(key)}>{label} {counts[key]}</button>)}</div>
      <label className="tasks-search"><Search size={15} />
        <input type="search" aria-label={t('Search agents','搜索员工')} placeholder={t('Name, role or model','搜索名称、岗位或模型')}
          value={query} onChange={e => search(e.target.value)} />
      </label>
      <button className="primary" onClick={create}><Plus size={16} />{t('Add agent','新增员工')}</button>
    </div>
    {!agents.length && <div className="tasks-empty">
      {counts.all ? t('No matching agents','没有符合条件的员工') : t('Add an agent to start processing tasks.', '添加员工后即可开始派工。')}
      {counts.all > 0 && <button className="secondary" onClick={clear}>{t('Clear filters','清除筛选')}</button>}
    </div>}
    <div className="agent-grid" ref={grid}>
      {agents.map(({ agent, task, status, role, model }) => {
        const { name, id, enabled } = agent
        const toggle = enabled ? t('Disable','停用') : t('Enable','启用')
        return <article className="agent-card" key={id} data-status={status}>
          <header>
            <button className="agent-profile" onClick={() => open({ agent: id })} title={t('Agent details') + ' · ' + name}>
              <Sprite agent={agent} /><span><strong>{name}</strong><small>{role}</small></span>
            </button>
            <span className="agent-status"><i className="dot" />{!enabled && task ? t('Finishing','收尾中') : labels[status]}</span>
            <button className="icon-button" title={t('Edit','编辑') + ' ' + name} aria-label={t('Edit','编辑') + ' ' + name}
              onClick={() => edit(agent)}><Pencil size={15} /></button>
          </header>
          <button className="agent-job" onClick={() => open({ agent: id })}>
            {task ? <>
              <span className="agent-title">#{task.id} · {t(task.title)}</span>
              <span className="agent-stage">{t(phases[task.phase].label)}<span>{progress(task)}%</span></span>
              <ProgressBar task={task} agent={agent} />
            </> : <span>{enabled ? t('Waiting for a task','等待分配任务') : t('Not accepting tasks','已停止接单')}</span>}
          </button>
          <footer>
            <Cpu size={14} /><span title={model?.name}>{model?.name}</span>
            <CircleCheck size={14} />{state.totals[id] ?? 0} {t('shipped','已交付')}
            <label className="auto-control" title={toggle + ' ' + name}>
              <input type="checkbox" role="switch" aria-label={toggle + ' ' + name} checked={enabled}
                onChange={() => dispatch({ type: 'saveAgent', id, agent: { ...agent, enabled: !enabled }, now: Date.now() })} />
            </label>
          </footer>
        </article>
      })}
    </div>
    {editing && <AgentEditor initial={editing} state={state} dispatch={dispatch} close={saved => {
      if (saved && editing.id == null) {
        clear()
        grid.current.scrollTo(0, 0)
        window.scrollTo(0, 0)
      }
      edit(null)
    }} />}
  </section>
}
