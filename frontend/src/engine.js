import { categories, createFactory, makeTask, phases, sources } from './factory.js'

const flow = ['claim', 'code', 'fix', 'test', 'review', 'done']
const durations = { claim: 3200, code: 8200, fix: 4400, test: 5000, review: 9200 }
const queueSize = 8
const historyLimit = 80
const eventLimit = 160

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

export function initFactory(now = Date.now()) {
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
    tasks, totals, events: appendEvents([], history.sort((a, b) => a.at - b.at)),
    paused: false, speed: 1, auto: true,
    nextTaskId: Math.max(...tasks.map(task => task.id)) + 1,
  }
}

function createTask(state, action) {
  const title = action.title?.trim()
  if (!title) return state
  const id = state.nextTaskId
  const task = {
    ...makeTask(id), title,
    source: sources.includes(action.source) ? action.source : sources[0],
    category: Object.hasOwn(categories, action.category) ? action.category : 'Feature',
  }
  return {
    ...state, nextTaskId: id + 1, tasks: [task, ...state.tasks],
    events: appendEvents(state.events, [event(task, action.now, 'queue', true)]),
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
  let nextTaskId = state.nextTaskId
  for (const task of state.tasks) {
    if (task.phase === 'queue' || task.phase === 'done') continue
    const reviewing = task.phase === 'review'
    const selected = reviewing && (action.type === 'approveAll' || task.id === action.id)
    const held = !state.auto || task.id === action.holdTask || task.agent === action.holdAgent
    if (ticking ? reviewing && held : !selected) {
      active.push(task)
      continue
    }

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
      totals[task.agent]++
      events.push(event(done, now, 'done', !ticking))

      // Transfer the free worker in the same update as the shipment.
      const next = queue.shift() ?? makeTask(nextTaskId++)
      const claimed = { ...next, agent: task.agent, phase: 'claim' }
      moved.push(claimed)
      events.push(event(claimed, now))
    } else {
      const phase = flow[flow.indexOf(task.phase) + 1]
      const fraction = (elapsed - duration(task)) / duration(task, phase)
      const next = { ...task, phase, fraction }
      const destination = phases[phase].lane === phases[task.phase].lane ? active : moved
      destination.push(next)
      events.push(event(next, now))
    }
  }
  if (!events.length && !ticking) return state
  while (queue.length < queueSize) queue.push(makeTask(nextTaskId++))
  return {
    ...state, nextTaskId, totals,
    tasks: [...moved.reverse(), ...active, ...queue, ...shipped.slice(0, historyLimit)],
    events: appendEvents(state.events, events),
  }
}

export function factoryReducer(state, action) {
  switch (action.type) {
    case 'pause': return { ...state, paused: !state.paused }
    case 'speed': return [1, 2, 4].includes(action.speed) ? { ...state, speed: action.speed } : state
    case 'auto': return { ...state, auto: !state.auto }
    case 'create': return createTask(state, action)
    case 'tick': return state.paused ? state : advance(state, action)
    case 'approve':
    case 'approveAll':
    case 'rework': return advance(state, action)
    default: return state
  }
}
