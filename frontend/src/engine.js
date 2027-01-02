import { categories, createFactory, crew, makeTask, phases, sources } from './factory.js'
import { commitDelivery } from './commitDemo.js'
import { normalizeAttachments } from './taskDetails.js'

const flow = ['claim', 'code', 'fix', 'test', 'review', 'done']
const durations = { claim: 3200, code: 8200, fix: 4400, test: 5000, review: 9200 }
const queueSize = 8
const historyLimit = 80
const eventLimit = 160
const priorityOrder = { high: 0, normal: 1, low: 2 }

function modelSnapshot(state, modelId, current) {
  if (current && (!modelId || modelId === current.id)) return current
  const models = state.models ?? []
  const model = models.find(m => m.id === modelId)
    ?? models.find(m => m.id === state.defaultModelId)
    ?? models[0]
  return model ? structuredClone(model) : null
}

function example(task, state) {
  return {
    ...task, custom: false, description: '', acceptance: '', attachments: [], priority: 'normal',
    model: modelSnapshot(state),
  }
}

// Text and images of the user-written detail block. Older saved tasks have no
// `attachments`; treat them as an empty list instead of dropping the field.
function detailOf(source, current) {
  const attachments = source && Object.hasOwn(source, 'attachments')
    ? normalizeAttachments(source.attachments)
    : normalizeAttachments(current?.attachments)
  return {
    description: source?.description !== undefined ? String(source.description).trim() : current?.description ?? '',
    acceptance: source?.acceptance !== undefined ? String(source.acceptance).trim() : current?.acceptance ?? '',
    attachments,
  }
}

function duration(task, phase = task.phase) {
  // Stagger agents even after a batch approval, without randomness in the reducer.
  const pace = .82 + ((task.id * 7 + task.agent * 3) % 19) * .02
  return Math.round(durations[phase] * pace)
}

function event(task, at, phase = task.phase, manual = false) {
  return { taskId: task.id, agent: task.agent ?? null, title: task.title, at, phase, manual }
}

function appendEvents(events, incoming) {
  if (!incoming.length) return events
  const lastId = events[0]?.id ?? 0
  const additions = incoming.map((item, i) => ({ ...item, id: lastId + i + 1 }))
  return additions.reverse().concat(events).slice(0, eventLimit)
}

export function initFactory(now = Date.now(), options = {}) {
  const { tasks, totals } = createFactory(now)
  const history = []
  for (const task of tasks) {
    if (task.phase === 'done') {
      history.push(event(task, task.finished))
    } else if (task.phase !== 'queue') {
      // Reconstruct completed stages from each worker's starting progress.
      let at = now - Math.round(duration(task) * task.fraction)
      for (let i = flow.indexOf(task.phase); i >= 0; i--) {
        history.push(event(task, at, flow[i]))
        if (i > 0) at -= duration(task, flow[i - 1])
      }
    }
  }
  return {
    tasks: tasks.map(task => example(task, options)), totals, crew,
    events: appendEvents([], history.sort((a, b) => a.at - b.at)),
    paused: false, speed: 1, auto: true,
    nextTaskId: Math.max(...tasks.map(task => task.id)) + 1,
  }
}

function saveTask(state, action) {
  const editing = action.type === 'edit'
  const existing = editing ? state.tasks.find(task => task.id === action.id) : null
  if (editing && (!existing || existing.phase === 'done')) return state
  const title = action.title?.trim()
  if (!title) return state
  const available = state.sources ?? sources
  const detail = detailOf(action, existing)
  const task = {
    ...(existing ?? { id: state.nextTaskId, phase: 'queue', fraction: 0 }),
    title, custom: true,
    description: detail.description,
    acceptance: detail.acceptance,
    attachments: detail.attachments,
    priority: Object.hasOwn(priorityOrder, action.priority) ? action.priority : existing?.priority ?? 'normal',
    model: modelSnapshot(state, action.modelId, existing?.model),
    useAgentModel: (!existing || existing.phase === 'queue') && action.useAgentModel === true,
    source: available.includes(action.source) ? action.source : existing?.source ?? available[0] ?? '',
    category: Object.hasOwn(categories, action.category) ? action.category : existing?.category ?? 'Feature',
  }
  const changesScope = existing && (['title', 'description', 'acceptance', 'source', 'category', 'model']
    .some(field => existing[field] !== task[field]) ||
    JSON.stringify(existing.attachments ?? []) !== JSON.stringify(task.attachments))
  const restart = changesScope && existing && ['code', 'fix', 'test', 'review'].includes(existing.phase)
  if (restart) {
    task.phase = 'code'
    task.fraction = 0
  }
  const events = [event(task, action.now, editing ? 'edit' : 'queue', true)]
  if (restart) events.push(event(task, action.now))
  const tasks = editing ? state.tasks.map(t => t === existing ? task : t) : [...state.tasks, task]
  return dispatchQueue({
    ...state, tasks, nextTaskId: state.nextTaskId + (editing ? 0 : 1),
    events: appendEvents(state.events, events),
  }, action)
}

function queueOrder(a, b) {
  if (!!a.custom !== !!b.custom) return a.custom ? -1 : 1
  return priorityOrder[a.priority] - priorityOrder[b.priority] || a.id - b.id
}

