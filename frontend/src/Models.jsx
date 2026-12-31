import { useEffect, useState } from 'react'
import { Check, CircleCheck, CloudOff, Cpu, Eye, EyeOff, KeyRound, Pencil, Plus, ShieldAlert, Star, Trash2 } from 'lucide-react'
import { Drawer } from './Board'
import { useDialog } from './Dialog'
import { useT } from './i18n'
import './models.css'

const providers = {
  OpenAI: ['GPT-4.1 mini', 'gpt-4.1-mini', 'https://api.openai.com/v1', 'OPENAI_API_KEY'],
  DeepSeek: ['DeepSeek Chat', 'deepseek-chat', 'https://api.deepseek.com/v1', 'DEEPSEEK_API_KEY'],
  Qwen: ['Qwen Plus', 'qwen-plus', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'DASHSCOPE_API_KEY'],
  Zhipu: ['GLM-4-Flash', 'glm-4-flash', 'https://open.bigmodel.cn/api/paas/v4', 'ZHIPUAI_API_KEY'],
  Moonshot: ['Kimi K2', 'kimi-k2-0905-preview', 'https://api.moonshot.cn/v1', 'MOONSHOT_API_KEY'],
  Anthropic: ['Claude Sonnet 4', 'claude-sonnet-4-20250514', 'https://api.anthropic.com/v1', 'ANTHROPIC_API_KEY'],
  Gemini: ['Gemini 2.5 Flash', 'gemini-2.5-flash', 'https://generativelanguage.googleapis.com/v1beta/openai', 'GEMINI_API_KEY'],
  Ollama: ['通义千问 3（本地）', 'qwen3:8b', 'http://localhost:11434/v1', ''],
  'LM Studio': ['本地模型', '', 'http://localhost:1234/v1', ''],
  'OpenAI-compatible': ['', '', '', ''],
}

function preset(provider, id) {
  const [name, model, baseUrl, keyEnv] = providers[provider]
  return { id, provider, name, model, baseUrl, keyEnv, temperature: 0.3, maxTokens: 4096 }
}

export const starterModels = [
  preset('OpenAI', 'openai-mini'),
  preset('DeepSeek', 'deepseek-chat'),
  preset('Ollama', 'local-qwen'),
]

function providerName(provider, t) {
  if (provider === 'OpenAI-compatible') return t('Custom · OpenAI compatible', '自定义 · 兼容 OpenAI')
  if (provider === 'Qwen') return t('Qwen', '通义千问')
  if (provider === 'Zhipu') return t('Zhipu', '智谱')
  return provider
}

function ModelEditor({ initial, state, dispatch, close }) {
  const t = useT()
  const dialog = useDialog()
  const [draft, setDraft] = useState(initial)
  const isDefault = state.defaultModelId === initial.id
  const [makeDefault, setMakeDefault] = useState(isDefault)
  const [error, setError] = useState('')
  const creating = !state.models.some(item => item.id === initial.id)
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
      setDraft(preset(value, initial.id))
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
        <label>{t('Model ID', '模型标识')}
          <input name="model" required maxLength={128} value={draft.model} onChange={update} spellCheck={false} />
        </label>
        <label>{t('Base URL', '接口地址')}
          <input type="url" name="baseUrl" required maxLength={512} value={draft.baseUrl} onChange={update}
            placeholder="https://api.example.com/v1" spellCheck={false} />
        </label>
        <label>{t('Key environment variable', '密钥环境变量名')}
          <input name="keyEnv" value={draft.keyEnv} onChange={update} placeholder="OPENAI_API_KEY"
            spellCheck={false} required={!['Ollama', 'LM Studio', 'OpenAI-compatible'].includes(draft.provider)} />
          <small>{t('Variable name only. Never paste a key.', '仅填写变量名，请勿粘贴真实密钥。')}</small>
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
        <button className="primary" onClick={() => setEditing(preset('OpenAI-compatible', crypto.randomUUID()))}>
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
