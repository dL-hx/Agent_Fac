import { useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, Clock3, Video } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export function ProofsPage({ tr }) {
  const [proofs, setProofs] = useState([])
  useEffect(() => { fetch(`${API_BASE}/api/proofs`).then(response => response.ok ? response.json() : []).then(setProofs).catch(() => undefined) }, [])
  return <section className="page-view"><PageHeader eyebrow={tr('验证证据', 'PROOFS')} title={tr('验证证据', 'Proofs')} description={tr('每个任务的测试结果和视频证据。', 'Test results and video evidence for every task.')} /><div className="proof-grid">{proofs.map(proof => <article className="proof-card" key={proof.proof_key}><div className="proof-top"><span className={`proof-status ${proof.status}`}>{proof.status === 'passed' ? <CheckCircle2 size={14} /> : proof.status === 'failed' ? <CircleAlert size={14} /> : <Clock3 size={14} />}{proof.status === 'passed' ? tr('通过', 'passed') : proof.status === 'failed' ? tr('失败', 'failed') : tr('待验证', 'pending')}</span><span>#{proof.task_key}</span></div><h3>{proof.title}</h3><p>{proof.result}</p><div className="proof-footer"><span className="agent-avatar">{proof.agent.slice(0, 1)}</span><span>{proof.agent}</span><button className="proof-open" disabled={!proof.video_url}><Video size={13} />{proof.video_url ? tr('查看视频', 'Open video') : tr('暂无视频', 'No video')}</button></div></article>)}</div></section>
}
