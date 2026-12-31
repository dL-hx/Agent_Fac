import test from 'node:test'
import assert from 'node:assert/strict'
import { factoryReducer, initFactory } from './engine.js'
import { crew, sources } from './factory.js'
import { defaultTemplate, repositoryName, sampleRepo, validBranch } from './commitDemo.js'

const project = sources[0]
const github = { repository: 'example/site', branch: 'release/test', auto: true, template: defaultTemplate }

function setup(config = github) {
  const repo = { ...sampleRepo(project), github: config, draft: 'in progress' }
  return { ...initFactory(1000), sources, repos: { [project]: repo } }
}

function approve(state, id) {
  return factoryReducer(state, { type: 'approve', id, now: 2000 })
}

test('busy agents finish after disabling and retain attribution after removal', () => {
  const state = setup()
  const task = state.tasks.find(t => t.phase === 'review')
  const id = task.agent
  const disabled = factoryReducer(state, { type: 'saveAgent', id, agent: { ...crew[id], enabled: false } })
  assert.equal(factoryReducer(disabled, { type: 'removeAgent', id }), disabled)
  const shipped = approve(disabled, task.id)
  assert.ok(shipped.tasks.filter(t => t.agent === id).every(t => t.phase === 'done'))
  assert.equal(shipped.totals[id], state.totals[id] + 1)
  const removed = factoryReducer(shipped, { type: 'removeAgent', id })
  assert.equal(removed.crew[id].name, crew[id].name)
  assert.ok(removed.crew[id].archived)
  assert.ok(state.crew[id].enabled)
  const added = factoryReducer(removed, { type: 'saveAgent', agent: { ...crew[id], name: 'New' }, now: 3000 })
  assert.equal(added.crew.at(-1).id, crew.length)
  assert.equal(added.totals.at(-1), 0)
  assert.equal(added.tasks.filter(t => t.agent === crew.length).length, 1)
})

test('explicit task model wins, follow-agent uses model at claim time, including agent zero', () => {
  const base = { ...setup(), tasks: [], workspace: { demo: false },
    models: [{ id: 'default' }, { id: 'custom' }], defaultModelId: 'default' }
  const state = factoryReducer(base, { type: 'saveAgent', id: 0, agent: { ...crew[0], modelId: 'custom' } })
  for (const useAgentModel of [true, false]) {
    const next = factoryReducer(state, { type: 'create', title: 'Test', modelId: 'default', useAgentModel, now: 3000 })
    assert.equal(next.tasks[0].agent, 0)
    assert.equal(next.tasks[0].model.id, useAgentModel ? 'custom' : 'default')
  }
})

test('batch approvals commit only matching tasks once and keep manual changes', () => {
  const state = setup()
  const next = factoryReducer(state, { type: 'approveAll', now: 2000 })
  const before = state.repos[project]
  const repo = next.repos[project]
  const ids = state.tasks.filter(t => t.phase === 'review' && t.source === project).map(t => t.id)
  assert.ok(ids.length > 1)
  assert.deepEqual(repo.history.filter(h => h.taskId).map(h => h.taskId).reverse(), ids)
  assert.equal(repo.draft, before.draft)
  assert.equal(repo.selected, before.selected)
  assert.equal(repo.files, before.files)
  assert.equal(repo.history[0].target.branch, github.branch)
  assert.equal(approve(next, ids[0]), next)
  assert.equal(next.repos[sources[1]], undefined)
})

test('automatic reviews respect trigger, disabled and disconnected states', () => {
  for (const config of [github, { ...github, manualOnly: true }, { ...github, auto: false }, null]) {
    const state = setup(config)
    const task = state.tasks.find(t => t.phase === 'review' && t.source === project)
    task.fraction = 1
    const after = factoryReducer(state, { type: 'tick', now: 3000 })
    assert.equal(after.repos[project].history.length, config === github ? 2 : 1)
    const manual = approve(state, task.id)
    assert.equal(manual.repos[project].history.length, config?.auto ? 2 : 1)
    const rework = factoryReducer(state, { type: 'rework', id: task.id, now: 3000 })
    assert.equal(rework.repos, state.repos)
  }
})

test('GitHub targets are normalized and invalid paths rejected', () => {
  assert.equal(repositoryName(' https://github.com/org/site.git '), 'org/site')
  assert.equal(repositoryName('org/site'), 'org/site')
  for (const name of ['https://other.com/org/site', 'org/..', 'org/repo/tree/main', 'org/repo?foo']) {
    assert.equal(repositoryName(name), '')
  }
  assert.ok(validBranch('feature/ui'))
  for (const branch of ['', 'dev..old', 'dev//ui', '-main', 'dev/.x', 'dev.lock', 'dev main', 'dev~']) {
    assert.equal(validBranch(branch), false)
  }
})
