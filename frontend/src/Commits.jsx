import { useState } from 'react'
import { BookMarked, GitBranch, GitCommitHorizontal, History, FileCode2, Sparkles, CloudUpload, CircleCheck, ChevronDown, Files } from 'lucide-react'
import { useT } from './i18n'
import { remote } from './factory'
import { GitHub } from './GitHub'
import { sampleRepo, generateMessage, commitChanges } from './commitDemo'
import './commits.css'

function backendRepo(state, project) {
  const raw = state.repos?.[project] ?? { github: null, pending: [], history: [] }
  const files = []
  for (const entry of raw.pending ?? []) {
    const saved = entry.workspaceFiles ?? (entry.workspaceFile ? [entry.workspaceFile] : [])
    for (const file of entry.files ?? []) files.push({
      ...file, error: entry.error || '', workspaceFile: saved.includes(file.path) ? file.path : '', workspaceError: entry.workspaceError || '',
    })
  }
  return { github: raw.github ?? null, files, history: raw.history ?? [], selected: files.map(f => f.path), draft: null }
}

function Stats({ files }) {
  const lines = files.flatMap(f => f.lines)
  return <span className="git-stats">
    <b>+{lines.filter(l => l.startsWith('+')).length}</b>
    <b>−{lines.filter(l => l.startsWith('-')).length}</b>
  </span>
}

function Diff({ file, selected, toggle }) {
  const t = useT()
  let before = 0, after = 0
  return <details className="git-file" open>
    <summary>
      <ChevronDown size={15} />
      {toggle && <input type="checkbox" aria-label={file.path} checked={selected} onChange={toggle} />}
      <FileCode2 size={15} /> <strong>{file.path}</strong>
      <small>{file.lines.every(l => l.startsWith('+')) ? t('Added','新增') : file.lines.every(l => l.startsWith(' ')) ? t('Unchanged','未变更') : t('Modified','修改')}</small>
      <Stats files={[file]} />
    </summary>
    <div className="git-code" tabIndex={0}>
      <div>{file.lines.map((line, i) => (
        <div key={i} data-sign={line[0]}>
          <i>{line[0] !== '+' && ++before}</i><i>{line[0] !== '-' && ++after}</i>
          <span>{line[0]}</span>{line.slice(1)}
        </div>
      ))}</div>
    </div>
  </details>
}

