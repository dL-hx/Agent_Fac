import test from 'node:test'
import assert from 'node:assert/strict'
import { taskProgress } from './taskProgress.js'

test('task progress reflects execution state', () => {
  assert.equal(taskProgress('pending'), 0)
  assert.equal(taskProgress('running'), 65)
  assert.equal(taskProgress('succeeded'), 100)
  assert.equal(taskProgress('unknown'), 0)
})
