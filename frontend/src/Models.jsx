import { useEffect, useRef, useState } from 'react'
import { Check, CircleCheck, CloudOff, Cpu, Eye, EyeOff, KeyRound, LoaderCircle, Pencil, Plus, RefreshCw, ShieldAlert, Star, Trash2 } from 'lucide-react'
import { Drawer } from './Board'
import { useDialog } from './Dialog'
import { remote } from './factory'
import { useT } from './i18n'
import { LOCAL_API_PROVIDER, applyDiscoveredModels, discoverUrl, isLocalEndpoint, parseModels, preset, providers, providerName, starterModels, uniqueModelName } from './modelCatalog'
import './models.css'

export { starterModels }

// Ask the local backend to list models of an OpenAI-compatible endpoint.
async function fetchModels(baseUrl, keyEnv, { signal } = {}) {
  const url = discoverUrl(baseUrl, keyEnv, { remote })
  if (!url) throw new Error(remote ? 'invalid-url' : 'mock-mode')
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(typeof data.detail === 'string' && data.detail ? data.detail : `HTTP ${res.status}`)
  return parseModels(data)
}

function ModelEditor({ initial, state, dispatch, close }) {
  const t = useT()
  const dialog = useDialog()
  const [draft, setDraft] = useState(initial)
  const [models, setModels] = useState([])
  const [probing, setProbing] = useState(false)
  const [probe, setProbe] = useState(null)
  const probeSeq = useRef(0)
  const lastProbe = useRef('')
  const listId = useRef('model-options-' + initial.id).current
  const isDefault = state.defaultModelId === initial.id
  const [makeDefault, setMakeDefault] = useState(isDefault)
  const [error, setError] = useState('')
  const creating = !state.models.some(item => item.id === initial.id)
  const localEndpoint = isLocalEndpoint(draft.baseUrl)

  // Fetch the model list from the endpoint; auto=true is the silent background
  // pass (debounced), manual clicks surface errors the same way but always run.
  async function discover(baseUrl, keyEnv, auto = false) {
    const base = String(baseUrl || '').trim().replace(/\/+$/, '')
    if (!discoverUrl(base, keyEnv, { remote })) {
      if (!auto) setProbe({ error: true, text: remote
        ? t('Enter an HTTP or HTTPS base URL first.', '请先填写有效的 HTTP 或 HTTPS 接口地址。')
        : t('Model discovery needs the local service; not available in simulation.', '模拟模式不连接真实服务，无法自动获取模型列表，请手动填写。') })
      return
    }
    const key = base + '\n' + String(keyEnv || '').trim()
    const seq = ++probeSeq.current
    lastProbe.current = key
    setProbing(true)
    try {
      const ids = await fetchModels(base, keyEnv)
      if (seq !== probeSeq.current) return
      setModels(ids)
      setDraft(current => applyDiscoveredModels(current, ids))
      setProbe(ids.length
        ? { error: false, text: t(`Fetched ${ids.length} model(s). The first one is filled in automatically; pick another or edit it manually.`,
          `已获取 ${ids.length} 个模型，已自动填入首个；可在列表中选择或手动修改模型名称。`) }
        : { error: true, text: t('The service returned no models. Enter the model ID manually.', '接口未返回任何模型，请手动填写模型名称。') })
    } catch (e) {
      if (seq !== probeSeq.current) return
      if (e?.name === 'AbortError') return
      const detail = e?.name === 'TimeoutError' ? t('Timed out fetching models', '获取模型列表超时')
        : e?.message === 'invalid-url' ? t('Enter a valid base URL first.', '请先填写有效的接口地址。')
        : e?.message === 'mock-mode' ? t('Not available in simulation mode.', '模拟模式无法自动获取，请手动填写。')
        : e?.message || t('Failed to fetch models', '获取模型列表失败')
      setProbe({ error: true, text: t(`Could not fetch models: ${detail}. You can still enter the model ID manually.`,
        `未能获取模型列表：${detail}。仍可手动填写模型名称。`) })
    } finally {
      if (seq === probeSeq.current) setProbing(false)
    }
  }

  // Auto-discover whenever the endpoint (or key variable) changes: on opening a
  // local/custom preset, switching provider, or after editing the base URL. Cloud
  // presets that already ship a model ID are left alone to avoid pointless calls.
  useEffect(() => {
    const base = draft.baseUrl.trim()
    const keyEnv = draft.keyEnv.trim()
    const key = base.replace(/\/+$/, '') + '\n' + keyEnv
    const eligible = isLocalEndpoint(base) || !draft.model?.trim()
    if (!eligible || !discoverUrl(base, keyEnv, { remote }) || key === lastProbe.current) return
    const timer = setTimeout(() => { discover(base, keyEnv, true) }, 350)
    return () => clearTimeout(timer)
  }, [draft.baseUrl, draft.keyEnv, draft.model])

  useEffect(() => () => { probeSeq.current++ }, [])

  async function cancel(event) {
    const changed = makeDefault !== isDefault || Object.keys(draft).some(k => draft[k] !== initial[k])
    if (changed && !(await dialog.confirm({
      tone: 'warning',
      title: t('Discard changes?', '放弃更改？'),
      message: t('Discard unsaved changes?', '放弃未保存的更改？'),
      confirmLabel: t('Discard', '放弃更改'),
      cancelLabel: t('Keep editing', '继续编辑'),
    }))) {
      event?.preventDefault()
      return
    }
    close()
  }
  function update(event) {
    const { name, value } = event.target
    setError('')
    if (name === 'provider') {
      const next = preset(value, initial.id)
      setDraft(next)
      setModels([])
      setProbe(null)
      lastProbe.current = ''
      probeSeq.current++
      setProbing(false)
      return
    }
    setDraft({ ...draft, [name]: value })
  }
  function save(event) {
    event.preventDefault()
    const model = {
      ...draft,
      name: draft.name.trim(),
      model: draft.model.trim(),
      baseUrl: draft.baseUrl.trim().replace(/\/+$/, ''),
      keyEnv: draft.keyEnv.trim(),
      temperature: Number(draft.temperature),
      maxTokens: Number(draft.maxTokens),
    }
    if (!model.name || !model.model) {
      return setError(t('Enter a name and model ID.', '请输入配置名称和模型标识。'))
    }
    if (state.models.some(item => item.id !== model.id && item.name.toLowerCase() === model.name.toLowerCase())) {
      return setError(t('That name is already in use.', '配置名称已存在，请换一个名称。'))
    }
    if (!/^https?:\/\//i.test(model.baseUrl) || !URL.canParse(model.baseUrl)) {
      return setError(t('Enter an HTTP or HTTPS URL.', '请输入 HTTP 或 HTTPS 地址。'))
    }
    const url = new URL(model.baseUrl)
    if (url.username || url.password || url.search || url.hash) {
      return setError(t('Remove credentials, parameters and fragments from the URL.', '请移除地址中的凭据、参数和锚点。'))
    }
    if (model.keyEnv && !/^[A-Z_][A-Z0-9_]{0,63}$/.test(model.keyEnv)) {
      return setError(t('Use an uppercase environment variable name only.', '仅支持大写环境变量名，请勿输入密钥。'))
    }
    dispatch({ type: 'saveModel', model, makeDefault })
    close()
  }
  function pickModel(event) {
    const value = event.target.value
    if (value) setDraft(current => ({ ...current, model: value }))
  }

  return (
    <Drawer title={creating ? t('Add model', '新增模型') : t('Edit model', '编辑模型')} close={cancel}>
      <form className="model-editor" onSubmit={save} autoComplete="off">
        <label>{t('Provider', '服务商')}
          <select name="provider" value={draft.provider} onChange={update}>
            {Object.keys(providers).map(name => <option key={name} value={name}>{providerName(name, t)}</option>)}
          </select>
        </label>
        <label>{t('Display name', '配置名称')}
          <input name="name" required maxLength={60} value={draft.name} onChange={update} />
        </label>
        <label>{t('Model ID', '模型名称 / 标识')}
          <span className="model-id-row">
            <input name="model" required maxLength={128} value={draft.model} onChange={update} spellCheck={false}
              list={listId} placeholder={t('Fetched automatically, or type a model ID', '自动获取后可直接选择，也可手动输入')} />
            <button type="button" className="secondary model-fetch" disabled={probing} onClick={() => discover(draft.baseUrl, draft.keyEnv)}>
              {probing ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
              {probing ? t('Fetching…', '获取中…') : t('Fetch models', '获取模型')}
            </button>
          </span>
          <datalist id={listId}>
            {models.map(id => <option key={id} value={id} />)}
          </datalist>
          {models.length > 0 && (
            <select className="model-pick" aria-label={t('Fetched models', '已获取的模型列表')}
              value={models.includes(draft.model.trim()) ? draft.model.trim() : ''} onChange={pickModel}>
              <option value="">{t('Pick a fetched model…', '从已获取的模型中选择…')}</option>
              {models.map(id => <option key={id} value={id}>{id}</option>)}
            </select>
          )}
          {probe && <small className="model-probe" data-error={probe.error || undefined} role={probe.error ? 'alert' : 'status'}>{probe.text}</small>}
        </label>
        <label>{t('Base URL', '接口地址')}
          <input type="url" name="baseUrl" required maxLength={512} value={draft.baseUrl} onChange={update}
            placeholder="http://127.0.0.1:8787/v1" spellCheck={false} />
          {localEndpoint && <small>{t('Local service detected: no API key needed. Models are fetched from /models.', '已识别为本机 API 服务：无需 API Key，模型列表将从 /models 自动获取。')}</small>}
        </label>
        <label>{t('Key environment variable (optional)', '密钥环境变量名（可选）')}
          <input name="keyEnv" value={draft.keyEnv} onChange={update} placeholder={t('Leave empty for local services', '本地服务可留空')}
            spellCheck={false} />
          <small>{t('Local API services usually need no key — leave this empty. For cloud services, enter only the environment variable name; never paste a real key.', '本地 API 服务通常无需密钥，可留空；云端服务仅填写保存密钥的环境变量名，请勿粘贴真实密钥。')}</small>
        </label>
        <div className="model-limits">
          <label>{t('Temperature', '温度')}
            <input type="number" name="temperature" min="0" max="2" step="0.01" required
              value={draft.temperature} onChange={update} />
          </label>
          <label>{t('Max output tokens', '最大输出词元数')}
            <input type="number" name="maxTokens" min="1" max="1048576" step="1" required
              value={draft.maxTokens} onChange={update} />
          </label>
        </div>
        <label className="model-default">
          <input type="checkbox" checked={makeDefault} disabled={isDefault}
            onChange={event => setMakeDefault(event.target.checked)} />
          {t('Use as default', '设为默认模型')}
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="decision">
          <button type="button" className="secondary" onClick={cancel}>{t('Cancel', '取消')}</button>
          <button type="submit" className="primary"><Check size={16} />{t('Save', '保存')}</button>
        </div>
      </form>
    </Drawer>
  )
}

function GitHubTokenCard() {
  const t = useT()
  const dialog = useDialog()
  const url = '/api/v1/github/token'
  const [info, setInfo] = useState(null)
  const [token, setToken] = useState('')
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(data.detail || t('Failed to read token status', '读取令牌状态失败'))
      setInfo(data)
    } catch (e) {
      setError(e.message || t('Failed to read token status', '读取令牌状态失败'))
    }
  }
  useEffect(() => { load() }, [])

  async function save(e) {
    e.preventDefault()
    if (busy) return
    const value = token.trim()
    if (!value) return setError(t('Paste a GitHub token first.', '请先粘贴 GitHub 令牌。'))
    setBusy('save'); setError(''); setNotice('')
    try {
      const res = await fetch(url, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: value }), signal: AbortSignal.timeout(8000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(data.detail || t('Save failed', '保存失败'))
      setInfo(data); setToken(''); setShown(false)
      setNotice(t('Token saved on the server. It is never sent back to the browser.', '令牌已保存在服务端，不会回传给浏览器。'))
    } catch (e) { setError(e.message || t('Save failed', '保存失败')) }
    setBusy('')
  }

  async function clear() {
    if (busy) return
    const ok = await dialog.confirm({
      tone: 'danger',
      title: t('Clear saved token', '清除已保存令牌'),
      message: t('Remove the token saved on the server?', '清除服务端保存的令牌？'),
      confirmLabel: t('Clear token', '清除令牌'),
    })
    if (!ok) return
    setBusy('clear'); setError(''); setNotice('')
    try {
      const res = await fetch(url, { method: 'DELETE', signal: AbortSignal.timeout(8000) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(data.detail || t('Clear failed', '清除失败'))
      setInfo(data)
      setNotice(t('Saved token removed.', '已清除服务端保存的令牌。'))
    } catch (e) { setError(e.message || t('Clear failed', '清除失败')) }
    setBusy('')
  }

  const saved = info?.source === 'saved'
  return (
    <section className="token-card" aria-label={t('GitHub credentials', 'GitHub 凭据')}>
      <div className="token-head">
        <strong><KeyRound size={16} />{t('GitHub credentials', 'GitHub 凭据')}</strong>
        {info && (info.configured
          ? <span className="token-status" data-ok="true"><CircleCheck size={14} />{saved
            ? t('Saved on server', '服务端已保存') : t('From server .env', '来自服务端 .env')}</span>
          : <span className="token-status" data-ok="false"><ShieldAlert size={14} />{t('Not configured', '未配置')}</span>)}
      </div>
      {info?.configured && <p className="token-mask"><code>{info.masked}</code><small>{saved
        ? t('Saved from this page; it takes priority over .env.', '由本页保存，优先于服务端 .env。')
        : t('Provided by GITHUB_TOKEN in the server .env; saving here takes priority.', '由服务端 .env 的 GITHUB_TOKEN 提供；在本页保存后优先使用本页令牌。')}</small></p>}
      <form className="token-form" onSubmit={save}>
        <label>{t('Personal access token', '个人访问令牌')}
          <span className="token-input">
            <input type={shown ? 'text' : 'password'} value={token} maxLength={200} disabled={!!busy}
              onChange={e => { setToken(e.target.value); setError('') }} spellCheck={false} autoComplete="off"
              placeholder="ghp_… / github_pat_…" aria-invalid={!!error || undefined} />
            <button type="button" className="icon-button" disabled={!!busy} onClick={() => setShown(!shown)}
              title={shown ? t('Hide token', '隐藏令牌') : t('Show token', '显示令牌')}
              aria-label={shown ? t('Hide token', '隐藏令牌') : t('Show token', '显示令牌')}>
              {shown ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </span>
          <small>{t('Stored in the server data folder and used only for server-side pushes; the full token never returns to the browser.', '令牌仅保存在服务端数据目录、只用于服务端推送；完整令牌不会回传浏览器。')}</small>
        </label>
        <div className="token-actions">
          <button type="submit" className="primary" disabled={!!busy}>
            {busy === 'save' ? t('Saving…', '保存中…') : <><Check size={16} />{t('Save token', '保存令牌')}</>}
          </button>
          {saved && <button type="button" className="secondary" disabled={!!busy} onClick={clear}>
            {busy === 'clear' ? t('Clearing…', '清除中…') : <><Trash2 size={15} />{t('Clear saved token', '清除已保存令牌')}</>}
          </button>}
        </div>
      </form>
      {notice && <p className="token-notice" role="status"><CircleCheck size={14} />{notice}</p>}
      {error && <p className="token-error" role="alert">{error}</p>}
    </section>
  )
}

export function Models({ state, dispatch }) {
  const t = useT()
  const dialog = useDialog()
  const [editing, setEditing] = useState(null)
  // New models start from the local API preset (127.0.0.1:8787/v1, no key required);
  // the model list is fetched automatically and can still be edited by hand.
  function newModel() {
    const model = preset(LOCAL_API_PROVIDER, crypto.randomUUID())
    return { ...model, name: uniqueModelName(model.name, state.models) }
  }
  async function remove(model) {
    if (model.id === state.defaultModelId) return
    const ok = await dialog.confirm({
      tone: 'danger',
      title: t('Remove model', '删除模型配置'),
      message: t(`Remove “${model.name}”?`, `删除模型配置“${model.name}”？`),
      confirmLabel: t('Remove', '删除'),
    })
    if (ok) dispatch({ type: 'removeModel', id: model.id })
  }
  return (
    <section className="models-page" aria-label={t('Model configurations', '模型配置')}>
      <div className="models-toolbar">
        <p><CloudOff size={16} />{state.api ? 'CrewAI · 使用服务端授权的兼容接口；任务可使用所选模型，或跟随接单员工的首选模型' : t('Mock · No requests sent', '模拟模式 · 不发送真实请求')}</p>
        <button className="primary" onClick={() => setEditing(newModel())}>
          <Plus size={16} />{t('Add model', '新增模型')}
        </button>
      </div>
      {state.api && <GitHubTokenCard />}
      {state.api && <div className="role-models">
        <div>
          <strong>默认模型</strong><span>{state.models.find(m=>m.id===state.defaultModelId)?.model}</span>
        </div>
        <div>
          <strong>接单员工</strong>
          <span>{state.crew.filter(a=>a.enabled&&!a.archived).length} 名可接单 · 首选模型与系统提示词在 AI 员工管理中配置</span>
        </div>
      </div>}
      <div className="models-list">
        <div className="model-line model-head">
          <span>{t('Model', '模型')}</span>
          <span>{t('Provider & endpoint', '服务商和地址')}</span>
          <span>{t('Parameters', '参数')}</span>
          <span>{t('Actions', '操作')}</span>
        </div>
        {state.models.map(model => {
          const active = state.defaultModelId === model.id
          const toggle = active ? t('Default model', '默认模型') : t('Set as default', '设为默认')
          const editLabel = t('Edit', '编辑') + ' ' + model.name
          const removeLabel = active ? t('Choose another default first', '请先更换默认模型') : t('Remove', '删除') + ' ' + model.name
          return (
            <div className="model-line" key={model.id}>
              <div className="model-name">
                <Cpu size={20} />
                <div>
                  <strong>{model.name}</strong>
                  {active && <span>{t('Default', '默认')}</span>}
                  <small>{model.model}</small>{state.warnings?.[model.id] && <small style={{whiteSpace:"normal",color:"var(--amber)"}}>{state.warnings[model.id]}</small>}
                </div>
              </div>
              <div>{providerName(model.provider, t)}<small>{model.baseUrl}</small></div>
              <div>{t('Temperature', '温度')} {model.temperature}<small>{model.maxTokens.toLocaleString()} 个词元</small></div>
              <div className="model-commands">
                <button className="icon-button" title={toggle} aria-label={toggle + ' · ' + model.name}
                  disabled={active} onClick={() => dispatch({ type: 'defaultModel', id: model.id })}>
                  <Star size={17} fill={active ? 'currentColor' : 'none'} />
                </button>
                <button className="icon-button" title={editLabel} aria-label={editLabel} onClick={() => setEditing(model)}>
                  <Pencil size={16} />
                </button>
                <button className="icon-button" title={removeLabel} aria-label={removeLabel} disabled={active} onClick={() => remove(model)}>
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          )
        })}
      </div>
      {editing && <ModelEditor initial={editing} state={state} dispatch={dispatch} close={() => setEditing(null)} />}
    </section>
  )
}
