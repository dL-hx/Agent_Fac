import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Power, ShieldCheck, Video, Wrench } from 'lucide-react'
import { AgentCollabVideo } from '../components/AgentCollabVideo'
import { PageHeader } from '../components/PageHeader'
import { apiFetch } from '../lib/api'

const DEFAULT_CREW = [
  { agent_key: 'atlas', name: 'Atlas', role: 'Lead', capability: '\u62c6\u89e3\u9700\u6c42\u3001\u5206\u914d\u4efb\u52a1', tasks: '0401,0436', status: 'online' },
  { agent_key: 'scout', name: 'Scout', role: 'Builder', capability: '\u8bfb\u53d6\u4ee3\u7801\u3001\u5b9a\u4f4d\u95ee\u9898', tasks: '0408', status: 'online' },
  { agent_key: 'katsu', name: 'Katsu', role: 'App tester', capability: '\u6d4f\u89c8\u5668\u56de\u5f52\u3001\u5f55\u5236\u8bc1\u636e', tasks: '0401', status: 'online' },
  { agent_key: 'pulse', name: 'Pulse', role: 'Reviewer', capability: '\u8fb9\u754c\u5ba1\u67e5\u3001\u5ba1\u6279\u5efa\u8bae', tasks: '0436', status: 'online' },
  { agent_key: 'recorder', name: 'Recorder', role: 'Recorder', capability: '\u4fdd\u5b58\u9a8c\u8bc1\u89c6\u9891\u3001\u5f52\u6863', tasks: '0429', status: 'online' },
]

