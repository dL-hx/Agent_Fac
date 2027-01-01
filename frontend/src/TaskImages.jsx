import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Image as ImageIcon, ImagePlus, RefreshCw, Trash2, X, ZoomIn } from 'lucide-react'
import { useT } from './i18n'
import {
  formatBytes, IMAGE_TYPES, MAX_IMAGES, MAX_IMAGE_EDGE, makeImageId, validateImageFile,
} from './taskDetails'
import './images.css'

// Read one File into an attachment record. Large raster images are downscaled in
// the browser (max edge 1600px) so a task snapshot stays small enough for both
// localStorage and command payloads. SVG is deliberately not accepted.
export function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read'))
    reader.onload = () => {
      const source = String(reader.result || '')
      if (!source.startsWith('data:image/')) return reject(new Error('type'))
      const img = new Image()
      img.onload = () => {
        let width = img.naturalWidth || img.width
        let height = img.naturalHeight || img.height
        let dataUrl = source
        const edge = Math.max(width, height)
        if (edge > MAX_IMAGE_EDGE && file.type !== 'image/gif') {
          const ratio = MAX_IMAGE_EDGE / edge
          width = Math.round(width * ratio)
          height = Math.round(height * ratio)
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const ctx = canvas.getContext('2d')
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height)
            const encoded = canvas.toDataURL('image/webp', 0.86)
            if (encoded.startsWith('data:image/')) dataUrl = encoded
          }
        }
        resolve({
          id: makeImageId(), name: (file.name || 'image').slice(0, 120),
          type: dataUrl.slice(5).split(';')[0] || file.type, size: file.size,
          width, height, dataUrl,
        })
      }
      img.onerror = () => reject(new Error('decode'))
      img.src = source
    }
    reader.readAsDataURL(file)
  })
}

const errorText = (reason, t) => ({
  limit: t(`You can attach up to ${MAX_IMAGES} images.`, `最多只能上传 ${MAX_IMAGES} 张图片。`),
  type: t('Only PNG, JPG, WebP or GIF images are supported.', '仅支持 PNG、JPG、WebP 或 GIF 图片。'),
  size: t('Each image must be 5 MB or smaller.', '单张图片不能超过 5 MB。'),
  read: t('Could not read the file. Please try again.', '读取文件失败，请重试。'),
  decode: t('This file is not a readable image.', '该文件不是可识别的图片。'),
}[reason] || t('Could not add the image.', '添加图片失败。'))

/** Read-only strip of task images; clicking a thumbnail opens the lightbox. */
export function TaskImages({ attachments = [], compact = false }) {
  const t = useT()
  const [view, setView] = useState(-1)
  const trigger = useRef(null)
  if (!attachments.length) return null
  // Closing the lightbox returns focus to the thumbnail that opened it.
  function open(index, event) {
    trigger.current = event.currentTarget
    setView(index)
  }
  function close() {
    setView(-1)
    window.setTimeout(() => trigger.current?.focus(), 0)
  }
  return (
    <div className={compact ? 'task-images compact' : 'task-images'}>
      <ul className="task-images-grid" aria-label={t('Task images', '任务图片') + ' · ' + attachments.length}>
        {attachments.map((image, index) => (
          <li key={image.id}>
            <button type="button" className="task-thumb" onClick={event => open(index, event)}
              aria-label={t('Preview image', '预览图片') + ' ' + (index + 1) + '：' + image.name}>
              <img src={image.dataUrl} alt={image.name} loading="lazy" decoding="async" />
              <span className="task-thumb-zoom" aria-hidden="true"><ZoomIn size={15} /></span>
            </button>
          </li>
        ))}
      </ul>
      {view >= 0 && <Lightbox items={attachments} index={view} onIndex={setView} onClose={close} />}
    </div>
  )
}

/** Small count pill for kanban cards. */
export function ImageCount({ count = 0 }) {
  const t = useT()
  if (!count) return null
  return (
    <span className="image-count" title={t('Attached images', '附带图片') + ' · ' + count}>
      <ImageIcon size={12} aria-hidden="true" />{count}
      <span className="sr-only"> {t('images', '张图片')}</span>
    </span>
  )
}

function Lightbox({ items, index, onIndex, onClose }) {
  const t = useT()
  const ref = useRef(null)
  const titleId = useId()
  const current = items[index] || items[0]
  const many = items.length > 1
  const move = step => onIndex((index + step + items.length) % items.length)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    dialog.querySelector('[data-autofocus]')?.focus()
    return () => dialog.close()
  }, [])
  // Preload neighbours so paging feels instant.
  useEffect(() => {
    if (!many) return
    for (const next of [(index + 1) % items.length, (index - 1 + items.length) % items.length]) {
      const img = new Image()
      img.src = items[next].dataUrl
    }
  }, [index, items, many])
  return createPortal(
    <dialog ref={ref} className="image-lightbox" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.target === ref.current) onClose() }}
      onKeyDown={event => {
        if (!many) return
        if (event.key === 'ArrowRight') { event.preventDefault(); move(1) }
        if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1) }
      }}>
      <div className="lightbox-head">
        <h2 id={titleId}>{current.name}</h2>
        <span className="lightbox-count">{index + 1} / {items.length}</span>
        <span className="lightbox-meta">{[current.width && current.height ? `${current.width} × ${current.height}` : '', formatBytes(current.size)].filter(Boolean).join(' · ')}</span>
        <button type="button" className="icon-button" data-autofocus onClick={onClose} aria-label={t('Close preview', '关闭预览')}><X size={19} /></button>
      </div>
      <div className="lightbox-stage">
        {many && <button type="button" className="lightbox-nav prev" onClick={() => move(-1)} aria-label={t('Previous image', '上一张')}><ChevronLeft size={22} /></button>}
        <img key={current.id} src={current.dataUrl} alt={current.name} />
        {many && <button type="button" className="lightbox-nav next" onClick={() => move(1)} aria-label={t('Next image', '下一张')}><ChevronRight size={22} /></button>}
      </div>
      <p className="lightbox-hint">{many ? t('Use ← → to browse · Esc to close', '使用 ← → 切换 · Esc 关闭') : t('Press Esc to close', '按 Esc 关闭')}</p>
    </dialog>, document.body)
}

