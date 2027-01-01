import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LOCAL_API_PROVIDER, applyDiscoveredModels, discoverUrl, isLocalEndpoint, parseModels,
  preset, providers, providerName, starterModels, uniqueModelName,
} from './modelCatalog.js'

test('local API preset targets 127.0.0.1:8787/v1 with an optional (empty) key', () => {
  assert.ok(Object.hasOwn(providers, LOCAL_API_PROVIDER))
  const local = preset(LOCAL_API_PROVIDER, 'local-1')
  assert.equal(local.baseUrl, 'http://127.0.0.1:8787/v1')
  assert.equal(local.keyEnv, '')
  assert.equal(local.model, '')
  assert.equal(local.temperature, 0.3)
  assert.equal(local.maxTokens, 4096)
  assert.equal(providerName(LOCAL_API_PROVIDER, (_en, zh) => zh), '本地 API')
  assert.equal(providerName(LOCAL_API_PROVIDER, en => en), 'Local API')
  // Built-in presets are still exported for the mock store.
  assert.deepEqual(starterModels.map(m => m.id), ['openai-mini', 'deepseek-chat', 'local-qwen'])
})

test('loopback endpoints are local, everything else is not', () => {
  for (const url of ['http://127.0.0.1:8787/v1', 'http://localhost:11434/v1', 'https://127.0.0.1/v1', 'http://[::1]:8787/v1']) {
    assert.equal(isLocalEndpoint(url), true, url)
  }
  for (const url of ['https://api.openai.com/v1', 'http://192.168.1.20:8787/v1', '', 'not a url', null, 'ftp://127.0.0.1/v1']) {
    assert.equal(isLocalEndpoint(url), false, String(url))
  }
})

test('discover URL proxies through the backend and omits an empty keyEnv', () => {
  assert.equal(discoverUrl('http://127.0.0.1:8787/v1', '', { remote: true }),
    '/api/v1/models/discover?baseUrl=http%3A%2F%2F127.0.0.1%3A8787%2Fv1')
  assert.equal(discoverUrl('http://127.0.0.1:8787/v1/', '  ', { remote: true }),
    '/api/v1/models/discover?baseUrl=http%3A%2F%2F127.0.0.1%3A8787%2Fv1')
  assert.equal(discoverUrl('http://127.0.0.1:8787/v1', 'MY_LOCAL_KEY', { remote: true }),
    '/api/v1/models/discover?baseUrl=http%3A%2F%2F127.0.0.1%3A8787%2Fv1&keyEnv=MY_LOCAL_KEY')
  // Invalid or non-HTTP URLs never produce a request; simulation mode sends nothing.
  for (const bad of ['', '127.0.0.1:8787/v1', 'ftp://127.0.0.1/v1', 'file:///c:/models', 'http://']) {
    assert.equal(discoverUrl(bad, '', { remote: true }), '', bad)
  }
  assert.equal(discoverUrl('http://127.0.0.1:8787/v1', '', { remote: false }), '')
})

test('parseModels reads OpenAI-style data arrays, plain lists and drops duplicates', () => {
  const upstream = { data: [{ id: 'hy4.1-flash' }, { id: 'deepseek-v4.1-flash' }, { id: 'hy4.1-flash' }, { id: '  ' }, { id: 7 }, {}] }
  assert.deepEqual(parseModels(upstream), ['hy4.1-flash', 'deepseek-v4.1-flash'])
  assert.deepEqual(parseModels({ models: ['a', { id: 'b' }, 'a'] }), ['a', 'b'])
  assert.deepEqual(parseModels(['x']), ['x'])
  assert.deepEqual(parseModels({ detail: 'nope' }), [])
  assert.deepEqual(parseModels(null), [])
})

test('first fetched model is filled only while the field is empty, manual edits survive', () => {
  const empty = preset(LOCAL_API_PROVIDER, 'local-1')
  const filled = applyDiscoveredModels(empty, ['hy4.1-flash', 'glm-5.3'])
  assert.equal(filled.model, 'hy4.1-flash')
  assert.equal(empty.model, '', 'input draft is not mutated')
  // A saved or manually typed model id is never overwritten by a later refresh.
  const manual = { ...empty, model: 'my-own-model' }
  assert.equal(applyDiscoveredModels(manual, ['hy4.1-flash']).model, 'my-own-model')
  assert.equal(applyDiscoveredModels(manual, ['my-own-model', 'other']).model, 'my-own-model')
  assert.equal(applyDiscoveredModels({ ...empty, model: '   ' }, ['first']).model, 'first')
  assert.equal(applyDiscoveredModels(empty, []).model, '')
})

test('new local model names stay unique', () => {
  assert.equal(uniqueModelName('本地 API', []), '本地 API')
  assert.equal(uniqueModelName('本地 API', [{ name: '本地 API' }]), '本地 API 2')
  assert.equal(uniqueModelName('本地 API', [{ name: '本地 api' }, { name: '本地 API 2' }]), '本地 API 3')
})
