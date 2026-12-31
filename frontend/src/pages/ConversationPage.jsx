import { useMemo, useState } from 'react'
import { Archive, Check, ChevronRight, CircleDot, Send, ShieldCheck, UserRound } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import '../conversation.css'

const starterMessages = [
  { id: 'm1', role: 'Atlas', tone: 'agent', text: '我已完成需求拆解，正在把任务分配给 Builder 和 App tester。', time: '刚刚' },
  { id: 'm2', role: 'Scout', tone: 'agent', text: '工作区已连接。我会先实现功能，再运行前端测试并返回验证证据。', time: '1 分钟前' },
  { id: 'm3', role: 'Gatekeeper', tone: 'approval', text: '任务已完成测试，等待你确认是否进入发布流程。', time: '2 分钟前' },
]

export function ConversationPage({ state, tr, onReview, onAdvanceTask, onWorkspaceTask }) {
  const tasks = useMemo(() => (state?.lanes || []).flatMap(lane => (lane.cards || []).map((card, index) => ({ lane: lane.name, title: card[0], role: card[1] || 'Builder', taskKey: card[3] || `${lane.name}-${index}` }))), [state])
  const [selectedKey, setSelectedKey] = useState(tasks[0]?.taskKey || '')
  const [messages, setMessages] = useState(starterMessages)
  const [draft, setDraft] = useState('')
  const selected = tasks.find(task => task.taskKey === selectedKey) || tasks[0]

  function sendMessage() {
    const text = draft.trim()
    if (!text) return
    setMessages(items => [...items, { id: `m-${Date.now()}`, role: '你', tone: 'operator', text, time: '刚刚' }])
    setDraft('')
  }

  return <section className="page-view conversation-page">
    <PageHeader eyebrow={tr('对话工作区', 'CONVERSATION WORKSPACE')} title={tr('和 Agent 一起完成任务', 'Work with agents on a task')} description={tr('任务进度、确认请求和执行证据都集中在同一个本地工作区。', 'Keep progress, approval requests, and execution evidence in one local workspace.')} />
    <div className="conversation-layout">
      <aside className="conversation-list page-panel">
        <div className="conversation-list-head"><strong>{tr('任务对话', 'Task conversations')}</strong><span>{tasks.length}</span></div>
        {tasks.length ? tasks.map(task => <button key={task.taskKey} className={selected?.taskKey === task.taskKey ? 'active' : ''} onClick={() => setSelectedKey(task.taskKey)}><span className="conversation-dot" /><span><strong>{task.title}</strong><small>{task.role} · #{task.taskKey}</small></span><ChevronRight size={13} /></button>) : <div className="conversation-empty">{tr('还没有任务对话', 'No task conversations yet')}</div>}
      </aside>
      <div className="conversation-main page-panel">
        <header className="conversation-head"><div><span className="conversation-kicker">TASK #{selected?.taskKey || '—'}</span><h2>{selected?.title || tr('选择一个任务', 'Select a task')}</h2><p><CircleDot size={12} />{selected?.lane || tr('等待任务', 'Waiting')}</p></div><button className="icon-button" aria-label={tr('归档当前对话', 'Archive conversation')} title={tr('归档当前对话', 'Archive conversation')}><Archive size={15} /></button></header>
        <div className="conversation-messages">{messages.map(message => <article className={`conversation-message ${message.tone}`} key={message.id}><span className="conversation-avatar">{message.tone === 'operator' ? <UserRound size={14} /> : message.role.slice(0, 1)}</span><div><div className="conversation-message-meta"><strong>{message.role}</strong><time>{message.time}</time></div><p>{message.text}</p>{message.tone === 'approval' && <div className="conversation-approval"><ShieldCheck size={14} /><span>{tr('需要你的确认', 'Your approval is needed')}</span><button onClick={() => selected && onReview?.(selected.taskKey)}>{tr('审核结果', 'Review')}</button><button onClick={() => selected && onAdvanceTask?.(selected.taskKey, selected.lane, 'normal')}><Check size={13} />{tr('批准发布', 'Approve')}</button></div>}</div></article>)}</div>
        <div className="conversation-composer"><textarea aria-label={tr('发送消息给 Agent', 'Send a message to the agent')} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') sendMessage() }} placeholder={tr('向 Agent 描述下一步，或询问当前执行结果…', 'Tell the agent what to do next…')} /><div><span>{tr('Ctrl/⌘ + Enter 发送', 'Ctrl/⌘ + Enter to send')}</span><button className="primary-button" onClick={sendMessage}><Send size={14} />{tr('发送', 'Send')}</button></div></div>
      </div>
      <aside className="conversation-context page-panel"><div className="conversation-context-head"><span>{tr('任务上下文', 'Task context')}</span><span className="status-chip green">{selected?.lane || '—'}</span></div><div className="context-block"><small>{tr('负责人', 'Owner')}</small><strong>{selected?.role || '—'}</strong></div><div className="context-block"><small>{tr('执行动作', 'Actions')}</small><button onClick={() => selected && onWorkspaceTask?.(selected.taskKey)}>{tr('运行工作区测试', 'Run workspace tests')}</button><button onClick={() => selected && onReview?.(selected.taskKey)}>{tr('请求 AI 审核', 'Request AI review')}</button></div><div className="context-block"><small>{tr('闭环说明', 'Loop')}</small><p>{tr('生产 → 测试 → 证据 → 审批 → GitHub 发布', 'Build → test → proof → approval → GitHub release')}</p></div></aside>
    </div>
  </section>
}
