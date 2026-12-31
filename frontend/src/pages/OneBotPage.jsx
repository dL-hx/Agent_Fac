import { useMemo, useState } from 'react'
import { Activity, Bot, Check, CircleStop, ExternalLink, MoreHorizontal, Pause, Play, Plus, RefreshCw, Settings2, Terminal } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import '../onebot.css'

const INITIAL_BOTS = [
  { id: 'onebot-main', name: 'OneBot 主实例', protocol: 'OneBot 11', account: '10001', platform: 'QQ', status: 'online', port: '5700', latency: '42 ms', color: '#9b8cff' },
  { id: 'onebot-dev', name: '开发测试机器人', protocol: 'OneBot 11', account: '10002', platform: 'QQ', status: 'online', port: '5701', latency: '68 ms', color: '#35c98c' },
  { id: 'onebot-sandbox', name: '沙盒机器人', protocol: 'OneBot 12', account: 'sandbox', platform: 'WebSocket', status: 'paused', port: '6700', latency: '--', color: '#eeb654' },
]

const EVENTS = [
  ['14:32:08', '收到群消息', '群聊 · OpenBOT 开发组', 'event-purple'],
  ['14:31:54', '调用 API', 'get_group_member_info · 200', 'event-green'],
  ['14:31:22', '发送消息', 'OneBot 主实例 · 2 秒前', 'event-blue'],
  ['14:30:49', '连接恢复', '开发测试机器人 · WebSocket', 'event-amber'],
]

