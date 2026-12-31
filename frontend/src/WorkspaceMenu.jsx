import { useState } from 'react'
import { Check, Folder, FolderOpen, Pencil, Plus, ArrowLeft } from 'lucide-react'
import { Drawer } from './Board'
import { remote } from './factory'
import { useT } from './i18n'
import { WorkspaceFiles } from './WorkspaceFiles'
import './spaces.css'

export function WorkspaceMenu({ state, spaces, dispatch, close }) {
  const t = useT()
  const [mode, setMode] = useState('list')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const editing = mode === 'edit'
  const list = mode === 'list'
  const files = mode === 'files'
  const heading = list ? t('Workspaces', '工作区') : files ? t('Workspace directory', '工作区目录') : editing ? t('Edit workspace', '编辑工作区') : t('New workspace', '新建工作区')
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    const name = form.get('name').trim()
    const description = form.get('description').trim()
    const sources = [...new Set(form.get('sources').split(/\r?\n/).map(s => s.trim()).filter(Boolean))]
    const directory = remote ? String(form.get('directory') || '').trim() : ''
    if (!name) return setError(t('Enter a workspace name.', '请输入工作区名称。'))
    if (spaces.some(({workspace}) => (!editing || workspace.id !== state.workspace.id) &&
      workspace.name.toLowerCase() === name.toLowerCase())) {
      return setError(t('Name already in use.', '工作区名称已存在。'))
    }
    if (sources.some(s => s.length > 100)) return setError(t('Use up to 100 characters per source.', '每个来源最多 100 个字符。'))
    if (directory.length > 500) return setError(t('The directory path is too long.', '目录路径不能超过 500 个字符。'))
    const base = editing ? state.workspace : { id: crypto.randomUUID(), demo: false }
    setError('')
    setBusy(true)
    const result = await dispatch({
      type: editing ? 'configure' : 'addWorkspace',
      workspace: { ...base, name, description, ...(remote ? { directory } : {}) },
      sources: sources.length ? sources : [name],
    })
    setBusy(false)
    if (result === false) return
    if (!editing && remote) {
      setMode('files')
      return
    }
    close()
  }
  return (
    <Drawer title={heading} close={close}>
      {files ? <WorkspaceFiles state={state} dispatch={dispatch} onBack={() => { setMode('list'); setError('') }} /> : list ? (
        <>
          {spaces.map(space => {
            const { workspace, tasks } = space
            const current = state.workspace.id === workspace.id
            const dir = remote ? (space.directoryManaged ? t('Managed directory', '托管目录') : space.directoryPath || workspace.directory) : ''
            return (
              <div className="ws-line" key={workspace.id}>
                <button className="ws-select" aria-pressed={current}
                  onClick={() => { dispatch({ type: 'switch', id: workspace.id }); close() }}>
                  <Folder size={19} />
                  <span>
                    <strong>{workspace.name}</strong>
                    <small>{workspace.demo ? t('Demo', '演示') : t('Local', '本地')} · {tasks.filter(task => task.phase !== 'done').length} {t('open tasks','项未完成')}</small>
                    {workspace.description && <small>{workspace.description}</small>}
                    {dir && <small className="ws-dir-line" title={space.directoryPath || workspace.directory}>{dir}</small>}
                  </span>
                  {current && <Check size={16} />}
                </button>
                {current && remote && <button type="button" className="icon-button" title={t('Workspace files', '工作区文件')}
                  aria-label={t('Workspace files', '工作区文件')} onClick={() => { setError(''); setMode('files') }}><FolderOpen size={16} /></button>}
                {current && <button type="button" className="icon-button" title={t('Edit workspace','编辑工作区')}
                  aria-label={t('Edit workspace','编辑工作区')} onClick={() => { setError(''); setMode('edit') }}><Pencil size={16} /></button>}
              </div>
            )
          })}
          <button className="primary ws-create" onClick={() => { setError(''); setMode('create') }}><Plus size={16} />{t('New workspace','新建工作区')}</button>
        </>
      ) : (
        <form className="ws-form" onSubmit={submit}>
          <label>{t('Name','工作区名称')}
            <input name="name" required maxLength={40} defaultValue={editing ? state.workspace.name : ''} />
          </label>
          <label>{t('Project description','项目描述')}
            <textarea name="description" rows={4} maxLength={2000} defaultValue={editing ? state.workspace.description : ''} />
          </label>
          <label>{t('Task sources','任务来源')}
            <textarea name="sources" rows={4} maxLength={2000} defaultValue={editing ? state.sources.join('\n') : ''}
              placeholder={t('One repository or module per line','每行一个仓库或模块名称')} />
          </label>
          {remote && <label>{t('Project directory', '项目目录')}
            <input name="directory" maxLength={500} defaultValue={editing ? state.workspace.directory || '' : ''}
              placeholder={t('Leave empty for the managed folder, or enter an absolute local path', '留空使用服务端托管目录，或填写本机文件夹绝对路径，如 C:\\projects\\myapp')}
              spellCheck={false} autoComplete="off" />
            <small>{editing
              ? t('The server reads text files from this folder as task context and writes the generated project files here as deliverables. Leave empty to use the managed folder. Save, then manage files from the workspace list.',
                '服务端会读取该文件夹中的文本文件作为任务上下文，并把生成的项目文件直接写入该目录作为交付产物；留空使用服务端托管目录。保存后可在工作区列表点击文件夹图标管理文件。')
              : t('When empty, a managed folder is created under the server data directory. After creating you can choose a custom working directory; tasks read text files as context and deliver project files into this folder.',
                '留空时由服务端在数据目录下创建托管目录。创建后可自定义工作目录；任务执行时会读取其中的文本文件作为上下文，交付的项目文件也会写入该目录。')}</small>
          </label>}
          {remote && !editing && <p className="ws-dir-hint"><FolderOpen size={14} />{t('You can choose a custom working directory right after creating the workspace.', '创建后即可自定义工作目录。')}</p>}
          {error && <p role="alert">{error}</p>}
          <div className="decision">
            <button type="button" className="secondary" disabled={busy} onClick={() => { setMode('list'); setError('') }}><ArrowLeft size={15}/>{t('Back','返回')}</button>
            {editing && remote && <button type="button" className="secondary" disabled={busy}
              onClick={() => { setMode('files'); setError('') }}><FolderOpen size={15}/>{t('Manage files','管理目录文件')}</button>}
            <button type="submit" className="primary" disabled={busy}><Check size={16}/>{busy ? t('Saving…', '保存中…') : editing ? t('Save','保存') : t('Create','创建')}</button>
          </div>
        </form>
      )}
    </Drawer>
  )
}
