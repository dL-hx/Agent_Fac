import { useEffect, useState } from 'react'
import { ArrowLeft, FileText, Folder, FolderOpen, RefreshCw, Trash2 } from 'lucide-react'
import { useDialog } from './Dialog'
import { useT } from './i18n'
import { DirectoryPicker } from './DirectoryPicker'
import { DirectoryDrop } from './DirectoryDrop'

function sizeText(size) {
  if (size < 1024) return size + ' B'
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB'
  return (size / 1024 / 1024).toFixed(2) + ' MB'
}

export function WorkspaceFiles({ state, dispatch, onBack }) {
  const t = useT()
  const dialog = useDialog()
  const id = state.workspace.id
  const url = `/api/v1/workspaces/${id}/files`
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [picking, setPicking] = useState(false)
  const [identifying, setIdentifying] = useState(false)
  const [candidates, setCandidates] = useState([])
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(data.detail || t('Failed to load files', '读取文件列表失败'))
      setInfo(data)
      setError('')
    } catch (e) {
      setError(e.message || t('Failed to load files', '读取文件列表失败'))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    setInfo(null)
    setError('')
    setCandidates([])
    load()
  }, [id, state.directoryPath])

  async function choose(directory) {
    if (saving) return
    setSaving(true)
    setError('')
    setNotice('')
    const result = await dispatch({
      type: 'configure',
      workspace: { ...state.workspace, directory },
      sources: state.sources,
    })
    setSaving(false)
    if (result === false) return
    setPicking(false)
    setNotice(directory
      ? t(`Workspace directory set to ${directory}.`, `工作区目录已设置为 ${directory}。`)
      : t('Switched to the managed directory.', '已切换为托管目录。'))
  }

  async function identify(fp) {
    if (identifying || saving) return
    setIdentifying(true)
    setError('')
    setNotice('')
    try {
      const res = await fetch('/api/v1/fs/identify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fp), signal: AbortSignal.timeout(15000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(data.detail || t('Identification failed', '识别失败'))
      if (data.matches.length === 1) {
        await choose(data.matches[0])
      } else if (data.matches.length > 1) {
        setCandidates(data.matches)
      } else {
        setError(t('No matching folder was found on this machine. Choose the directory manually.', '未在本机识别到匹配的文件夹，请手动选择目录。') +
          (data.timedOut ? t(' (Search timed out; try manual selection.)', '（搜索超时，可尝试手动选择。）') : ''))
      }
    } catch (e) {
      setError(e.message || t('Identification failed', '识别失败'))
    } finally {
      setIdentifying(false)
    }
  }

  async function remove(path) {
    if (saving) return
    const ok = await dialog.confirm({
      tone: 'danger',
      title: t('Delete file', '删除文件'),
      message: t('Delete this file from the workspace directory? The file on disk will be removed.', '从工作区目录删除该文件？磁盘上的文件会被直接删除。'),
      detail: [path],
      confirmLabel: t('Delete', '删除'),
    })
    if (!ok) return
    setNotice('')
    setError('')
    try {
      const res = await fetch(`${url}?path=${encodeURIComponent(path)}`, { method: 'DELETE', signal: AbortSignal.timeout(10000) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(data.detail || t('Delete failed', '删除失败'))
      setNotice(t(`Deleted ${path}.`, `已删除 ${path}。`))
      await load()
    } catch (e) {
      setError(e.message || t('Delete failed', '删除失败'))
    }
  }

  if (picking) return <DirectoryPicker
    initial={info?.managed ? '' : (info?.path || state.directoryPath || '')}
    busy={saving}
    showManaged={!info?.managed}
    onCancel={() => setPicking(false)}
    onPick={choose}
    onManaged={() => choose('')}
  />

  if (candidates.length) return <div className="ws-picker">
    <div className="ws-dir-head">
      <strong>{t('Several folders match', '识别到多个匹配目录')}</strong>
    </div>
    <p className="ws-dir-hint">{t('The dropped folder matches several locations on this machine. Pick the one to use.', '拖入的文件夹与本机多个目录匹配，请选择要使用的一个。')}</p>
    <div className="ws-file-list ws-picker-list">
      {candidates.map(path => <button type="button" className="ws-picker-row" key={path} title={path}
        disabled={saving} onClick={() => { setCandidates([]); choose(path) }}>
        <Folder size={14} /><span>{path}</span>
      </button>)}
    </div>
    <div className="decision ws-picker-actions">
      <button type="button" className="secondary" disabled={saving} onClick={() => setCandidates([])}><ArrowLeft size={15} />{t('Cancel', '取消')}</button>
    </div>
  </div>

  const files = info?.files ?? []
  const dirPath = info?.path || state.directoryPath || ''
  return <div className="ws-files">
    <div className="ws-dir-head">
      <div>
        <strong>{t('Workspace directory', '工作区目录')}</strong>
        {info && <span className="ws-dir-badge">{info.managed ? t('Managed', '托管目录') : t('Custom', '自定义目录')}</span>}
      </div>
      <button type="button" className="secondary" onClick={load} disabled={loading || saving}>
        <RefreshCw size={14} className={loading ? 'spin' : ''} />{t('Refresh', '刷新')}
      </button>
    </div>
    <code className="ws-dir-path" title={dirPath}>{dirPath || '…'}</code>
    {info && !info.exists && <p className="ws-alert" role="alert">{t(
      'The directory does not exist. Choose another folder.',
      '目录不存在或不可访问，请重新选择工作目录。',
    )}</p>}
    <DirectoryDrop busy={identifying || saving} onIdentify={identify} />
    <div className="ws-dir-actions">
      <button type="button" className="secondary" disabled={identifying || saving}
        onClick={() => { setNotice(''); setError(''); setPicking(true) }}>
        <FolderOpen size={15} />{t('Choose manually', '手动选择目录')}
      </button>
    </div>
    <p className="ws-dir-hint">{t(
      'Drag a folder from Explorer to identify it automatically (default), or choose one manually. Tasks work in this folder: readable text files are sent to the selected model as reference context (skipping hidden files, .env, key files, binaries and heavy folders such as node_modules), and the generated project files are written here as the deliverable, overwriting files with the same path.',
      '默认拖拽识别：从资源管理器拖入文件夹，自动识别本机路径并设为工作目录；也可以手动选择。任务会在该目录中工作：可读文本文件作为参考上下文发送给所选模型（跳过隐藏文件、.env、密钥类文件、二进制文件以及 node_modules 等依赖目录），生成的项目文件直接写入该目录作为交付产物，同名文件会被覆盖。',
    )}</p>
    {notice && <p className="ws-notice" role="status">{notice}</p>}
    {error && <p className="ws-alert" role="alert">{error}</p>}
    <div className="ws-file-list">
      <div className="ws-file-head">
        <span><FileText size={14} />{t('Files', '文件')} · {files.length}{info?.truncated ? '+' : ''}</span>
      </div>
      {!files.length && <p className="ws-file-empty">{loading
        ? t('Loading…', '加载中…')
        : t('No files in this directory yet.', '目录里还没有可显示的文件。')}</p>}
      {files.map(file => <div className="ws-file-row" key={file.path}>
        <FileText size={14} />
        <span className="ws-file-path" title={file.path}>{file.path}</span>
        <small>{sizeText(file.size)}</small>
        <button type="button" className="icon-button" title={t('Delete file', '删除文件')}
          aria-label={t('Delete file', '删除文件') + ' ' + file.path} disabled={saving} onClick={() => remove(file.path)}>
          <Trash2 size={14} />
        </button>
      </div>)}
      {info?.truncated && <p className="ws-file-empty">{t('Only the first 500 files are shown.', '仅显示前 500 个文件。')}</p>}
    </div>
    <div className="ws-files-back">
      <button type="button" className="secondary" onClick={onBack}><ArrowLeft size={15} />{t('Back to workspaces', '返回工作区列表')}</button>
    </div>
  </div>
}
