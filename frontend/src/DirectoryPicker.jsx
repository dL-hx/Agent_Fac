import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, ArrowUp, Check, Folder, HardDrive, RefreshCw } from 'lucide-react'
import { useT } from './i18n'

// Browses folders on the server machine so the workspace can use a custom directory.
export function DirectoryPicker({ initial, busy, showManaged, onCancel, onPick, onManaged }) {
  const t = useT()
  const [view, setView] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async path => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/v1/fs/list?path=${encodeURIComponent(path)}`, { signal: AbortSignal.timeout(10000) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(data.detail || t('Failed to read the folder', '读取文件夹失败'))
      setView(data)
    } catch (e) {
      setError(e.message || t('Failed to read the folder', '读取文件夹失败'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { load(initial || '') }, [initial, load])

  const dirs = view?.dirs ?? []
  return <div className="ws-picker">
    <div className="ws-dir-head">
      <strong>{t('Choose workspace directory', '选择工作区目录')}</strong>
      <button type="button" className="secondary" onClick={() => load(view?.path ?? '')} disabled={loading || busy}>
        <RefreshCw size={14} className={loading ? 'spin' : ''} />{t('Refresh', '刷新')}
      </button>
    </div>
    <code className="ws-dir-path" title={view?.path}>{view?.path || t('This computer', '此电脑')}</code>
    <div className="ws-picker-nav">
      <button type="button" className="secondary" disabled={loading || busy || !view?.path}
        onClick={() => load(view.parent ?? '')}>
        <ArrowUp size={14} />{t('Up one level', '上级目录')}
      </button>
      <button type="button" className="secondary" disabled={loading || busy || !view?.path} onClick={() => load('')}>
        <HardDrive size={14} />{t('Drives', '磁盘')}
      </button>
    </div>
    {error && <p className="ws-alert" role="alert">{error}</p>}
    <div className="ws-file-list ws-picker-list">
      {loading || !view ? <p className="ws-file-empty">{t('Loading…', '加载中…')}</p>
        : dirs.length ? dirs.map(dir => (
          <button type="button" className="ws-picker-row" key={dir.path} title={dir.path}
            disabled={busy} onClick={() => load(dir.path)}>
            <Folder size={14} /><span>{dir.name}</span>
          </button>
        ))
        : <p className="ws-file-empty">{t('No subfolders here.', '该目录下没有子文件夹。')}</p>}
      {view?.truncated && <p className="ws-file-empty">{t('Only the first 500 folders are shown.', '仅显示前 500 个文件夹。')}</p>}
    </div>
    <p className="ws-dir-hint">{t(
      'The chosen folder becomes the workspace directory: tasks read its text files as reference context and write the generated project files into it.',
      '所选文件夹将成为工作区目录：任务会读取其中的文本文件作为参考上下文，并把生成的项目文件写入该目录。')}</p>
    <div className="decision ws-picker-actions">
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}><ArrowLeft size={15} />{t('Cancel', '取消')}</button>
      {showManaged && <button type="button" className="secondary" disabled={busy || loading} onClick={onManaged}>{t('Use managed folder', '使用托管目录')}</button>}
      <button type="button" className="primary" disabled={busy || loading || !view?.path} onClick={() => onPick(view.path)}>
        <Check size={16} />{busy ? t('Saving…', '保存中…') : t('Select this folder', '选择此目录')}
      </button>
    </div>
  </div>
}
