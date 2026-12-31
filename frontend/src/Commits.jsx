import { useState } from 'react'
import { BookMarked, GitBranch, GitCommitHorizontal, History, FileCode2, Sparkles, CloudUpload, CircleCheck, ChevronDown, Files } from 'lucide-react'
import { useT } from './i18n'
import { GitHub } from './GitHub'
import { sampleRepo, generateMessage, commitChanges } from './commitDemo'
import './commits.css'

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
      <small>{file.lines.every(l => l.startsWith('+')) ? t('Added','新增') : t('Modified','修改')}</small>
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
  const getRepo = name => Object.hasOwn(state.repos ?? {}, name) ? state.repos[name] : sampleRepo(name)
  const repo = getRepo(project)
  const [revision, view] = useState(null)
  const [review, confirm] = useState(null)
  const [receipt, setReceipt] = useState(null)
  const commit = repo.history.find(item => item.id === revision)
  const target = commit ? commit.target : repo.github
  const files = commit?.files ?? repo.files
  const selected = repo.files.filter(file => repo.selected.includes(file.path))
  const generated = generateMessage(project, selected, t)
  const message = repo.draft ?? generated
  const signature = JSON.stringify([project, selected, message, repo.github])
  const approved = review === signature

  function save(next) {
    confirm(null)
    setReceipt(null)
    dispatch({ type: 'saveRepo', project, repo: next })
  }
  function toggle(path) {
    const paths = repo.selected.includes(path)
      ? repo.selected.filter(p => p !== path) : [...repo.selected, path]
    save({ ...repo, selected: paths })
  }
  function submit() {
    if (!approved || !message.trim() || !selected.length) return
    const id = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0')
    save(commitChanges(repo, message, id, Date.now()))
    setReceipt(id)
    view(id)
  }

  return <div className="git-page">
    <GitHub key={project} project={project} config={repo.github} save={github => save({ ...repo, github })} />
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
          <span>{item.message.split('\n')[0]}<small>{item.taskId && <b>{t('Auto','自动')}</b>} <code>{item.id}</code> · {item.time ? new Date(item.time).toLocaleString() : item.author}</small></span>
        </button>)}
      </section>
    </aside>

    <section className="git-diffs" key={project + ':' + (commit?.id ?? 'pending')}>
      <h2>{commit?.taskId ? t('Delivery receipt','交付记录') : commit ? t('Committed files','已提交文件') : t('Code review','代码审核')} · {files.length}
        <Stats files={files} />
      </h2>
      {files.map(file => <Diff key={file.path} file={file} selected={repo.selected.includes(file.path)}
        toggle={commit ? null : () => toggle(file.path)} />)}
      {!files.length && <div className="git-empty"><CircleCheck size={28} />{t('Working tree clean','暂无待提交改动')}
        <button className="secondary" onClick={() => save({ ...repo, ...sampleRepo(project), history: repo.history })}>
          {t('Load sample changes','重新载入示例改动')}
        </button>
      </div>}
    </section>

    <section className="git-editor">
      <h2><GitBranch size={16} />{target?.repository ?? project} <code>{target?.branch ?? 'main'}</code></h2>
      {commit ? <>
        {receipt === commit.id && <p role="status"><CircleCheck size={16} />{target ? t('Simulated GitHub push complete','已模拟推送到 GitHub') : t('Local commit saved','本地提交已保存')}</p>}
        {commit.taskId && <p><CircleCheck size={16} />{t('Auto-commit','自动提交')} · #{commit.taskId} · {commit.author}</p>}
        <h2>{t('Commit details','提交详情')} <code>{commit.id}</code></h2>
        <pre>{commit.message}</pre>
        <small>{commit.time ? new Date(commit.time).toLocaleString() : commit.author}</small>
        <button className="secondary" onClick={() => view(null)}>{t('Back to changes','返回待提交改动')} ({repo.files.length})</button>
      </> : files.length > 0 && <>
        <div className="git-line">
          <label htmlFor="commit-message">{t('Commit message','提交信息')}</label>
          <button disabled={!selected.length} onClick={() => save({ ...repo, draft: null })}>
            <Sparkles size={14} />{t('Generate','生成信息')}
          </button>
        </div>
        <textarea id="commit-message" value={message} onChange={e => save({ ...repo, draft: e.target.value })} />
        <div className="git-line">{t('Selected files','已选文件')} {selected.length} / {files.length}<Stats files={selected} /></div>
        <label className="git-check"><input type="checkbox" checked={approved} disabled={!selected.length || !message.trim()}
          onChange={e => confirm(e.target.checked ? signature : null)} />{t('I reviewed the selected changes','我已审核所选代码改动')}</label>
        <button className="primary" disabled={!approved || !selected.length || !message.trim()} onClick={submit}>
          {target ? <><CloudUpload size={17} />{t('Commit & push to GitHub','提交并推送到 GitHub')}</> :
            <><GitCommitHorizontal size={17} />{t('Commit locally','本地提交')}</>}
        </button>
        <small>{t('Simulation only. Saved in this browser.', '仅模拟提交，记录保存在当前浏览器。')}</small>
      </>}
    </section>
  </div>
}
