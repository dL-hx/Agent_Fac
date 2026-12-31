import { useState } from 'react'
import { ArrowUpRight, Building2, Check, Flag, Pencil, Plus, Search, UserRound } from 'lucide-react'
import { Category, Drawer, ProgressBar } from './Board'
import { Sprite } from './Sprite'
import { categories, phases, progress } from './factory'
import { useT } from './i18n'
import './tasks.css'

const priorities = {
  high: ['High', '高'],
  normal: ['Normal', '普通'],
  low: ['Low', '低'],
}

function Priority({ value = 'normal', compact = false }) {
  const t = useT()
  const text = t(...priorities[value])
  return (
    <span className="task-priority" data-priority={value} title={t('Priority', '优先级') + ' · ' + text}>
      <Flag size={14} aria-label={text} fill={value === 'high' ? 'currentColor' : 'none'} />
      {!compact && text}
    </span>
  )
}

function PriorityOptions() {
  const t = useT()
  return Object.entries(priorities).map(([key, names]) => <option key={key} value={key}>{t(...names)}</option>)
}

export function TaskBrief({ task, state }) {
  const t = useT()
  const criteria = (task.acceptance || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const model = task.model
  return (
    <div className="task-brief">
      <dl>
        <dt>{t('Workspace', '工作区')}</dt><dd>{state.workspace.name}</dd>
        <dt>{t('Priority', '优先级')}</dt><dd><Priority value={task.priority} /></dd>
        <dt>{t('Model', '模型')}</dt>
        <dd>{task.useAgentModel && task.phase === 'queue' ? t('Assigned agent’s model', '跟随接单员工') : model ? (
          <>
            {model.name}
            <small>{[model.provider, model.model].filter(Boolean).join(' · ')}</small>
          </>
        ) : t('Unassigned', '未分配')}</dd>
      </dl>
      <h3>{t('Description', '任务描述')}</h3>
      <p>{task.description || t('No description', '暂无描述')}</p>
      <h3>{t('Acceptance criteria', '验收标准')}</h3>
      {criteria.length ? (
        <ul>{criteria.map((line, i) => <li key={i}>{line}</li>)}</ul>
      ) : <p>{t('No criteria added', '暂无验收标准')}</p>}
    </div>
  )
}

function TaskPreview({ task, state, open }) {
  const t = useT()
  const agent = state.crew[task.agent]
  return (
    <article className="task-preview">
      <div className="card-meta"><span className="number">#{task.id} · {task.source}</span><Category task={task} /></div>
      <h2>{t(task.title)}</h2>
      <div className="task-assignee">
        {agent ? <><Sprite agent={agent} />{agent.name}</> : <><UserRound size={16} />{t('Unassigned', '未分配')}</>}
        <span>{t(phases[task.phase].label)} · {progress(task)}%</span>
      </div>
      {agent && <ProgressBar task={task} agent={agent} />}
      <div className="task-actions">
        <button className="primary" onClick={() => open({ task: task.id })}>
          {t('Task details')}<ArrowUpRight size={15} />
        </button>
        {task.phase !== 'done' && (
          <button className="secondary" onClick={() => open({ edit: task.id })}>
            <Pencil size={14} />{t('Edit', '编辑')}
          </button>
        )}
      </div>
      <TaskBrief task={task} state={state} />
    </article>
  )
}

export function Tasks({ state, open }) {
  const t = useT()
  const { crew } = state
  const [query, setQuery] = useState('')
  const [phase, setPhase] = useState('')
  const [priority, setPriority] = useState('')
  const [mine, setMine] = useState(false)
  const [selected, setSelected] = useState(() => state.tasks.find(task => task.custom)?.id ?? state.tasks.find(task => task.phase !== 'done')?.id)
  const search = query.trim().toLowerCase()
  const matches = state.tasks.filter(task => {
    if (mine && !task.custom) return false
    if (phase && phase !== task.phase) return false
    if (priority && priority !== task.priority) return false
    if (!search) return true
    return ['#' + task.id, task.title, t(task.title), task.description, task.acceptance,
      task.source, task.model?.name, crew[task.agent]?.name].join(' ').toLowerCase().includes(search)
  }).sort((a, b) => Number(!!b.custom) - Number(!!a.custom) || b.id - a.id)
  const current = matches.find(task => task.id === selected) || matches[0]
  const hasFilters = search || phase || priority
  function clearFilters() {
    setQuery('')
    setPhase('')
    setPriority('')
  }
  return (
    <section className="tasks-page">
      <div className="tasks-toolbar">
        <div className="tasks-scope">
          <button aria-pressed={!mine} onClick={() => setMine(false)}>{t('All tasks', '全部任务')}</button>
          <button aria-pressed={mine} onClick={() => setMine(true)}>{t('My tasks', '我的任务')}</button>
        </div>
        <label className="tasks-search">
          <Search size={15} />
          <input type="search" value={query} aria-label={t('Search tasks', '搜索任务')}
            placeholder={t('Search tasks', '搜索任务')} onChange={event => setQuery(event.target.value)} />
        </label>
        <select aria-label={t('Stage', '阶段')} value={phase} onChange={event => setPhase(event.target.value)}>
          <option value="">{t('All stages', '全部阶段')}</option>
          {Object.entries(phases).map(([key, step]) => <option key={key} value={key}>{t(step.label)}</option>)}
        </select>
        <select aria-label={t('Priority', '优先级')} value={priority} onChange={event => setPriority(event.target.value)}>
          <option value="">{t('All priorities', '全部优先级')}</option>
          <PriorityOptions />
        </select>
      </div>
      {current ? (
        <div className="tasks-split">
          <div className="tasks-list">
            <div className="tasks-columns">
              <span>{t('Task', '任务')} · {matches.length}</span>
              <span>{t('Stage', '阶段')}</span>
              <span>{t('Agent', '员工')}</span>
            </div>
            {matches.map(task => (
              <button key={task.id} className="tasks-entry" aria-pressed={task.id === current.id}
                onClick={() => setSelected(task.id)}>
                <span className="tasks-label">
                  <Priority value={task.priority} compact />
                  <span className="number">#{task.id}</span>
                  <strong>{t(task.title)}</strong>
                </span>
                <span className="tasks-stage" data-lane={phases[task.phase].lane}>
                  <i className="dot" />{t(phases[task.phase].label)}
                </span>
                <span className="tasks-owner">
                  {crew[task.agent] ? <><Sprite agent={crew[task.agent]} /><span>{crew[task.agent].name}</span></> : t('Unassigned', '未分配')}
                </span>
              </button>
            ))}
          </div>
          <TaskPreview key={current.id} task={current} state={state} open={open} />
        </div>
      ) : (
        <div className="tasks-empty">
          {hasFilters ? t('No matching tasks', '没有匹配的任务') : t('No tasks yet', '暂无任务')}
          {hasFilters ? <button className="secondary" onClick={clearFilters}>{t('Clear filters', '清空筛选')}</button> :
            <button className="primary" onClick={() => open({ create: true })}><Plus size={16} />{t('New task', '新建任务')}</button>}
        </div>
      )}
    </section>
  )
}

export function TaskEditor({ state, task, dispatch, open, close }) {
  const t = useT()
  const [title, setTitle] = useState(task?.title || '')
  const [dirty, setDirty] = useState(false)
  function cancel(event) {
    if (dirty && !window.confirm(t('Discard unsaved changes?', '放弃未保存的任务修改？'))) {
      event?.preventDefault()
      return
    }
    close()
  }
  const savedModel = task?.model
  const canFollow = !task || task.phase === 'queue'
  const removed = savedModel && !state.models.some(model => model.id === savedModel.id)
  const sources = task?.source && !state.sources.includes(task.source) ? [task.source, ...state.sources] : state.sources
  if (task?.phase === 'done') {
    return (
      <Drawer title={t('Task details')} close={close}>
        <h2>{t(task.title)}</h2>
        <TaskBrief task={task} state={state} />
      </Drawer>
    )
  }
  function submit(event) {
    event.preventDefault()
    if (!title.trim()) return
    const data = new FormData(event.currentTarget)
    dispatch({
      type: task ? 'edit' : 'create', id: task?.id, title: title.trim(),
      description: data.get('description').trim(), acceptance: data.get('acceptance').trim(),
      priority: data.get('priority'), modelId: data.get('modelId'), source: data.get('source'),
      useAgentModel: data.get('modelId') === 'agent',
      category: data.get('category'), now: Date.now(),
    })
    open({ task: task?.id ?? state.nextTaskId })
  }
  return (
    <Drawer title={task ? t('Edit task', '编辑任务') + ' #' + task.id : t('New task', '新建任务')} close={cancel}>
      <form className="task-editor" onChange={() => setDirty(true)} onSubmit={submit}>
        <div className="task-workspace"><Building2 size={15} />{t('Workspace', '工作区')} · {state.workspace.name}</div>
        <label>{t('Task title', '任务标题')}
          <input required maxLength={80} value={title} onChange={event => setTitle(event.target.value)}
            placeholder={t('Add CSV export to reports', '为报表添加 CSV 导出功能')} />
        </label>
        <label>{t('Description', '任务描述')}
          <textarea name="description" maxLength={10000} rows={4} defaultValue={task?.description}
            placeholder={t('Export the filtered rows in the current sort order.', '按当前排序导出筛选后的记录。')} />
        </label>
        <label>{t('Acceptance criteria', '验收标准')}
          <textarea name="acceptance" maxLength={5000} rows={3} defaultValue={task?.acceptance}
            placeholder={t('One criterion per line', '每行一条验收标准')} />
        </label>
        <div className="task-editor-pair">
          <label>{t('Priority', '优先级')}
            <select name="priority" defaultValue={task?.priority ?? 'normal'}><PriorityOptions /></select>
          </label>
          <label>{t('Category', '分类')}
            <select name="category" defaultValue={task?.category ?? 'Feature'}>
              {Object.keys(categories).map(key => <option key={key} value={key}>{t(key)}</option>)}
            </select>
          </label>
        </div>
        <label>{t('Source', '任务来源')}
          <select name="source" defaultValue={task?.source ?? sources[0]}>
            {sources.map(source => <option key={source}>{source}</option>)}
          </select>
        </label>
        <label>{t('Model', '模型')}
          <select name="modelId" defaultValue={canFollow && task?.useAgentModel ? 'agent' : savedModel?.id ?? state.defaultModelId}>
            {canFollow && <option value="agent">{t('Assigned agent’s model', '跟随接单员工')}</option>}
            {removed && <option value={savedModel.id}>{savedModel.name} · {t('Removed', '已移除')}</option>}
            {!removed && !state.models.length && <option value="">{t('Unassigned', '未分配')}</option>}
            {state.models.map(model => (
              <option key={model.id} value={model.id}>
                {model.name} · {model.model}{state.defaultModelId === model.id ? t(' (default)', '（默认）') : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="task-actions">
          <button type="button" className="secondary" onClick={cancel}>{t('Cancel', '取消')}</button>
          <button className="primary" disabled={!title.trim()} type="submit">
            {task ? <><Check size={16} />{t('Save changes', '保存修改')}</> :
              <><Plus size={16} />{t('Add to queue', '加入派工队列')}</>}
          </button>
        </div>
      </form>
    </Drawer>
  )
}
