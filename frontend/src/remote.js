import { useEffect, useState, useRef } from 'react'
import { lostFlowImages, flowImageExpectations, withDetailPayload } from './taskDetails.js'

const base = '/api/v1/workspaces'
// The live server persists task images and hands them on at every flow step
// (phase 2 shipped): a task that comes back without its attachments is now a
// real integration error and gets surfaced as a warning.
const expectImagesOnFlow = true

export function useRemote() {
  const [spaces, setSpaces] = useState([])
  const [selected, select] = useState(localStorage.getItem('crew.space') || 'main')
  const [offline, setOffline] = useState(true)
  const [error, setError] = useState('')
  const request = useRef(0)
  const state = spaces.find(s => s.workspace.id === selected) || spaces[0]
  async function refresh() {
    const seq = ++request.current
    try {
      const res = await fetch(base,{signal:AbortSignal.timeout(6000)})
      if (!res.ok) throw Error()
      const list = await res.json()
      if(seq===request.current) {
        setSpaces(list)
        setOffline(false)
      }
      return list
    } catch {
      if(seq===request.current) setOffline(true)
      return null
    }
  }
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 12000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!state) return
    const stream = new EventSource(base+'/'+state.workspace.id+'/events/stream?after='+state.cursor)
    stream.onmessage = refresh
    stream.onerror = () => setOffline(true)
    stream.onopen = refresh
    return () => stream.close()
  }, [state?.workspace.id])
  async function dispatch(action) {
    if(action.type==='switch'){
      select(action.id)
      localStorage.setItem('crew.space',action.id)
      return
    }
    if(offline) {
      setError('服务未连接，操作未保存')
      return false
    }
    setError('')
    const task = state.tasks.find(t => t.id === action.id)
    const data = withDetailPayload({ paused: state.paused, auto: state.auto, version: task?.version, ...action }, action)
    // Task details travel with the task: full text, image metadata and the image
    // bytes (data URLs) so the server can persist and hand them on at every stage.
    if (action.type === 'approveAll') {
      data.items = state.tasks.filter(t => t.phase === 'review').map(({ id, version }) => ({ id, version }))
    }
    const moving = flowImageExpectations(state.tasks, action)
    try {
      const key=crypto.randomUUID()
      const send=()=>fetch(base+'/'+state.workspace.id+'/commands',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},
        body:JSON.stringify(data),signal:AbortSignal.timeout(8000)})
      const res=await send().catch(send)
      const result=await res.json()
      if(!res.ok) throw Error(result.detail || '保存失败')
      if(result.conflicts?.length) setError('以下任务已变化，未批准：'+result.conflicts.join('、'))
      const list=await refresh()
      if(action.type==='addWorkspace'){
        select(result.space)
        localStorage.setItem('crew.space',result.space)
      }
      // If a task that had images comes back from a flow step without them,
      // the image hand-off broke somewhere — never let them vanish silently.
      if (moving.length && list) {
        const space = list.find(s => s.workspace.id === state.workspace.id)
        const lost = lostFlowImages(moving, space?.tasks ?? [], expectImagesOnFlow)
        if (lost.length) setError('图片未能随任务流转保存，请确认后端已支持图片字段（任务 #' + lost.join('、#') + '）')
      }
      return result
    } catch(e) {
      setError(e.message || '请求失败')
      await refresh()
      return false
    }
  }
  return {state,spaces,dispatch,offline,error,refresh}
}
