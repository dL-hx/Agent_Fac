import { agentColors } from '../data/factory'

export function ComputerCard({ name, index, tr, idle }) {
  return <div className="computer-card"><div className="computer-screen"><div className="screen-bar"><span /><span /><span /></div><div className="screen-lines"><i style={{ width: `${65 + index * 5}%` }} /><i style={{ width: `${44 + index * 8}%` }} /><i style={{ width: `${78 - index * 6}%` }} /><i style={{ width: `${31 + index * 7}%` }} /></div><span className="screen-pill idle-pill">{idle ? tr('空闲', 'idle') : 'working'}</span></div><div className="computer-meta"><span className="agent-avatar mini" style={{ background: Object.values(agentColors)[index] }}>{name.slice(0, 1)}</span><span>{name}</span><small>{idle ? tr('等待 worker 连接', 'Waiting for worker') : tr('正在写入修复', 'Writing the fix')}</small></div></div>
}