const DEMO_INTERVAL = 1350
const RECORD_SECONDS = 12
const VIDEO_WIDTH = 1280
const VIDEO_HEIGHT = 720
const DEMO_STAGES = [
  { label: '\u9886\u53d6\u4efb\u52a1', detail: '\u7eff\u8272 · \u81ea\u52a8\u5206\u53d1', color: '#45d483' },
  { label: '\u5199\u4ee3\u7801', detail: '\u9ec4\u8272 · \u5b9e\u73b0\u529f\u80fd', color: '#f2bd58' },
  { label: '\u4fee Bug', detail: '\u84dd\u8272 · \u5b9a\u4f4d\u95ee\u9898', color: '#50a7f4' },
  { label: '\u8dd1\u6d4b\u8bd5', detail: '\u7d2b\u8272 · \u6d4f\u89c8\u5668\u56de\u5f52', color: '#a878ff' },
  { label: '\u7b49\u5f85\u5ba1\u6838', detail: '\u767d\u8272 · \u8bc1\u636e\u5f52\u6863', color: '#e9edf2' },
]

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function drawDemoFrame(ctx, width, height, progress) {
  const scale = Math.min(width / VIDEO_WIDTH, height / VIDEO_HEIGHT)
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.scale(scale, scale)
  const w = VIDEO_WIDTH
  const h = VIDEO_HEIGHT
  ctx.fillStyle = '#080c11'
  ctx.fillRect(0, 0, w, h)
  const glow = ctx.createRadialGradient(w * .5, h * .42, 20, w * .5, h * .42, 480)
  glow.addColorStop(0, '#172b35')
  glow.addColorStop(1, '#080c11')
  ctx.fillStyle = glow
  ctx.fillRect(0, 90, w, h - 90)

  ctx.fillStyle = '#8998a5'
  ctx.font = '600 14px Fira Code, Arial, sans-serif'
  ctx.fillText('AI \u5458\u5de5 / SOFTWARE FACTORY', 52, 38)
  ctx.fillStyle = '#f1f5f7'
  ctx.font = '700 34px Fira Code, Arial, sans-serif'
  ctx.fillText('16 AGENTS', 52, 78)
  ctx.fillStyle = '#8296a4'
  ctx.font = '14px Fira Code, Arial, sans-serif'
  ctx.fillText('\u5f69\u8272\u5c0f\u7cbe\u7075\u5e76\u884c\u534f\u4f5c\uff0c12 \u79d2\u5faa\u73af', 300, 77)
  ctx.fillStyle = '#6ee39b'
  ctx.beginPath(); ctx.arc(w - 190, 34, 4, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#8ea39b'
  ctx.font = '11px Fira Code, Arial, sans-serif'
  ctx.fillText('LIVE LOOP', w - 175, 38)

  roundedRect(ctx, 38, 105, w - 76, 548, 14)
  ctx.fillStyle = '#0d141b'; ctx.fill()
  ctx.strokeStyle = '#293741'; ctx.lineWidth = 1; ctx.stroke()
  ctx.save(); roundedRect(ctx, 39, 106, w - 78, 546, 13); ctx.clip()
  ctx.strokeStyle = 'rgba(91, 125, 139, .14)'; ctx.lineWidth = 1
  for (let x = 75; x < w - 40; x += 34) { ctx.beginPath(); ctx.moveTo(x, 106); ctx.lineTo(x, 652); ctx.stroke() }
  for (let y = 140; y < 652; y += 34) { ctx.beginPath(); ctx.moveTo(39, y); ctx.lineTo(w - 39, y); ctx.stroke() }
  ctx.restore()

  const stageXs = [150, 390, 630, 870, 1110]
  const stageY = 335
  ctx.strokeStyle = '#3c5361'; ctx.lineWidth = 2; ctx.setLineDash([5, 8]); ctx.beginPath()
  stageXs.forEach((x, index) => index === 0 ? ctx.moveTo(x, stageY) : ctx.lineTo(x, stageY)); ctx.stroke(); ctx.setLineDash([])

  DEMO_STAGES.forEach((stage, index) => {
    const x = stageXs[index]
    ctx.fillStyle = '#101a21'; ctx.strokeStyle = stage.color; ctx.lineWidth = 1
    ctx.beginPath(); ctx.arc(x, stageY, 27, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    ctx.fillStyle = stage.color; ctx.beginPath(); ctx.arc(x, stageY, 6, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#e1e9ed'; ctx.font = '600 12px Fira Code, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(stage.label, x, stageY + 53)
    ctx.fillStyle = '#71838f'; ctx.font = '10px Fira Code, Arial, sans-serif'; ctx.fillText(stage.detail, x, stageY + 71)
  })

  for (let index = 0; index < 16; index += 1) {
    const phase = (progress * 5 + index / 16) % 5
    const stageIndex = Math.floor(phase)
    const local = phase - stageIndex
    const from = stageXs[stageIndex]
    const to = stageXs[(stageIndex + 1) % stageXs.length]
    const x = from + (to - from) * local
    const y = stageY - 62 + (index % 4) * 42
    const color = DEMO_STAGES[stageIndex].color
    ctx.shadowColor = color; ctx.shadowBlur = 14; roundedRect(ctx, x - 13, y - 13, 26, 26, 7); ctx.fillStyle = color; ctx.fill(); ctx.shadowBlur = 0
    ctx.fillStyle = '#081016'; ctx.font = '700 8px Fira Code, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`A${String(index + 1).padStart(2, '0')}`, x, y + 3)
    if (stageIndex === 4) { ctx.strokeStyle = '#0b1418'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x - 1, y + 4); ctx.lineTo(x + 6, y - 5); ctx.stroke() }
  }

  ctx.textAlign = 'left'; ctx.fillStyle = '#6c7f8b'; ctx.font = '11px Fira Code, Arial, sans-serif'
  ctx.fillText('\u4efb\u52a1\u5206\u53d1', 74, 604); ctx.fillText('\u5e76\u884c\u6267\u884c', 364, 604); ctx.fillText('\u81ea\u52a8\u9a8c\u8bc1', 650, 604); ctx.fillText('\u7ed3\u679c\u5f52\u6863', 945, 604)
  ctx.fillStyle = '#9aabb5'; ctx.textAlign = 'right'; ctx.fillText(`${Math.round(progress * RECORD_SECONDS)}s / ${RECORD_SECONDS}s`, w - 70, 628)
  ctx.restore()
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function CrewPage({ tr, workerStatus }) {
  const [crew, setCrew] = useState(DEFAULT_CREW)
  const [error, setError] = useState('')
  const [demoPlaying, setDemoPlaying] = useState(true)
  const [demoKey, setDemoKey] = useState(0)
  const [activeAgent, setActiveAgent] = useState(0)
  const [recording, setRecording] = useState(false)
  const [recordError, setRecordError] = useState('')
  const recordTimer = useRef(null)

  useEffect(() => {
    let active = true
    apiFetch('/api/crew').then(value => {
      if (!active || !Array.isArray(value) || value.length === 0) return
      setCrew(value)
    }).catch(reason => active && setError(reason.message))
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!demoPlaying || crew.length === 0) return undefined
    const timer = window.setInterval(() => setActiveAgent(index => (index + 1) % crew.length), DEMO_INTERVAL)
    return () => window.clearInterval(timer)
  }, [demoPlaying, crew.length])

  useEffect(() => () => { if (recordTimer.current) window.clearTimeout(recordTimer.current) }, [])

  function replayDemo() { setActiveAgent(0); setDemoKey(key => key + 1); setDemoPlaying(true) }

  function downloadDemoVideo() {
    setRecordError('')
    if (typeof MediaRecorder === 'undefined') {
      setRecordError(tr('\u5f53\u524d\u6d4f\u89c8\u5668\u4e0d\u652f\u6301\u89c6\u9891\u5f55\u5236\uff0c\u8bf7\u4f7f\u7528 Chrome \u6216 Edge\u3002', 'Video recording is not supported in this browser.')); return
    }
    const canvas = document.createElement('canvas'); canvas.width = VIDEO_WIDTH; canvas.height = VIDEO_HEIGHT
    const context = canvas.getContext('2d')
    if (!context || typeof canvas.captureStream !== 'function') { setRecordError(tr('\u65e0\u6cd5\u521b\u5efa\u6f14\u793a\u89c6\u9891\u3002', 'Unable to create the demo video.')); return }
    const supportedTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
    const mimeType = supportedTypes.find(type => !MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(type))
    const stream = canvas.captureStream(30)
    let recorder
    try { recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream) } catch (reason) {
      stream.getTracks().forEach(track => track.stop()); setRecordError(tr('\u89c6\u9891\u7f16\u7801\u5668\u4e0d\u53ef\u7528\u3002', 'The video encoder is unavailable.')); return
    }
    const chunks = []; const started = performance.now(); setRecording(true); setDemoPlaying(true)
    recorder.ondataavailable = event => event.data.size && chunks.push(event.data)
    recorder.onerror = () => { setRecording(false); setRecordError(tr('\u89c6\u9891\u5f55\u5236\u5931\u8d25\u3002', 'Video recording failed.')) }
    recorder.onstop = () => { stream.getTracks().forEach(track => track.stop()); setRecording(false); if (chunks.length) saveBlob(new Blob(chunks, { type: mimeType || 'video/webm' }), 'ai-crew-collaboration-12s.webm') }
    const draw = now => {
      const elapsed = Math.min(RECORD_SECONDS * 1000, now - started); drawDemoFrame(context, VIDEO_WIDTH, VIDEO_HEIGHT, elapsed / (RECORD_SECONDS * 1000))
      if (elapsed < RECORD_SECONDS * 1000 && recorder.state === 'recording') requestAnimationFrame(draw)
      else if (recorder.state === 'recording') recorder.stop()
    }
    recorder.start(); requestAnimationFrame(draw)
    recordTimer.current = window.setTimeout(() => recorder.state === 'recording' && recorder.stop(), (RECORD_SECONDS + 1) * 1000)
  }

  return <section className="page-view">
    <PageHeader eyebrow={tr('AI \u5458\u5de5', 'CREW')} title={tr('AI \u5458\u5de5', 'Crew')} description={tr('\u6bcf\u4e2a Agent \u90fd\u6709\u660e\u786e\u89d2\u8272\u548c\u6267\u884c\u80fd\u529b\u3002', 'Every agent has a clear role and capability.')} />
    <div className="page-panel crew-demo-toolbar">
      <div><strong>{tr('\u6f14\u793a\u89c6\u9891', 'Demo video')}</strong><span>{tr('\u53c2\u8003 12 \u79d2\u534f\u4f5c\u5faa\u73af\uff0c16 \u4e2a Agent \u5e76\u884c\u5de5\u4f5c\u3002', 'A 12-second collaboration loop with 16 agents working in parallel.')}</span></div>
      <div className="crew-demo-actions">
        <button className="demo-button" aria-pressed={demoPlaying} onClick={() => setDemoPlaying(value => !value)}>{demoPlaying ? <Pause size={14} /> : <Play size={14} />}{demoPlaying ? tr('\u6682\u505c\u6f14\u793a', 'Pause demo') : tr('\u64ad\u653e\u6f14\u793a', 'Play demo')}</button>
        <button className="demo-button" aria-label={tr('\u91cd\u64ad\u534f\u4f5c\u6f14\u793a', 'Replay collaboration demo')} onClick={replayDemo}><Play size={14} />{tr('\u91cd\u64ad', 'Replay')}</button>
        <button className="demo-button primary" aria-label={tr('\u4e0b\u8f7d 12 \u79d2 WebM \u89c6\u9891', 'Download 12 second WebM video')} onClick={downloadDemoVideo} disabled={recording}><Video size={14} />{recording ? tr('\u5f55\u5236\u4e2d\u2026', 'Recording…') : tr('\u4e0b\u8f7d WebM', 'Download WebM')}</button>
      </div>
    </div>
    <AgentCollabVideo playing={demoPlaying} replayKey={demoKey} />
    <div className="page-panel page-status">{error || recordError || (workerStatus?.enabled ? tr('\u672c\u5730 Worker \u5df2\u542f\u7528', 'Local worker enabled') : tr('\u672c\u5730 Worker \u672a\u542f\u7528', 'Local worker disabled'))}</div>
    <div className="crew-page-grid">{crew.map((agent, index) => {
      const online = agent.status === 'online' || workerStatus?.enabled
      return <article className={`crew-page-card ${demoPlaying && index === activeAgent ? 'demo-active' : ''}`} key={agent.agent_key}>
        <div className="crew-card-head"><span className="crew-avatar-large">{agent.name.slice(0, 1)}</span><div><strong>{agent.name}</strong><span>{agent.role}</span></div><span className="offline-badge"><Power size={11} />{online ? tr('\u5728\u7ebf', 'online') : tr('\u79bb\u7ebf', 'offline')}</span></div>
        <div className="crew-capability"><Wrench size={14} />{agent.capability}</div>
        <div className="crew-task-line"><ShieldCheck size={13} />{tr('\u8d1f\u8d23\u4efb\u52a1', 'Tasks')}: {agent.tasks || tr('\u6682\u65e0', 'none')}</div>
      </article>
    })}</div>
    {!error && !crew.length && <div className="empty-state">{tr('\u6682\u65e0\u667a\u80fd\u4f53', 'No agents')}</div>}
  </section>
}