function dispatchQueue(state, action) {
  const demo = state.workspace?.demo ?? true
  const queue = state.tasks.filter(t => t.phase === 'queue').sort(queueOrder)
  const assigned = state.tasks.filter(t => t.phase !== 'queue')
  const busy = new Set(assigned.filter(t => t.phase !== 'done').map(t => t.agent))
  const claims = []
  let nextTaskId = state.nextTaskId
  const generate = () => example(makeTask(nextTaskId++), state)
  if (!state.paused) {
    for (const agent of state.crew) {
      if (!agent.enabled || agent.archived || busy.has(agent.id)) continue
      const index = queue.findIndex(t => t.id !== action.editingTask)
      if (index < 0 && !demo) break
      const next = index < 0 ? generate() : queue.splice(index, 1)[0]
      const model = next.custom && !next.useAgentModel ? next.model : modelSnapshot(state, agent.modelId)
      claims.push({ ...next, model, agent: agent.id, phase: 'claim', fraction: 0 })
    }
  }
  if (demo) {
    while (queue.length < queueSize) queue.push(generate())
  }
  if (!claims.length && nextTaskId === state.nextTaskId && action.type !== 'create' && action.type !== 'edit') {
    return state
  }
  return {
    ...state, nextTaskId, tasks: [...claims, ...assigned, ...queue],
    events: appendEvents(state.events, claims.map(task => event(task, action.now))),
  }
}

function advance(state, action) {
  const ticking = action.type === 'tick'
  const { now } = action
  const queue = state.tasks.filter(t => t.phase === 'queue')
  const shipped = state.tasks.filter(t => t.phase === 'done')
  const totals = [...state.totals]
  const active = []
  const moved = []
  const events = []
  let progressed = false
  for (const task of state.tasks) {
    if (task.phase === 'queue' || task.phase === 'done') continue
    const reviewing = task.phase === 'review'
    const selected = reviewing && (action.type === 'approveAll' || task.id === action.id)
    const held = !state.auto || task.id === action.holdTask || task.agent === action.holdAgent
    if (task.id === action.editingTask || (ticking ? reviewing && held : !selected)) {
      active.push(task)
      continue
    }

    progressed = true
    const elapsed = task.fraction * duration(task) + 500 * state.speed
    if (ticking && elapsed < duration(task)) {
      active.push({ ...task, fraction: elapsed / duration(task) })
      continue
    }

    if (action.type === 'rework') {
      moved.push({ ...task, phase: 'fix', fraction: 0 })
      events.push(event(task, now, 'rework', true))
    } else if (reviewing) {
      const done = { ...task, phase: 'done', fraction: 1, finished: now }
      shipped.unshift(done)
      state = commitDelivery(state, done, !ticking)
      totals[task.agent]++
      events.push(event(done, now, 'done', !ticking))

    } else {
      const phase = flow[flow.indexOf(task.phase) + 1]
      const fraction = (elapsed - duration(task)) / duration(task, phase)
      const next = { ...task, phase, fraction }
      const destination = phases[phase].lane === phases[task.phase].lane ? active : moved
      destination.push(next)
      events.push(event(next, now))
    }
  }
  if (!progressed) return ticking && queue.length ? dispatchQueue(state, action) : state
  let examples = 0
  const history = shipped.filter(t => t.custom || ++examples <= historyLimit)
  const advanced = {
    ...state, totals,
    tasks: [...moved.reverse(), ...active, ...queue, ...history],
    events: appendEvents(state.events, events),
  }
  return active.length + moved.length < state.crew.length ? dispatchQueue(advanced, action) : advanced
}

function manageAgent(state, action) {
  const current = state.crew[action.id]
  if (current?.archived || (action.id != null && !current)) return state
  const id = current?.id ?? state.crew.length
  let agent
  if (action.type === 'removeAgent') {
    if (!current || state.tasks.some(task => task.agent === id && task.phase !== 'done')) return state
    // Keep stable numeric IDs and attribution for completed tasks and activity.
    agent = { ...current, enabled: false, archived: true, prompt: '', modelId: '' }
  } else {
    const name = action.agent.name.trim()
    if (!name || state.crew.some(a => !a.archived && a.id !== id && a.name.toLowerCase() === name.toLowerCase())) return state
    agent = { ...action.agent, id, name }
  }
  const crew = [...state.crew]
  crew[id] = agent
  const next = { ...state, crew, totals: current ? state.totals : [...state.totals, 0] }
  return agent.enabled ? dispatchQueue(next, action) : next
}

export function factoryReducer(state, action) {
  switch (action.type) {
    case 'saveAgent':
    case 'removeAgent': return manageAgent(state, action)
    case 'pause': return state.paused
      ? dispatchQueue({ ...state, paused: false }, { ...action, now: action.now ?? Date.now() })
      : { ...state, paused: true }
    case 'speed': return [1, 2, 4].includes(action.speed) ? { ...state, speed: action.speed } : state
    case 'auto': return { ...state, auto: !state.auto }
    case 'create':
    case 'edit': return saveTask(state, action)
    case 'tick': return state.paused ? state : advance(state, action)
    case 'approve':
    case 'approveAll':
    case 'rework': return advance(state, action)
    case 'removeTask': return { ...state, tasks: state.tasks.filter(t => t.id !== action.id) }
    case 'clearTasks': return { ...state, tasks: state.tasks.filter(t => ['claim', 'code', 'test', 'accept'].includes(t.phase)) }
    default: return state
  }
}
