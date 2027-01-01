import test from 'node:test'
import assert from 'node:assert/strict'
import { factoryReducer, initFactory } from './engine.js'
import { crew, sources } from './factory.js'
import {
  detailPayload, flowImageExpectations, formatBytes, lostFlowImages, MAX_ACCEPTANCE, MAX_DESCRIPTION,
  MAX_IMAGES, normalizeAttachments, validateImageFile, withDetailPayload,
} from './taskDetails.js'

const png = (id, name = id + '.png') => ({
  id, name, type: 'image/png', size: 2048, width: 640, height: 480,
  dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
})

function emptyWorkspace() {
  return {
    ...initFactory(1000), tasks: [], totals: crew.map(() => 0), workspace: { id: 'w', name: 'W', demo: false },
    models: [{ id: 'm', name: 'Model' }], defaultModelId: 'm', sources, paused: false,
    nextTaskId: 1, events: [],
  }
}

const create = (state, extra = {}) => factoryReducer(state, {
  type: 'create', title: 'Add export', description: '  line one\nline two  ', acceptance: 'criterion A\ncriterion B',
  attachments: [png('a'), png('b')], priority: 'high', category: 'Feature', source: sources[0], modelId: 'm', now: 2000, ...extra,
})

test('create stores full detail text and images on the task', () => {
  const state = create(emptyWorkspace())
  const task = state.tasks.find(t => t.id === 1)
  assert.equal(task.description, 'line one\nline two')
  assert.equal(task.acceptance, 'criterion A\ncriterion B')
  assert.deepEqual(task.attachments.map(image => image.id), ['a', 'b'])
  assert.equal(task.attachments[0].dataUrl.startsWith('data:image/png;base64,'), true)
})

test('legacy tasks without attachments normalize to an empty list and edits keep or replace them', () => {
  let state = create(emptyWorkspace())
  // A task saved by an older version has no attachments key at all.
  state = { ...state, tasks: state.tasks.map(({ attachments, ...rest }) => rest) }
  state = create(state, { type: 'edit', id: 1, now: 2100, description: undefined, acceptance: undefined, attachments: undefined })
  assert.deepEqual(state.tasks[0].attachments, [])

  state = create(emptyWorkspace())
  state = create(state, { type: 'edit', id: 1, attachments: [png('c')], now: 2200 })
  assert.deepEqual(state.tasks[0].attachments.map(image => image.id), ['c'])
})

test('changing images of an in-progress task counts as a scope change and re-queues it', () => {
  let state = create(emptyWorkspace())
  state = factoryReducer(state, { type: 'tick', now: 3000 })
  state = factoryReducer(state, { type: 'tick', now: 3200 })
  const before = state.tasks.find(t => t.id === 1)
  // Drive the task to an active stage without relying on timers.
  state = { ...state, tasks: state.tasks.map(t => t.id === 1 ? { ...t, phase: 'test', fraction: .5 } : t) }
  const same = factoryReducer(state, { type: 'edit', id: 1, title: 'Add export', description: before.description, acceptance: before.acceptance, attachments: before.attachments, source: sources[0], modelId: 'm', now: 4000 })
  assert.equal(same.tasks.find(t => t.id === 1).phase, 'test')
  const scaled = factoryReducer(state, { type: 'edit', id: 1, title: 'Add export', description: before.description, acceptance: before.acceptance, attachments: [png('new')], source: sources[0], modelId: 'm', now: 4000 })
  const task = scaled.tasks.find(t => t.id === 1)
  assert.equal(task.phase, 'code')
  assert.equal(task.fraction, 0)
  assert.deepEqual(task.attachments.map(image => image.id), ['new'])
})

test('images survive every simulated flow transition, rework, retry and delivery', () => {
  let state = create(emptyWorkspace())
  const ids = ['a', 'b']
  // Claim + code stages.
  state = factoryReducer(state, { type: 'tick', now: 3000 })
  state = factoryReducer(state, { type: 'tick', now: 3200 })
  assert.ok(['claim', 'code'].includes(state.tasks.find(t => t.id === 1).phase))
  // Jump close to the end of each stage and tick once to cross it.
  for (let step = 0; step < 8; step++) {
    state = { ...state, paused: false, speed: 4, auto: state.auto }
    state = { ...state, tasks: state.tasks.map(t => t.id === 1 ? { ...t, fraction: .99 } : t) }
    state = factoryReducer(state, { type: 'tick', now: 10000 + step * 1000 })
    const task = state.tasks.find(t => t.id === 1)
    assert.deepEqual(task.attachments.map(image => image.id), ids, `step ${step} phase ${task.phase}`)
    if (task.phase === 'done') break
  }
  const done = state.tasks.find(t => t.id === 1)
  assert.equal(done.phase, 'done')
  assert.deepEqual(done.attachments.map(image => image.id), ids)
})

