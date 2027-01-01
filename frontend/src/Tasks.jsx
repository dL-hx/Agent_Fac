import { useState } from 'react'
import { ArrowUpRight, Building2, Check, Download, FileCode2, Flag, FolderCode, Image as ImageIcon, Pencil, Plus, RotateCcw, Search, UserRound, X } from 'lucide-react'
import { Category, Drawer, ProgressBar } from './Board'
import { useDialog } from './Dialog'
import { Sprite } from './Sprite'
import { categories, phases, progress } from './factory'
import { useT } from './i18n'
import { ImageField, ImageCount, TaskImages } from './TaskImages'
import { normalizeAttachments } from './taskDetails'
import './tasks.css'

const taskCategories = Object.keys(categories)

const units = {
  image: ['image', 'images', '张图片', '张图片'],
  item: ['item', 'items', '条', '条'],
}
function plural(t, count, one, many) {
  const [enOne, enMany, zhOne, zhMany] = units[one]
  return t(`${count} ${count === 1 ? enOne : enMany}`, `${count} ${count === 1 ? zhOne : zhMany}`)
}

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

function ProjectFiles({ task }) {
  const t = useT()
  const files = task.files
  const [active, setActive] = useState(files[0].path)
  const file = files.find(f => f.path === active) || files[0]
  function download(item) {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([item.content], { type: 'text/plain' }))
    link.download = item.path.split('/').pop()
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  return (
    <details className="task-project" open>
      <summary><FolderCode size={15} />{t('Delivered project', '交付项目')} · {files.length} {t('files', '个文件')}</summary>
      <div className="project-files">
        {files.map(f => (
          <button key={f.path} type="button" aria-pressed={f.path === file.path} title={f.path}
            onClick={() => setActive(f.path)}>
            <FileCode2 size={13} /><span>{f.path}</span>
          </button>
        ))}
      </div>
      <pre className="project-code" tabIndex={0}>{file.content}</pre>
      <div className="project-actions">
        <button className="secondary" type="button" onClick={() => download(file)}>
          <Download size={14} />{t('Download file', '下载该文件')}
        </button>
        <small>{t('These files are written into the workspace directory.', '这些文件已写入工作区目录，可在「工作区目录」中查看。')}</small>
      </div>
    </details>
  )
}

