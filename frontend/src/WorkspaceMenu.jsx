import { useState } from 'react'
import { Check, Folder, Pencil, Plus, ArrowLeft } from 'lucide-react'
import { Drawer } from './Board'
import { useT } from './i18n'
import './spaces.css'

export function WorkspaceMenu({ state, spaces, dispatch, close }) {
  const t = useT()
  const [mode, setMode] = useState('list')
  const [error, setError] = useState('')
  const editing = mode === 'edit'
  const list = mode === 'list'
  const heading = list ? t('Workspaces', '工作区') : editing ? t('Edit workspace', '编辑工作区') : t('New workspace', '新建工作区')
  function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const name = form.get('name').trim()
    const description = form.get('description').trim()
    const sources = [...new Set(form.get('sources').split(/\r?\n/).map(s => s.trim()).filter(Boolean))]
    if (!name) return setError(t('Enter a workspace name.', '请输入工作区名称。'))
    if (spaces.some(({workspace}) => (!editing || workspace.id !== state.workspace.id) &&
      workspace.name.toLowerCase() === name.toLowerCase())) {
      return setError(t('Name already in use.', '工作区名称已存在。'))
    }
    if (sources.some(s => s.length > 100)) return setError(t('Use up to 100 characters per source.', '每个来源最多 100 个字符。'))
    const base = editing ? state.workspace : { id: crypto.randomUUID(), demo: false }
    dispatch({
      type: editing ? 'configure' : 'addWorkspace', workspace: { ...base, name, description },
      sources: sources.length ? sources : [name],
    })
    close()
  }
  return (
    <Drawer title={heading} close={close}>
      {list ? (
        <>
          {spaces.map(({workspace, tasks}) => {
            const current = state.workspace.id === workspace.id
            return (
              <div className="ws-line" key={workspace.id}>
                <button className="ws-select" aria-pressed={current}
                  onClick={() => { dispatch({ type: 'switch', id: workspace.id }); close() }}>
                  <Folder size={19} />
                  <span>
                    <strong>{workspace.name}</strong>
                    <small>{workspace.demo ? t('Demo', '演示') : t('Local', '本地')} · {tasks.filter(task => task.phase !== 'done').length} {t('open tasks','项未完成')}</small>
                    {workspace.description && <small>{workspace.description}</small>}
                  </span>
                  {current && <Check size={16} />}
                </button>
                {current && <button className="icon-button" title={t('Edit workspace','编辑工作区')}
                  aria-label={t('Edit workspace','编辑工作区')} onClick={() => setMode('edit')}><Pencil size={16} /></button>}
              </div>
            )
          })}
          <button className="primary ws-create" onClick={() => setMode('create')}><Plus size={16} />{t('New workspace','新建工作区')}</button>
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
          {error && <p role="alert">{error}</p>}
          <div className="decision">
            <button type="button" className="secondary" onClick={() => { setMode('list'); setError('') }}><ArrowLeft size={15}/>{t('Back','返回')}</button>
            <button type="submit" className="primary"><Check size={16}/>{editing ? t('Save','保存') : t('Create','创建')}</button>
          </div>
        </form>
      )}
    </Drawer>
  )
}
