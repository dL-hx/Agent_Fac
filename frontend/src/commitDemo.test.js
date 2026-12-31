import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleRepo, generateMessage, commitChanges, repositoryName, validBranch, deliveryMessage, defaultTemplate } from './commitDemo.js'

test('partial commits keep remaining files and preserve history', () => {
  const repo = sampleRepo('openbot/web')
  const [first, ...remaining] = repo.files
  const selection = { ...repo, selected: [first.path] }
  const message = generateMessage('openbot/web', [first], (_, zh) => zh)
  assert.equal(message, 'feat(web): 按状态筛选任务')
  const next = commitChanges(selection, message, '1234567', 1)
  assert.deepEqual(next.files, remaining)
  assert.deepEqual(next.history[0].files, [first])
  assert.deepEqual(next.history.slice(1), repo.history)
  assert.equal(commitChanges(next, 'finish', '1234568', 2).files.length, 0)
})

test('empty messages and empty selections cannot create commits', () => {
  const repo = sampleRepo('openbot/core')
  assert.equal(commitChanges(repo, ' '), repo)
  const empty = { ...repo, selected: [] }
  assert.equal(commitChanges(empty, 'fix'), empty)
})

test('GitHub repository and branch validation matches server rules', () => {
  assert.equal(repositoryName('https://github.com/Acme/Demo.git'), 'Acme/Demo')
  assert.equal(repositoryName('acme/demo/'), 'acme/demo')
  assert.equal(repositoryName('not a repo'), '')
  assert.equal(repositoryName('acme/..'), '')
  assert.equal(validBranch('release/test'), true)
  assert.equal(validBranch('bad..branch'), false)
  assert.equal(validBranch('-option'), false)
  assert.equal(validBranch('feature/.hidden'), false)
  assert.equal(deliveryMessage(defaultTemplate, { id: 42, title: 'Add CSV export' }), 'feat: Add CSV export (#42)')
})