export function OneBotPage({ tr }) {
  const [bots, setBots] = useState(INITIAL_BOTS)
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(INITIAL_BOTS[0].id)
  const [notice, setNotice] = useState('')
  const selected = bots.find(bot => bot.id === selectedId) || bots[0]
  const filteredBots = useMemo(() => filter === 'all' ? bots : bots.filter(bot => bot.status === filter), [bots, filter])

  function toggleBot(id) {
    setBots(current => current.map(bot => bot.id === id ? { ...bot, status: bot.status === 'online' ? 'paused' : 'online' } : bot))
    setNotice(tr('实例状态已更新', 'Instance status updated'))
    window.setTimeout(() => setNotice(''), 2200)
  }

  return <section className="page-view onebot-page">
    <PageHeader eyebrow="ONEBOT CONTROL" title={tr('OneBot 面板', 'OneBot panel')} description={tr('管理机器人实例、连接状态与事件流。', 'Manage bot instances, connections, and event streams.')} action={<button className="primary-button" onClick={() => setNotice(tr('新实例向导已准备', 'New instance wizard ready'))}><Plus size={14} />{tr('添加实例', 'Add instance')}</button>} />
    <div className="onebot-summary">
      <div className="onebot-summary-main"><span className="onebot-orb"><Bot size={22} /></span><div><strong>OneBot Runtime</strong><span>{tr('本地网关 · 统一管理', 'Local gateway · unified control')}</span></div><span className="onebot-live"><i />{tr('运行中', 'Running')}</span></div>
      <div className="onebot-summary-stats"><span><b>{bots.length}</b>{tr('实例', 'instances')}</span><span><b>{bots.filter(bot => bot.status === 'online').length}</b>{tr('在线', 'online')}</span><span><b>1.8k</b>{tr('今日事件', 'events today')}</span></div>
      <div className="onebot-summary-actions"><button className="icon-button" aria-label={tr('刷新状态', 'Refresh status')} title={tr('刷新状态', 'Refresh status')} onClick={() => setNotice(tr('状态已刷新', 'Status refreshed'))}><RefreshCw size={15} /></button><button className="icon-button" aria-label={tr('打开设置', 'Open settings')} title={tr('打开设置', 'Open settings')}><Settings2 size={15} /></button></div>
    </div>
    <div className="onebot-toolbar"><div className="onebot-filters"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>{tr('全部', 'All')} <em>{bots.length}</em></button><button className={filter === 'online' ? 'active' : ''} onClick={() => setFilter('online')}>{tr('在线', 'Online')} <em>{bots.filter(bot => bot.status === 'online').length}</em></button><button className={filter === 'paused' ? 'active' : ''} onClick={() => setFilter('paused')}>{tr('已暂停', 'Paused')} <em>{bots.filter(bot => bot.status === 'paused').length}</em></button></div><span className="onebot-toolbar-note"><Activity size={13} />{tr('实时连接监控', 'Live connection monitor')}</span></div>
    <div className="onebot-layout">
      <div className="onebot-bot-grid">{filteredBots.map((bot, index) => <article key={bot.id} className={`onebot-card ${selectedId === bot.id ? 'selected' : ''}`} style={{ '--bot-color': bot.color, '--card-delay': `${index * 80}ms` }} onClick={() => setSelectedId(bot.id)}>
        <div className="onebot-card-top"><span className="bot-status"><i className={bot.status} />{bot.status === 'online' ? tr('在线', 'Online') : tr('已暂停', 'Paused')}</span><button className="card-menu" aria-label={tr(`更多 ${bot.name} 操作`, `More actions for ${bot.name}`)} title={tr('更多操作', 'More actions')} onClick={event => event.stopPropagation()}><MoreHorizontal size={16} /></button></div>
        <div className="bot-identity"><span className="bot-avatar"><Bot size={20} /></span><div><h3>{bot.name}</h3><p>{bot.protocol} <span>·</span> {bot.platform}</p></div></div>
        <div className="bot-account"><span>{tr('账号', 'Account')}</span><strong>{bot.account}</strong></div>
        <div className="bot-metrics"><span><Terminal size={13} /> :{bot.port}</span><span><Activity size={13} /> {bot.latency}</span></div>
        <div className="bot-card-actions"><button className="outline-button" onClick={event => { event.stopPropagation(); toggleBot(bot.id) }}>{bot.status === 'online' ? <Pause size={13} /> : <Play size={13} />}{bot.status === 'online' ? tr('暂停', 'Pause') : tr('启动', 'Start')}</button><button className="outline-button" onClick={event => event.stopPropagation()}><ExternalLink size={13} />{tr('详情', 'Details')}</button></div>
      </article>)}</div>
      <aside className="onebot-detail"><div className="detail-head"><div><span className="detail-kicker">SELECTED INSTANCE</span><h2>{selected.name}</h2><p><i className={selected.status} />{selected.status === 'online' ? tr('连接正常', 'Connection healthy') : tr('等待启动', 'Waiting to start')}</p></div><button className="icon-button" aria-label={tr('更多实例操作', 'More instance actions')} title={tr('更多实例操作', 'More instance actions')}><MoreHorizontal size={16} /></button></div><div className="detail-actions"><button className="primary-button" onClick={() => toggleBot(selected.id)}>{selected.status === 'online' ? <CircleStop size={14} /> : <Play size={14} />}{selected.status === 'online' ? tr('停止实例', 'Stop instance') : tr('启动实例', 'Start instance')}</button><button className="outline-button"><Settings2 size={14} />{tr('配置', 'Configure')}</button></div><div className="detail-section"><span className="detail-label">{tr('连接信息', 'Connection')}</span><div className="detail-row"><span>Protocol</span><strong>{selected.protocol}</strong></div><div className="detail-row"><span>Endpoint</span><strong>127.0.0.1:{selected.port}</strong></div><div className="detail-row"><span>Heartbeat</span><strong className="healthy"><Check size={13} />{tr('正常', 'Healthy')}</strong></div></div><div className="detail-section"><span className="detail-label">{tr('最近事件', 'Recent events')}</span><div className="detail-events">{EVENTS.slice(0, 3).map(([time, title, text, tone]) => <div className="detail-event" key={`${time}-${title}`}><span className={`event-dot ${tone}`} /><div><strong>{title}</strong><small>{text}</small></div><time>{time}</time></div>)}</div></div></aside>
    </div>
    <div className="onebot-events page-panel"><div className="events-head"><div><h2>{tr('事件流', 'Event stream')}</h2><p>{tr('所有实例的最近活动', 'Recent activity from all instances')}</p></div><span className="stream-live"><i />LIVE</span></div><div className="events-table">{EVENTS.map(([time, title, text, tone]) => <div className="stream-row" key={`${time}-${title}`}><span className={`event-dot ${tone}`} /><time>{time}</time><strong>{title}</strong><span>{text}</span><button className="event-open" title={tr('查看事件详情', 'View event details')}><ExternalLink size={13} /></button></div>)}</div></div>
    {notice && <div className="onebot-notice">{notice}</div>}
  </section>
}
