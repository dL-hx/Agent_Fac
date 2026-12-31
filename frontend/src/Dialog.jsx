import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { CircleAlert, CircleHelp, TriangleAlert } from 'lucide-react'
import { useT } from './i18n'
import './dialog.css'

const DialogContext = createContext(null)

// Async, theme-aware replacements for window.confirm / window.prompt.
// confirm(options) -> Promise<boolean>, prompt(options) -> Promise<string|null>.
// Focus order: prompt -> textarea, danger -> cancel, otherwise -> confirm.
export function useDialog() {
  return useContext(DialogContext)
}

const tones = {
  danger: { Icon: TriangleAlert, color: 'var(--rose)' },
  warning: { Icon: CircleAlert, color: 'var(--amber)' },
  info: { Icon: CircleHelp, color: 'var(--accent)' },
}

export function DialogProvider({ children }) {
  const [request, setRequest] = useState(null)
  const current = useRef(null)
  const seq = useRef(0)
  const api = useMemo(() => {
    const open = (kind, options) => new Promise(resolve => {
      // A newer request cancels the previous one instead of stacking dialogs.
      if (current.current) current.current.resolve(kind === 'prompt' ? null : false)
      const next = { id: ++seq.current, kind, options: options || {}, resolve }
      current.current = next
      setRequest(next)
    })
    return { confirm: options => open('confirm', options), prompt: options => open('prompt', options) }
  }, [])
  function settle(value) {
    if (!current.current) return
    const { resolve } = current.current
    current.current = null
    setRequest(null)
    resolve(value)
  }
  return (
    <DialogContext.Provider value={api}>
      {children}
      {request && <DialogBox key={request.id} request={request} settle={settle} />}
    </DialogContext.Provider>
  )
}

function DialogBox({ request, settle }) {
  const t = useT()
  const { kind, options } = request
  const { tone = 'info', title, message, detail, confirmLabel, cancelLabel,
    label, placeholder, defaultValue = '', maxLength = 2000 } = options
  const { Icon, color } = tones[tone] || tones.info
  const ref = useRef(null)
  const [value, setValue] = useState(defaultValue)
  const titleId = useId()
  const messageId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    // autoFocus alone is unreliable before showModal; focus the intended control explicitly.
    dialog.querySelector('[data-autofocus]')?.focus()
    return () => dialog.close()
  }, [])
  const cancelValue = kind === 'prompt' ? null : false
  const confirmValue = kind === 'prompt' ? value.trim() : true
  return (
    <dialog ref={ref} className="alert-dialog" data-tone={tone}
      role={kind === 'prompt' ? 'dialog' : 'alertdialog'} aria-modal="true"
      aria-labelledby={titleId} aria-describedby={message ? messageId : undefined}
      onCancel={event => { event.preventDefault(); settle(cancelValue) }}
      onClick={event => { if (event.target === ref.current) settle(cancelValue) }}
      onKeyDown={event => {
        if (kind === 'prompt' && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          settle(confirmValue)
        }
      }}>
      <div className="alert-head">
        <span className="alert-icon" style={{ '--tone': color }} aria-hidden="true"><Icon size={19} /></span>
        <h2 id={titleId}>{title || t('Please confirm', '请确认')}</h2>
      </div>
      {message && <p className="alert-message" id={messageId}>{message}</p>}
      {detail?.length > 0 && <ul className="alert-detail">{detail.map((line, i) => <li key={i}>{line}</li>)}</ul>}
      {kind === 'prompt' && (
        <label className="alert-field">{label || t('Input', '输入')}
          <textarea data-autofocus rows={3} maxLength={maxLength} value={value} placeholder={placeholder}
            onChange={event => setValue(event.target.value)} />
          <small>{t('Ctrl+Enter to confirm · Esc to cancel', 'Ctrl+Enter 确认 · Esc 取消')}</small>
        </label>
      )}
      <div className="alert-actions">
        {/* Destructive confirmations start on Cancel so a stray Enter cannot approve them. */}
        <button type="button" className="secondary" data-autofocus={kind === 'confirm' && tone === 'danger' ? '' : undefined}
          onClick={() => settle(cancelValue)}>{cancelLabel || t('Cancel', '取消')}</button>
        <button type="button" className={tone === 'danger' ? 'danger' : 'primary'}
          data-autofocus={kind === 'confirm' && tone !== 'danger' ? '' : undefined}
          onClick={() => settle(confirmValue)}>{confirmLabel || t('Confirm', '确认')}</button>
      </div>
    </dialog>
  )
}
