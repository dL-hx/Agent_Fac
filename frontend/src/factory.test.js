import test from 'node:test'
import assert from 'node:assert/strict'
import { createFactory, crew, groupTasks, progress } from './factory.js'

test('16 workers have distinct assignments and accurate shipment counts', () => {
  const state = createFactory()
  const lanes = groupTasks(state.tasks)
  assert.equal(crew.length, 16)
  assert.equal(new Set(state.tasks.map(t => t.id)).size, state.tasks.length)
  for (const agent of crew) {
    const tasks = state.tasks.filter(t => t.agent === agent.id && t.phase !== 'done')
    assert.equal(tasks.length, 1)
    assert.ok(progress(tasks[0]) >= 0 && progress(tasks[0]) < 100)
    assert.equal(state.totals[agent.id], lanes.Shipped.filter(t => t.agent === agent.id).length)
  }
  for (const lane of Object.values(lanes)) assert.ok(lane.length > 0)
})