export function TaskBrief({ task, state }) {
  const t = useT()
  const criteria = (task.acceptance || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const model = task.model
  return (
    <div className="task-brief">
      {task.error && <p role="alert" style={{color:'var(--rose)'}}>{task.error}</p>}
      {task.plan && <><h3>主控分派 · 第 {task.attempt} 轮</h3><p>开发：{task.plan.developer}</p><p>审核：{task.plan.reviewer}</p></>}
      {task.summary && <><h3>主控结论</h3><p>{task.summary}</p></>}
      {task.audit && <><h3>审核报告</h3><p>{task.audit}</p></>}
      {task.checks && <p>{task.checks}</p>}
      {task.files?.length ? <ProjectFiles task={task} /> : task.artifact && <details><summary>开发成果 · 查看源码和说明</summary>
        <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{task.artifact}</pre>
        <button className="secondary" onClick={()=>{
          const link=document.createElement('a')
          link.href=URL.createObjectURL(new Blob([task.artifact],{type:'text/plain'}))
          link.download='task-'+task.id+'.md'
          link.click()
          setTimeout(()=>URL.revokeObjectURL(link.href),1000)
        }}>下载交付内容</button></details>}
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
      {task.attachments?.length > 0 && (
        <>
          <h3>{t('Images', '图片')} <small className="task-images-count">{task.attachments.length}</small></h3>
          <TaskImages attachments={task.attachments} />
        </>
      )}
    </div>
  )
}

function TaskPreview({ task, state, open }) {
  const t = useT()
  const agent = state.crew[task.agent]
  const images = task.attachments ?? []
  const criteria = (task.acceptance || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const updated = Math.max(task.finished ?? 0, 0)
  return (
    <article className="task-preview" aria-label={t('Task preview', '任务预览')}>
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
      {task.phase === 'done' ? <TaskBrief task={task} state={state} /> : (
        <div className="task-brief task-preview-brief">
          <dl>
            <dt>{t('Workspace', '工作区')}</dt><dd>{state.workspace.name}</dd>
            <dt>{t('Priority', '优先级')}</dt><dd><Priority value={task.priority} /></dd>
            <dt>{t('Category', '分类')}</dt><dd>{t(task.category)}</dd>
            <dt>{t('Images', '图片')}</dt><dd>{plural(t, images.length, 'image', 'images')}</dd>
            <dt>{t('Acceptance criteria', '验收标准')}</dt><dd>{plural(t, criteria.length, 'item', 'items')}</dd>
          </dl>
          <h3>{t('Description', '任务描述')}</h3>
          <p>{task.description ? (task.description.length > 280 ? task.description.slice(0, 280) + '…' : task.description) : t('No description', '暂无描述')}</p>
          {images.length > 0 && <TaskImages attachments={images} compact />}
        </div>
      )}
    </article>
  )
}

export function Tasks({ state, open }) {
  const t = useT()
  const { crew } = state
  const [query, setQuery] = useState('')
  const [phase, setPhase] = useState('')
  const [priority, setPriority] = useState('')
  const [category, setCategory] = useState('')
  const [withImages, setWithImages] = useState(false)
  const [sort, setSort] = useState('newest')
  const [scope, setScope] = useState('all')
  const [selected, setSelected] = useState(() => state.tasks.find(task => task.custom)?.id ?? state.tasks.find(task => task.phase !== 'done')?.id)
  const search = query.trim().toLowerCase()
  const counts = state.tasks.reduce((acc, task) => {
    acc.all++
    if (task.custom) acc.mine++
    if (task.phase !== 'done') acc.open++
    if (task.phase === 'review') acc.review++
    if (task.phase === 'done') acc.done++
    if (task.attachments?.length) acc.images++
    return acc
  }, { all: 0, mine: 0, open: 0, review: 0, done: 0, images: 0 })
  const matches = state.tasks.filter(task => {
    if (scope === 'mine' && !task.custom) return false
    if (scope === 'open' && task.phase === 'done') return false
    if (scope === 'review' && task.phase !== 'review') return false
    if (phase && phase !== task.phase) return false
    if (priority && priority !== task.priority) return false
    if (category && category !== task.category) return false
    if (withImages && !task.attachments?.length) return false
    if (!search) return true
    return ['#' + task.id, task.title, t(task.title), task.description, task.acceptance,
      task.source, task.model?.name, crew[task.agent]?.name,
      ...(task.attachments ?? []).map(image => image.name)].join(' ').toLowerCase().includes(search)
  }).sort((a, b) => {
    if (sort === 'oldest') return Number(!!a.custom) - Number(!!b.custom) || a.id - b.id
    if (sort === 'priority') return ({ high: 0, normal: 1, low: 2 }[a.priority] - { high: 0, normal: 1, low: 2 }[b.priority]) || b.id - a.id
    return Number(!!b.custom) - Number(!!a.custom) || b.id - a.id
  })
  const current = matches.find(task => task.id === selected) || matches[0]
  const hasFilters = search || phase || priority || category || withImages
  function clearFilters() {
    setQuery('')
    setPhase('')
    setPriority('')
    setCategory('')
    setWithImages(false)
  }
  return (
    <section className="tasks-page">
      <div className="tasks-stats" aria-label={t('Task overview', '任务概览')}>
        <button className="task-stat" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
          <span>{t('All tasks', '全部任务')}</span><strong>{counts.all}</strong>
        </button>
        <button className="task-stat" data-tone="working" aria-pressed={scope === 'open'} onClick={() => setScope(scope === 'open' ? 'all' : 'open')}>
          <span>{t('In progress', '进行中')}</span><strong>{counts.open}</strong>
        </button>
        <button className="task-stat" data-tone="review" aria-pressed={scope === 'review'} onClick={() => setScope(scope === 'review' ? 'all' : 'review')}>
          <span>{t('Awaiting review', '待审核')}</span><strong>{counts.review}</strong>
        </button>
        <button className="task-stat" data-tone="done" aria-pressed={scope === 'mine'} onClick={() => setScope(scope === 'mine' ? 'all' : 'mine')}>
          <span>{t('My tasks', '我的任务')}</span><strong>{counts.mine}</strong>
        </button>
        <button className="task-stat" data-tone="images" aria-pressed={withImages} onClick={() => setWithImages(value => !value)}>
          <span><ImageIcon size={13} aria-hidden="true" />{t('With images', '带图片')}</span><strong>{counts.images}</strong>
        </button>
      </div>
      <div className="tasks-toolbar">
        <label className="tasks-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" value={query} aria-label={t('Search tasks', '搜索任务')}
            placeholder={t('Search title, details, images…', '搜索标题、详情、图片名…')} onChange={event => setQuery(event.target.value)} />
        </label>
        <select aria-label={t('Stage', '阶段')} value={phase} onChange={event => setPhase(event.target.value)}>
          <option value="">{t('All stages', '全部阶段')}</option>
          {Object.entries(phases).map(([key, step]) => <option key={key} value={key}>{t(step.label)}</option>)}
        </select>
        <select aria-label={t('Priority', '优先级')} value={priority} onChange={event => setPriority(event.target.value)}>
          <option value="">{t('All priorities', '全部优先级')}</option>
          <PriorityOptions />
        </select>
        <select aria-label={t('Category', '分类')} value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">{t('All categories', '全部分类')}</option>
          {taskCategories.map(key => <option key={key} value={key}>{t(key)}</option>)}
        </select>
        <select aria-label={t('Sort', '排序')} value={sort} onChange={event => setSort(event.target.value)}>
          <option value="newest">{t('Newest first', '最新优先')}</option>
          <option value="oldest">{t('Oldest first', '最早优先')}</option>
          <option value="priority">{t('By priority', '按优先级')}</option>
        </select>
        {hasFilters && (
          <button type="button" className="tasks-clear" onClick={clearFilters}>
            <X size={13} aria-hidden="true" />{t('Clear filters', '清空筛选')}
          </button>
        )}
      </div>
      {current ? (
        <div className="tasks-split">
          <div className="tasks-list" role="listbox" aria-label={t('Tasks', '任务')}>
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
                  <ImageCount count={task.attachments?.length ?? 0} />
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
  const dialog = useDialog()
  const locked = task?.phase === 'done'
  // Done tasks are read-only and render the brief from the latest task record.
  const source = task
  const [title, setTitle] = useState(locked ? t(task.title) : task?.custom ? task.title : t(task?.title || ''))
  const [description, setDescription] = useState(source?.description ?? '')
  const [acceptance, setAcceptance] = useState(source?.acceptance ?? '')
  const [images, setImages] = useState(() => normalizeAttachments(source?.attachments))
  const [category, setCategory] = useState(source?.category ?? 'Feature')
  const [choice, setChoice] = useState(task?.model?.id ?? state.defaultModelId)
  const [sending, setSending] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [problems, setProblems] = useState({ title: '', description: '' })
  const readOnly = locked
  async function cancel(event) {
    if (!readOnly && dirty && !(await dialog.confirm({
      tone: 'warning',
      title: t('Discard changes?', '放弃更改？'),
      message: t('Discard unsaved changes?', '放弃未保存的任务修改？'),
      confirmLabel: t('Discard', '放弃更改'),
      cancelLabel: t('Keep editing', '继续编辑'),
    }))) {
      event?.preventDefault()
      return
    }
    close()
  }
  const savedModel = task?.model
  const canFollow = !task || task.phase === 'queue'
  const removed = savedModel && !state.models.some(model => model.id === savedModel.id)
  const sources = task?.source && !state.sources.includes(task.source) ? [task.source, ...state.sources] : state.sources
  function touch(field) {
    setDirty(true)
    if (problems[field]) setProblems(prev => ({ ...prev, [field]: '' }))
  }
  function validate() {
    const next = { title: '', description: '' }
    const trimmed = title.trim()
    if (!trimmed) next.title = t('Enter a task title.', '请填写任务标题。')
    else if (trimmed.length > 80) next.title = t('Keep the title within 80 characters.', '任务标题不能超过 80 个字符。')
    if (description.length > 10000) next.description = t('Keep the description within 10000 characters.', '任务描述不能超过 10000 个字符。')
    else if (acceptance.length > 5000) next.description = t('Keep the acceptance criteria within 5000 characters.', '验收标准不能超过 5000 个字符。')
    setProblems(next)
    return !next.title && !next.description
  }
  if (readOnly) {
    return (
      <Drawer title={t('Task details')} close={close}>
        <h2>{t(task.title)}</h2>
        <TaskBrief task={task} state={state} />
      </Drawer>
    )
  }
  const charCount = value => value.length.toLocaleString()
  async function submit(event) {
    event.preventDefault()
    if (sending) return
    if (!validate()) return
    const data = new FormData(event.currentTarget)
    setSending(true)
    const follow = canFollow && data.get('modelId') === 'agent'
    const result = await dispatch({
      type: task ? 'edit' : 'create', id: task?.id, title: title.trim(),
      description: description.trim(), acceptance: acceptance.trim(),
      attachments: normalizeAttachments(images),
      priority: data.get('priority'), modelId: follow ? 'agent' : data.get('modelId'),
      useAgentModel: follow, source: data.get('source'),
      category: data.get('category'), now: Date.now(),
    })
    setSending(false)
    if (result !== false) {
      setDirty(false)
      open({ task: result?.id ?? task?.id ?? state.nextTaskId })
    }
  }
  return (
    <Drawer title={task ? t('Edit task', '编辑任务') + ' #' + task.id : t('New task', '新建任务')} close={cancel}>
      <form className="task-editor" onSubmit={submit} noValidate
        onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !sending) submit(event) }}>
        <div className="task-workspace"><Building2 size={15} />{t('Workspace', '工作区')} · {state.workspace.name}</div>
         {state.api && <small>任务内容会提交给所选模型，由主控分派开发和审核。请勿填写密钥。成果是写入工作区目录的完整项目文件。</small>}
        <div className="task-field" data-invalid={problems.title || undefined}>
          <div className="task-field-head">
            <label htmlFor="task-title">{t('Task title', '任务标题')} <span aria-hidden="true">*</span></label>
            <small>{charCount(title)} / 80</small>
          </div>
          <input id="task-title" required maxLength={80} value={title} aria-invalid={!!problems.title}
            aria-describedby={problems.title ? 'task-title-error' : undefined}
            onChange={event => { setTitle(event.target.value); touch('title') }}
            placeholder={t('Add CSV export to reports', '为报表添加 CSV 导出功能')} />
          {problems.title && <p className="task-field-error" id="task-title-error" role="alert">{problems.title}</p>}
        </div>
        <div className="task-field" data-invalid={problems.description || undefined}>
          <div className="task-field-head">
            <label htmlFor="task-description">{t('Description', '任务描述')}</label>
            <small>{charCount(description)} / 10,000</small>
          </div>
          <textarea id="task-description" name="description" rows={5} maxLength={10000} value={description}
            aria-invalid={!!problems.description} aria-describedby="task-description-hint"
            onChange={event => { setDescription(event.target.value); touch('description') }}
            placeholder={t('Background, goals, context, links or anything the team should know. Paste screenshots or reference images below.', '补充背景、目标、范围说明、参考链接等；可粘贴或拖拽截图、参考图到下方。')} />
          <small id="task-description-hint">{t('Markdown and line breaks are kept as written.', '换行会原样保留，可写多段详情。')}</small>
          {problems.description && <p className="task-field-error" role="alert">{problems.description}</p>}
        </div>
        <ImageField value={images} onChange={next => { setImages(next); setDirty(true) }} />
        <div className="task-field">
          <div className="task-field-head">
            <label htmlFor="task-acceptance">{t('Acceptance criteria', '验收标准')}</label>
            <small>{charCount(acceptance)} / 5,000</small>
          </div>
          <textarea id="task-acceptance" name="acceptance" rows={3} maxLength={5000} value={acceptance}
            onChange={event => { setAcceptance(event.target.value); touch('description') }}
            placeholder={t('One criterion per line', '每行一条验收标准')} />
        </div>
        <div className="task-editor-pair">
          <label>{t('Priority', '优先级')}
            <select name="priority" defaultValue={task?.priority ?? 'normal'}><PriorityOptions /></select>
          </label>
          <label>{t('Category', '分类')}
            <select name="category" value={category} onChange={event => { setCategory(event.target.value); setDirty(true) }}>
              {Object.keys(categories).map(key => <option key={key} value={key}>{t(key)}</option>)}
            </select>
          </label>
        </div>
        <label>{t('Source', '任务来源')}
          <select name="source" defaultValue={task?.source ?? sources[0]} onChange={() => setDirty(true)}>
            {sources.map(source => <option key={source}>{source}</option>)}
          </select>
        </label>
        <label>{t('Model', '模型')}
          <select name="modelId" onChange={e => { setChoice(e.target.value); setDirty(true) }}
            defaultValue={canFollow && task?.useAgentModel ? 'agent' : savedModel?.id ?? state.defaultModelId}>
            {canFollow && <option value="agent">{t('Assigned agent’s model', '跟随接单员工')}</option>}
            {removed && <option value={savedModel.id}>{savedModel.name} · {t('Removed', '已移除')}</option>}
            {!removed && !state.models.length && <option value="">{t('Unassigned', '未分配')}</option>}
            {state.models.map(model => (
              <option key={model.id} value={model.id}>
                {model.name} · {model.model}{state.defaultModelId === model.id ? t(' (default)', '（默认）') : ''}
              </option>
            ))}
          </select>
          {canFollow && <small>{t('Follow assigned agent uses that employee’s preferred model, or the workspace default.', '选择「跟随接单员工」时使用该员工的首选模型，未设置则用工作区默认模型。')}</small>}
        </label>
        {state.warnings?.[choice] && <p style={{ color: 'var(--amber)' }}>{state.warnings[choice]}</p>}
        {task && dirty && task.phase !== 'queue' && (
          <p className="task-editor-note"><RotateCcw size={14} aria-hidden="true" />
            {t('Changing the task scope sends it back for rework. Details and images are carried over unchanged.', '修改任务范围后，任务会带着更新后的详情和图片重新进入处理流程。')}
          </p>
        )}
        <div className="task-actions">
          <button type="button" className="secondary" onClick={cancel}>{t('Cancel', '取消')}</button>
          <button className="primary" disabled={sending || !title.trim()} type="submit" aria-busy={sending || undefined}>
            {task ? <>{sending ? <RotateCcw size={16} className="spin" /> : <Check size={16} />}{sending ? t('Saving…', '保存中…') : t('Save changes', '保存修改')}</> :
              <>{sending ? <RotateCcw size={16} className="spin" /> : <Plus size={16} />}{sending ? t('Submitting…', '提交中…') : t('Add to queue', '加入派工队列')}</>}
          </button>
        </div>
      </form>
    </Drawer>
  )
}