export function Commits({ state, dispatch }) {
  const t = useT()
  const projects = state.sources.length ? state.sources : [state.workspace.name]
  const [current, choose] = useState(projects[0])
  const project = projects.includes(current) ? current : projects[0]
  const getRepo = name => remote
    ? backendRepo(state, name)
    : (Object.hasOwn(state.repos ?? {}, name) ? state.repos[name] : sampleRepo(name))
  const repo = getRepo(project)
  const [revision, view] = useState(null)
  const [review, confirm] = useState(null)
  const [receipt, setReceipt] = useState(null)
  const [selection, setSelection] = useState({})
  const [drafts, setDrafts] = useState({})
  const [busy, setBusy] = useState(false)
  const commit = repo.history.find(item => item.id === revision)
  const target = commit ? commit.target : repo.github
  const files = commit?.files ?? repo.files
  const selectedPaths = remote ? (selection[project] ?? repo.files.map(f => f.path)) : repo.selected
  const selected = repo.files.filter(file => selectedPaths.includes(file.path))
  const errors = [...new Set(repo.files.map(file => file.error).filter(Boolean))]
  const workspaceErrors = [...new Set(repo.files.map(file => file.workspaceError).filter(Boolean))]
  const workspaceSaved = repo.files.filter(file => file.workspaceFile).length
  const generated = generateMessage(project, selected, t)
  const message = remote ? (drafts[project] ?? generated) : (repo.draft ?? generated)
  const signature = JSON.stringify([project, selected.map(f => f.path), message, repo.github])
  const approved = review === signature

  function save(next) {
    confirm(null)
    setReceipt(null)
    dispatch({ type: 'saveRepo', project, repo: next })
  }
  async function saveGithub(next) {
    confirm(null)
    setReceipt(null)
    if (remote) {
      const result = await dispatch({ type: 'saveGithub', project, config: next })
      return result !== false
    }
    dispatch({ type: 'saveRepo', project, repo: { ...repo, github: next } })
    return true
  }
  function toggle(path) {
    confirm(null)
    setReceipt(null)
    if (remote) {
      const paths = selectedPaths.includes(path)
        ? selectedPaths.filter(p => p !== path) : [...selectedPaths, path]
      setSelection({ ...selection, [project]: paths })
      return
    }
    const paths = repo.selected.includes(path)
      ? repo.selected.filter(p => p !== path) : [...repo.selected, path]
    save({ ...repo, selected: paths })
  }
  function updateDraft(value) {
    confirm(null)
    setReceipt(null)
    if (remote) {
      setDrafts({ ...drafts, [project]: value })
      return
    }
    save({ ...repo, draft: value })
  }
  function generate() {
    confirm(null)
    if (remote) {
      setDrafts({ ...drafts, [project]: null })
      return
    }
    save({ ...repo, draft: null })
  }
  async function submit() {
    if (busy || !approved || !message.trim() || !selected.length) return
    if (remote) {
      setBusy(true)
      const result = await dispatch({
        type: 'commitRepo', project, paths: selected.map(file => file.path), message: message.trim(),
      })
      setBusy(false)
      if (!result) return
      setSelection(({ ...rest }) => { const next = { ...rest }; delete next[project]; return next })
      setDrafts(({ ...rest }) => { const next = { ...rest }; delete next[project]; return next })
      confirm(null)
      const id = result.commit?.id
      setReceipt(id)
      view(id)
      return
    }
    const id = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0').slice(0, 7)
    save(commitChanges(repo, message, id, Date.now()))
    setReceipt(id)
    view(id)
  }

  return <div className="git-page">
    <GitHub key={project} project={project} config={repo.github} ready={state.githubReady} save={saveGithub} />
    <aside className="git-side">
      <section>
        <h2><BookMarked size={16} />{t('Projects','项目')} · {projects.length}</h2>
        {projects.map(name => <button key={name} aria-pressed={name === project}
          onClick={() => { choose(name); view(null); confirm(null); setReceipt(null) }}>
          <span>{name}</span><b>{getRepo(name).files.length}</b>
        </button>)}
      </section>
      <section>
        <h2><History size={16} />{t('Commit history','提交历史')}</h2>
        <button aria-pressed={!commit} onClick={() => view(null)}>
          <Files size={15} />{t('Pending changes','待提交改动')}<b>{repo.files.length}</b>
        </button>
        {repo.history.map(item => <button key={item.id} aria-pressed={item === commit} onClick={() => view(item.id)}>
          <GitCommitHorizontal size={16} />
          <span>{item.message.split('\n')[0]}<small>{item.taskId && <b>{remote ? t('Delivery','交付') : t('Auto','自动')}</b>} <code>{item.id}</code> · {item.time ? new Date(item.time).toLocaleString() : item.author}</small></span>
        </button>)}
      </section>
    </aside>

    <section className="git-diffs" key={project + ':' + (commit?.id ?? repo.history.length + ':' + repo.files.length)}>
      <h2>{commit?.taskId ? t('Delivery receipt','交付记录') : commit ? t('Committed files','已提交文件') : t('Code review','代码审核')} · {files.length}
        <Stats files={files} />
      </h2>
      {files.map(file => <Diff key={file.path} file={file} selected={repo.files.some(f => f.path === file.path) && selectedPaths.includes(file.path)}
        toggle={commit ? null : () => toggle(file.path)} />)}
      {!files.length && <div className="git-empty"><CircleCheck size={28} />{t('Working tree clean','暂无待提交改动')}
        {!remote && <button className="secondary" onClick={() => save({ ...repo, ...sampleRepo(project), history: repo.history })}>
          {t('Load sample changes','重新载入示例改动')}
        </button>}
      </div>}
    </section>

    <section className="git-editor">
      <h2><GitBranch size={16} />{target?.repository ?? project} <code>{target ? target.branch : remote ? t('Local','本地') : 'main'}</code></h2>
      {commit ? <>
        {receipt === commit.id && <p role="status"><CircleCheck size={16} />{remote
          ? target ? t('Pushed to GitHub','已推送到 GitHub') : t('Local commit saved','本地提交已保存')
          : target ? t('Simulated GitHub push complete','已模拟推送到 GitHub') : t('Local commit saved','本地提交已保存')}</p>}
        {commit.taskId && <p><CircleCheck size={16} />{remote ? t('Delivery for task','交付任务') : t('Auto-commit','自动提交')} · #{commit.taskId} · {commit.author}</p>}
        <h2>{t('Commit details','提交详情')} <code>{commit.id}</code></h2>
        <pre>{commit.message}</pre>
        <small>{commit.time ? new Date(commit.time).toLocaleString() : commit.author}</small>
        <button className="secondary" onClick={() => view(null)}>{t('Back to changes','返回待提交改动')} ({repo.files.length})</button>
      </> : files.length > 0 && <>
        {errors.length > 0 && <p className="git-alert" role="alert">{t('Last push failed: ','上次推送失败：')}{errors.join('；')}</p>}
        {workspaceErrors.length > 0 && <p className="git-alert" role="alert">{workspaceErrors.join('；')}</p>}
        {workspaceSaved > 0 && <p className="git-note"><CircleCheck size={15} />{t(
          `${workspaceSaved} project file(s) written to the workspace directory.`,
          `已将 ${workspaceSaved} 个项目文件写入工作区目录。`,
        )}</p>}
        <div className="git-line">
          <label htmlFor="commit-message">{t('Commit message','提交信息')}</label>
          <button disabled={!selected.length} onClick={generate}>
            <Sparkles size={14} />{t('Generate','生成信息')}
          </button>
        </div>
        <textarea id="commit-message" value={message} onChange={e => updateDraft(e.target.value)} />
        <div className="git-line">{t('Selected files','已选文件')} {selected.length} / {files.length}<Stats files={selected} /></div>
        <label className="git-check"><input type="checkbox" checked={approved} disabled={!selected.length || !message.trim()}
          onChange={e => confirm(e.target.checked ? signature : null)} />{t('I reviewed the selected changes','我已审核所选代码改动')}</label>
        <button className="primary" disabled={busy || !approved || !selected.length || !message.trim()} onClick={submit}>
          {busy ? t('Submitting…','提交中…') : target ? <><CloudUpload size={17} />{t('Commit & push to GitHub','提交并推送到 GitHub')}</> :
            <><GitCommitHorizontal size={17} />{t('Commit locally','本地提交')}</>}
        </button>
        <small>{remote
          ? target ? t('Commits are pushed to the connected GitHub repository. Failed pushes stay pending.', '提交会推送到已连接的 GitHub 仓库；失败时保留在待提交列表。') : t('No GitHub repository is connected. The commit is saved on the server only.', '尚未连接 GitHub，提交只保存在服务端数据库。')
          : t('Simulation only. Saved in this browser.', '仅模拟提交，记录保存在当前浏览器。')}</small>
      </>}
    </section>
  </div>
}