/**
 * Editable image list for the task drawer. `value` is the array of attachment
 * records; `onChange` receives the next array. Validation happens before a file
 * is read so oversized or unsupported files never touch state.
 */
export function ImageField({ value, onChange, disabled = false }) {
  const t = useT()
  const input = useRef(null)
  const [busy, setBusy] = useState(0)
  const [problems, setProblems] = useState([])
  const [dragging, setDragging] = useState(false)
  const [view, setView] = useState(-1)
  const trigger = useRef(null)
  const hintId = useId()
  const remaining = MAX_IMAGES - value.length
  // Closing the lightbox returns focus to the preview button that opened it.
  function openPreview(index, event) {
    trigger.current = event.currentTarget
    setView(index)
  }
  function closePreview() {
    setView(-1)
    window.setTimeout(() => trigger.current?.focus(), 0)
  }

  async function addFiles(fileList) {
    const files = Array.from(fileList || [])
    if (!files.length) return
    const rejected = []
    const accepted = []
    for (const file of files) {
      const reason = validateImageFile(file, value.length + accepted.length)
      if (reason) rejected.push({ name: file.name, reason })
      else accepted.push(file)
    }
    setProblems(rejected)
    if (!accepted.length) return
    setBusy(count => count + accepted.length)
    const results = await Promise.allSettled(accepted.map(file => readImageFile(file)))
    setBusy(count => count - accepted.length)
    const added = []
    const failed = []
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') added.push(result.value)
      else failed.push({ name: accepted[i].name, reason: result.reason?.message || 'read' })
    })
    if (failed.length) setProblems(prev => [...prev, ...failed.slice(0, MAX_IMAGES)])
    if (added.length) onChange([...value, ...added].slice(0, MAX_IMAGES))
  }

  function remove(id) {
    onChange(value.filter(image => image.id !== id))
    setProblems([])
  }

  function clear() {
    if (!value.length) return
    onChange([])
    setProblems([])
  }

  return (
    <div className="image-field" data-dragging={dragging || undefined}>
      <div className="image-field-head">
        <span className="image-field-title" id={hintId}>
          {t('Images', '图片')} <small>{value.length} / {MAX_IMAGES}</small>
        </span>
        {value.length > 0 && !disabled && (
          <button type="button" className="image-clear" onClick={clear}>{t('Remove all', '清空图片')}</button>
        )}
      </div>
      {value.length > 0 && (
        <ul className="image-edit-grid" aria-label={t('Attached images', '已添加的图片')}>
          {value.map((image, index) => (
            <li key={image.id} className="image-edit-item">
              <button type="button" className="image-edit-preview" onClick={event => openPreview(index, event)}
                aria-label={t('Preview image', '预览图片') + '：' + image.name}>
                <img src={image.dataUrl} alt={image.name} />
              </button>
              <span className="image-edit-caption" title={image.name}>
                <span>{image.name}</span>
                <small>{formatBytes(image.size)}</small>
              </span>
              {!disabled && (
                <button type="button" className="image-edit-remove" onClick={() => remove(image.id)}
                  aria-label={t('Remove image', '移除图片') + ' ' + image.name} title={t('Remove image', '移除图片')}>
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && remaining > 0 && (
        <div className="image-drop" data-dragging={dragging || undefined}
          onDragOver={event => { if (event.dataTransfer?.types?.includes('Files')) { event.preventDefault(); setDragging(true) } }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false) }}
          onDrop={event => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer?.files) }}>
          <input ref={input} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden
            onChange={event => { addFiles(event.target.files); event.target.value = '' }} />
          <button type="button" className="image-add" aria-describedby={hintId}
            onClick={() => input.current?.click()}>
            {busy ? <RefreshCw size={15} className="spin" aria-hidden="true" /> : <ImagePlus size={15} aria-hidden="true" />}
            {busy ? t('Reading images…', '正在读取图片…') : t('Add images', '添加图片')}
          </button>
          <span className="image-drop-hint">
            {t('or drop here · PNG, JPG, WebP, GIF · up to 5 MB each', '或拖拽到此处 · 支持 PNG、JPG、WebP、GIF · 单张不超过 5 MB')}
          </span>
        </div>
      )}
      {!disabled && remaining <= 0 && (
        <p className="image-note">{t(`Reached the limit of ${MAX_IMAGES} images. Remove one to add another.`, `已达 ${MAX_IMAGES} 张上限，移除一张后可继续添加。`)}</p>
      )}
      <div className="image-problems" role="alert" aria-live="polite">
        {problems.map((problem, i) => (
          <p key={i}><strong>{problem.name}</strong> · {errorText(problem.reason, t)}</p>
        ))}
      </div>
      {view >= 0 && value[view] && <Lightbox items={value} index={view} onIndex={setView} onClose={closePreview} />}
    </div>
  )
}
