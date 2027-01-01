// Provider presets and pure helpers for the model configuration panel.
// Kept free of JSX so the model-discovery logic can be unit tested with node --test.

// [display name, default model id, default base URL, default key env variable]
export const providers = {
  // Local OpenAI-compatible service: no API key required, models fetched from /models.
  'Local API': ['本地 API', '', 'http://127.0.0.1:8787/v1', ''],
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

export const LOCAL_API_PROVIDER = 'Local API'

export function preset(provider, id) {
  const [name, model, baseUrl, keyEnv] = providers[provider]
  return { id, provider, name, model, baseUrl, keyEnv, temperature: 0.3, maxTokens: 4096 }
}

export function providerName(provider, t) {
  if (provider === LOCAL_API_PROVIDER) return t('Local API', '本地 API')
  if (provider === 'OpenAI-compatible') return t('Custom · OpenAI compatible', '自定义 · 兼容 OpenAI')
  if (provider === 'Qwen') return t('Qwen', '通义千问')
  if (provider === 'Zhipu') return t('Zhipu', '智谱')
  return provider
}

export const starterModels = [
  preset('OpenAI', 'openai-mini'),
  preset('DeepSeek', 'deepseek-chat'),
  preset('Ollama', 'local-qwen'),
]

// Loopback endpoints (127.0.0.1, localhost, ::1) are local services: they may be
// used without an API key. Only http/https URLs qualify.
export function isLocalEndpoint(value) {
  try {
    const url = new URL(String(value || '').trim())
    if (!['http:', 'https:'].includes(url.protocol)) return false
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)
  } catch {
    return false
  }
}

// URL used to fetch the model list. In remote mode the local backend proxies the
// request (the upstream service usually sends no CORS headers); in mock mode we
// never contact a real service, so no URL is produced.
export function discoverUrl(baseUrl, keyEnv, { remote = true } = {}) {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '')
  if (!remote || !/^https?:\/\//i.test(base) || !URL.canParse(base)) return ''
  const query = new URLSearchParams({ baseUrl: base })
  if (String(keyEnv || '').trim()) query.set('keyEnv', String(keyEnv).trim())
  return '/api/v1/models/discover?' + query.toString()
}

// Normalize the upstream OpenAI-style payload into a de-duplicated id list.
export function parseModels(payload) {
  const list = Array.isArray(payload?.data) ? payload.data
    : Array.isArray(payload?.models) ? payload.models
      : Array.isArray(payload) ? payload : []
  const ids = list
    .map(item => (typeof item === 'string' ? item : item?.id))
    .filter(id => typeof id === 'string' && id.trim())
    .map(id => id.trim())
  return [...new Set(ids)]
}

// Auto-fill the first discovered model only while the model field is still empty,
// so a manually entered or previously saved model id is never overwritten.
export function applyDiscoveredModels(draft, models) {
  if (String(draft.model || '').trim() || !models?.length) return draft
  return { ...draft, model: models[0] }
}

// Default display name for a newly added local model, avoiding duplicate names.
export function uniqueModelName(base, models) {
  const used = new Set((models || []).map(item => String(item.name || '').toLowerCase()))
  let name = base
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`
  return name
}
