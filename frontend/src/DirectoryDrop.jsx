import { useState } from 'react'
import { FolderDown, RefreshCw } from 'lucide-react'
import { useT } from './i18n'

// readEntries returns batches of ~100; loop until an empty batch.
async function readAll(reader) {
  const out = []
  for (;;) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))
    if (!batch.length) return out
    out.push(...batch)
    if (out.length > 600) return out
  }
}

// Browsers never expose absolute paths on drop, so build a content fingerprint
// (names, kinds, sizes, second-level structure) the server can match on disk.
export async function folderFingerprint(entry) {
  const children = await readAll(entry.createReader())
  if (children.length > 500) throw Error('too many entries')
  const kids = []
  const grand = {}
  let dirs = 0
  for (const child of children) {
    if (child.isDirectory) {
      kids.push({ name: child.name, dir: true })
      if (dirs < 10) {
        dirs++
        const sub = await readAll(child.createReader())
        if (sub.length <= 200) grand[child.name] = sub.map(item => item.name)
      }
    } else {
      const file = await new Promise((resolve, reject) => child.file(resolve, reject))
      kids.push({ name: child.name, dir: false, size: file.size })
    }
  }
  return { name: entry.name, children: kids, grand }
}

export function DirectoryDrop({ busy, onIdentify }) {
  const t = useT()
  const [over, setOver] = useState(false)
  const [error, setError] = useState('')

  async function drop(e) {
    e.preventDefault()
    setOver(false)
    if (busy) return
    // Entries must be captured synchronously; DataTransfer expires after the event.
    const entries = [...e.dataTransfer.items].map(item => item.webkitGetAsEntry?.()).filter(Boolean)
    const folder = entries.find(entry => entry.isDirectory)
    if (!folder) {
      setError(t('Drop a folder, not individual files.', '请拖入文件夹，而不是单个文件。'))
      return
    }
    setError('')
    try {
      onIdentify(await folderFingerprint(folder))
    } catch {
      setError(t('This folder has too many entries to identify. Choose it manually.', '文件夹内容过多，无法识别，请手动选择。'))
    }
  }

  return <div className="ws-drop-wrap">
    <div className={`ws-dropzone${over ? ' over' : ''}`}
      onDragOver={e => { e.preventDefault(); if (!busy) setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}>
      {busy
        ? <RefreshCw size={22} className="spin" />
        : <FolderDown size={22} />}
      <strong>{busy ? t('Identifying folder…', '正在识别文件夹…') : t('Drop a folder here', '拖拽文件夹到此处')}</strong>
      <small>{t('Drag a folder from Explorer; it is identified on this machine and set as the workspace directory.', '从资源管理器拖入文件夹，自动识别本机路径并设为工作目录。')}</small>
    </div>
    {error && <p className="ws-alert" role="alert">{error}</p>}
  </div>
}