test('rework keeps image ids intact', () => {
  let state = create(emptyWorkspace())
  state = { ...state, paused: false, tasks: state.tasks.map(t => ({ ...t, phase: 'review', fraction: .5, agent: 0 })) }
  const next = factoryReducer(state, { type: 'rework', id: 1, now: 5000, reason: 'adjust' })
  const task = next.tasks.find(t => t.id === 1)
  assert.equal(task.phase, 'fix')
  assert.deepEqual(task.attachments.map(image => image.id), ['a', 'b'])
})

test('attachments are validated and capped', () => {
  assert.deepEqual(normalizeAttachments(null), [])
  assert.equal(normalizeAttachments([{ id: 'x', dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }]).length, 0)
  // A declared SVG type is rejected even if the data URL claims to be PNG.
  assert.equal(normalizeAttachments([{ id: 'x', type: 'image/svg+xml', dataUrl: 'data:image/png;base64,PHN2Zz4=' }]).length, 0)
  assert.equal(normalizeAttachments([{ id: 'x', dataUrl: 'data:image/png,notbase64' }]).length, 0)
  assert.equal(normalizeAttachments([{ id: 'x', dataUrl: 'javascript:alert(1)' }]).length, 0)
  const many = Array.from({ length: 10 }, (_, i) => png('p' + i))
  assert.equal(normalizeAttachments(many).length, MAX_IMAGES)
  // Duplicate ids collapse to the first occurrence.
  assert.deepEqual(normalizeAttachments([png('dup'), png('dup')]).map(i => i.id), ['dup'])
})

test('file validation reports the first failing rule', () => {
  const file = (type, size) => ({ type, size })
  const ok = file('image/png', 1024)
  assert.equal(validateImageFile(ok, 0), '')
  assert.equal(validateImageFile(file('image/svg+xml', 10), 0), 'type')
  assert.equal(validateImageFile(file('application/pdf', 10), 0), 'type')
  assert.equal(validateImageFile(file('image/png', 5 * 1024 * 1024 + 1), 0), 'size')
  assert.equal(validateImageFile(ok, MAX_IMAGES), 'limit')
  assert.equal(validateImageFile(null, 0), 'invalid')
})

test('detail payload ships image metadata without inline bytes', () => {
  const payload = detailPayload({ description: ' d ', acceptance: ' a ', attachments: [png('a')] })
  assert.equal(payload.description, 'd')
  assert.equal(payload.acceptance, 'a')
  assert.deepEqual(Object.keys(payload.images[0]).sort(), ['hasData', 'height', 'id', 'name', 'size', 'type', 'width'])
  assert.equal(payload.images[0].dataUrl, undefined)
})

test('create/edit commands carry full images and detail; flow commands expect images back', () => {
  const action = { type: 'create', title: 'T', description: 'D', acceptance: 'A', attachments: [png('a')] }
  const data = withDetailPayload({ type: 'create', paused: false, auto: false }, action)
  assert.equal(data.attachments.length, 1)
  assert.equal(data.attachments[0].dataUrl, png('a').dataUrl)
  assert.equal(data.detail.images[0].id, 'a')
  assert.equal(withDetailPayload({ type: 'pause' }, { type: 'pause' }).attachments, undefined)

  const tasks = [
    { id: 1, phase: 'review', attachments: [png('a'), png('b')] },
    { id: 2, phase: 'review' },
    { id: 3, phase: 'code', attachments: [png('c')] },
  ]
  assert.deepEqual(flowImageExpectations(tasks, { type: 'approveAll' }), [{ id: 1, images: ['a', 'b'] }])
  assert.deepEqual(flowImageExpectations(tasks, { type: 'approve', id: 3 }), [{ id: 3, images: ['c'] }])
  assert.deepEqual(flowImageExpectations(tasks, { type: 'pause' }), [])

  const after = [{ id: 1, attachments: [png('a'), png('b')] }, { id: 3, attachments: [] }]
  assert.deepEqual(lostFlowImages(flowImageExpectations(tasks, { type: 'approveAll' }), after, true), [])
  assert.deepEqual(lostFlowImages(flowImageExpectations(tasks, { type: 'approve', id: 3 }), after, true), [3])
  // Strict mode off: integration warnings are suppressed while the backend is on phase 1.
  assert.deepEqual(lostFlowImages(flowImageExpectations(tasks, { type: 'approve', id: 3 }), after, false), [])
})

test('limits and byte formatting are exported for the editor', () => {
  assert.equal(MAX_DESCRIPTION, 10000)
  assert.equal(MAX_ACCEPTANCE, 5000)
  assert.equal(formatBytes(0), '')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(2048), '2 KB')
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB')
})
