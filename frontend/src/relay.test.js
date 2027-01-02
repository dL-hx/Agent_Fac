import test from 'node:test'
import assert from 'node:assert/strict'

// Remote (API) mode: the factory page marks the window as a browser session, so the
// module exposes the server-side relay phases and Chinese station labels.
globalThis.window = {}
globalThis.location = { search: '' }
const { phases, progress, groupTasks, crew } = await import('./factory.js?relay')

test('remote relay stations cover plan, code, qa and acceptance without leaving the board', () => {
  assert.equal(phases.queue.label, '待下一棒')
  assert.equal(phases.claim.label, '主控分派')
  assert.equal(phases.code.label, '开发实现')
  assert.equal(phases.test.label, '质量复核')
  assert.equal(phases.accept.label, '验收交付')
  assert.equal(phases.accept.lane, 'Working')
  // A task in any running station stays in the working lanes, never back in Todo.
  for (const phase of ['code', 'test', 'accept']) assert.equal(phases[phase].lane, 'Working')
  // Every server phase value maps to a known frontend phase.
  for (const phase of ['queue', 'claim', 'code', 'fix', 'test', 'accept', 'review', 'done']) {
    assert.ok(phases[phase], phase)
  }
})

test('progress never moves backwards while a task is relayed through four employees', () => {
  const steps = [
    { phase: 'claim', fraction: 0 },      // plan station running
    { phase: 'queue', fraction: .05 },    // handed to the next employee
    { phase: 'code', fraction: 0 },       // code station running
    { phase: 'queue', fraction: .5 },
    { phase: 'test', fraction: 0 },       // qa station running
    { phase: 'test', fraction: .5 },
    { phase: 'queue', fraction: .72 },
    { phase: 'accept', fraction: 0 },     // lead station running
    { phase: 'review', fraction: 1 },
    { phase: 'done', fraction: 1 },
  ]
  const values = steps.map(step => progress(step))
  assert.deepEqual(values, [0, 5, 5, 50, 50, 61, 72, 72, 96, 100])
  for (let i = 1; i < values.length; i++) assert.ok(values[i] >= values[i - 1], `${values[i]} < ${values[i - 1]}`)
  const lanes = groupTasks([{ id: 1, phase: 'accept' }, { id: 2, phase: 'queue' }])
  assert.deepEqual(lanes.Working.map(t => t.id), [1])
  assert.deepEqual(lanes.Todo.map(t => t.id), [2])
})

test('all 16 preset employees carry distinct roles and prompts', () => {
  assert.equal(crew.length, 16)
  assert.equal(new Set(crew.map(a => a.role)).size, 16)
  assert.equal(new Set(crew.map(a => a.prompt)).size, 16)
  assert.ok(crew.every(a => a.role.length > 1 && a.prompt.length > 10))
})
