import { useState } from 'react'
import { Check, CloudOff, Cpu, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { Drawer } from './Board'
import { useT } from './i18n'
import './models.css'

const providers = {
  OpenAI: ['GPT-4.1 mini', 'gpt-4.1-mini', 'https://api.openai.com/v1', 'OPENAI_API_KEY'],
  DeepSeek: ['DeepSeek Chat', 'deepseek-chat', 'https://api.deepseek.com/v1', 'DEEPSEEK_API_KEY'],
  Qwen: ['Qwen Plus', 'qwen-plus', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'DASHSCOPE_API_KEY'],
  Zhipu: ['GLM-4.5', 'glm-4.5', 'https://open.bigmodel.cn/api/paas/v4', 'ZHIPU_API_KEY'],
  Moonshot: ['Kimi K2', 'kimi-k2-0905-preview', 'https://api.moonshot.cn/v1', 'MOONSHOT_API_KEY'],
  Anthropic: ['Claude Sonnet 4', 'claude-sonnet-4-20250514', 'https://api.anthropic.com/v1', 'ANTHROPIC_API_KEY'],
  Gemini: ['Gemini 2.5 Flash', 'gemini-2.5-flash', 'https://generativelanguage.googleapis.com/v1beta/openai', 'GEMINI_API_KEY'],
  Ollama: ['Qwen3 Local', 'qwen3:8b', 'http://localhost:11434/v1', ''],
  'LM Studio': ['Local model', '', 'http://localhost:1234/v1', ''],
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
  const [draft, setDraft] = useState(initial)
  const isDefault = state.defaultModelId === initial.id
  const [makeDefault, setMakeDefault] = useState(isDefault)
  const [error, setError] = useState('')
  const creating = !state.models.some(item => item.id === initial.id)
  function cancel(event) {
    const changed = makeDefault !== isDefault || Object.keys(draft).some(k => draft[k] !== initial[k])
    if (changed && !window.confirm(t('Discard unsaved changes?', '放弃未保存的更改？'))) {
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
      return setError(t('Enter a name and model ID.', '请输入配置名称和模型 ID。'))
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
        <label>{t('Model ID', '模型 ID')}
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
          <label>{t('Max output tokens', '最大输出 Token')}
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

export function Models({ state, dispatch }) {
  const t = useT()
  const [editing, setEditing] = useState(null)
  function remove(model) {
    if (model.id === state.defaultModelId) return
    if (window.confirm(t(`Remove “${model.name}”?`, `删除模型配置“${model.name}”？`))) {
      dispatch({ type: 'removeModel', id: model.id })
    }
  }
  return (
    <section className="models-page" aria-label={t('Model configurations', '模型配置')}>
      <div className="models-toolbar">
        <p><CloudOff size={16} />{t('Mock · No requests sent', 'Mock · 不发送真实请求')}</p>
        <button className="primary" onClick={() => setEditing(preset('OpenAI-compatible', crypto.randomUUID()))}>
          <Plus size={16} />{t('Add model', '新增模型')}
        </button>
      </div>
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
                  <small>{model.model}</small>
                </div>
              </div>
              <div>{providerName(model.provider, t)}<small>{model.baseUrl}</small></div>
              <div>{t('Temperature', '温度')} {model.temperature}<small>{model.maxTokens.toLocaleString()} tokens</small></div>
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
