import { useEffect, useReducer, useState } from 'react'
import { factoryReducer, initFactory } from './engine'
import { crew, sources } from './factory'

const prefix = 'openbot.workspace.v1.'
const activeKey = 'openbot.activeWorkspace'

function blank(workspace, sources, models) {
  return {
    workspace, sources, models, crew, defaultModelId: models[0].id,
    tasks: [], totals: crew.map(() => 0), events: [], paused: false,
    speed: 1, auto: false, nextTaskId: 1,
  }
}

function normalize(space) {
  const roster = Array.isArray(space.crew) && space.crew.length ? space.crew : crew
  const totals = Array.isArray(space.totals) ? space.totals.slice(0, roster.length) : []
  const tasks = (Array.isArray(space.tasks) ? space.tasks : []).map(task => (
    Array.isArray(task.attachments) ? task : { ...task, attachments: [] }
  ))
  return { ...space, crew: roster, tasks, totals: totals.concat(Array(Math.max(0, roster.length - totals.length)).fill(0)) }
}

function load(models) {
  const spaces = {}
  let selected
  try {
    selected = localStorage.getItem(activeKey)
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue
      const data = JSON.parse(localStorage.getItem(key))
      if (data?.workspace?.id && data.models?.length && Array.isArray(data.tasks)) {
        spaces[data.workspace.id] = normalize({ crew, ...data })
      }
    }
  } catch {
    return { ...withDemo(spaces, selected, models), unreadable: true }
  }
  return withDemo(spaces, selected, models)
}

function withDemo(spaces, selected, models) {
  if (!spaces.demo) {
    const base = blank({ id: 'demo', name: 'OpenBOT', demo: true, description: '' }, sources, models)
    spaces.demo = { ...base, ...initFactory(Date.now(), base) }
  }
  return { spaces, selected: Object.hasOwn(spaces, selected) ? selected : 'demo', models }
}

function reduceSpace(state, action) {
  switch (action.type) {
    case 'saveRepo':
      return { ...state, repos: { ...state.repos, [action.project]: action.repo } }
    case 'configure':
      return { ...state, workspace: action.workspace, sources: action.sources }
    case 'saveModel': {
      const model = action.model
      const models = state.models.some(item => item.id === model.id)
        ? state.models.map(item => item.id === model.id ? model : item)
        : [...state.models, model]
      return { ...state, models, defaultModelId: action.makeDefault ? model.id : state.defaultModelId }
    }
    case 'defaultModel':
      return state.models.some(m => m.id === action.id) ? { ...state, defaultModelId: action.id } : state
    case 'removeModel':
      return action.id === state.defaultModelId ? state : {
        ...state, models: state.models.filter(m => m.id !== action.id),
        crew: state.crew.map(a => a.modelId === action.id ? { ...a, modelId: '' } : a),
      }
    default:
      return factoryReducer(state, action)
  }
}

function reducer(store, action) {
  const { selected, spaces } = store
  if (action.type === 'sync') {
    const space = normalize({ crew, ...action.space })
    return { ...store, spaces: { ...spaces, [space.workspace.id]: space } }
  }
  if (action.type === 'switch') return { ...store, selected: action.id }
  if (action.type === 'addWorkspace') {
    const added = blank(action.workspace, action.sources, store.models)
    return { ...store, selected: action.workspace.id, spaces: { ...spaces, [action.workspace.id]: added } }
  }
  const next = reduceSpace(spaces[selected], action)
  if (next === spaces[selected]) return store
  return { ...store, spaces: { ...spaces, [selected]: next } }
}

export function useWorkspaces(models) {
  const [store, dispatch] = useReducer(reducer, models, load)
  const state = store.spaces[store.selected]
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    function receive(event) {
      if (!event.key?.startsWith(prefix) || !event.newValue) return
      try {
        if (localStorage.getItem(event.key) !== event.newValue) return
        const space = JSON.parse(event.newValue)
        if (space?.workspace?.id && Array.isArray(space.tasks) && space.models?.length) {
          dispatch({ type: 'sync', space: normalize({ crew, ...space }) })
        }
      } catch {
        setFailed(true)
      }
    }
    window.addEventListener('storage', receive)
    return () => window.removeEventListener('storage', receive)
  }, [])
  useEffect(() => {
    try { localStorage.setItem(activeKey, store.selected) } catch { setFailed(true) }
  }, [store.selected])
  useEffect(() => {
    if (store.unreadable) return
    try {
      localStorage.setItem(prefix + store.selected, JSON.stringify(state))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [store.selected, state, store.unreadable])
  return { state, dispatch, spaces: Object.values(store.spaces), failed: failed || store.unreadable }
}
