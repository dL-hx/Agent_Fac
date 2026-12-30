import { useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, Clock3, Video } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { API_BASE, apiFetch } from '../lib/api'

export function ProofsPage({ tr }) {
  const [proofs, setProofs] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    apiFetch('/api/proofs').then(value => active && setProofs(value)).catch(reason => active && setError(reason.message))
    return () => { active = false }
  }, [])
  return <section className="page-view"><PageHeader eyebrow={tr('验证证据', 'PROOFS')} title={tr('验证证据', 'Proofs')} description={tr('每个任务的测试结果和视频证据。', 'Test results and video evidence for every task.')} /><div className="page-panel page-status">{error || `${proofs.length} ${tr('条证据', 'proofs')}`}</div><div className="proof-grid">{proofs.map(proof => <article className="proof-card" key={proof.proof_key}><div className="proof-top"><span className={`proof-status ${proof.status}`}>{proof.status === 'passed' ? <CheckCircle2 size={14} /> : proof.status === 'failed' ? <CircleAlert size={14} /> : <Clock3 size={14} />}{proof.status === 'passed' ? tr('通过', 'passed') : proof.status === 'failed' ? tr('失败', 'failed') : tr('待验证', 'pending')}</span><span>#{proof.task_key}</span></div><h3>{proof.title}</h3><p>{proof.result}</p><div className="proof-footer"><span className="agent-avatar">{proof.agent.slice(0, 1)}</span><span>{proof.agent}</span><button className="proof-open" disabled={!proof.video_url} onClick={() => proof.video_url && window.open(`${API_BASE}/api/proofs/${proof.proof_key}/video`, '_blank', 'noopener,noreferrer')}><Video size={13} />{proof.video_url ? tr('查看证据', 'Open proof') : tr('暂无视频', 'No video')}</button></div></article>)}</div>{!error && !proofs.length && <div className="empty-state">{tr('暂无验证证据', 'No proofs recorded')}</div>}</section>
}
