import { agentColors } from '../data/factory'

export function ComputerCard({ name, index, tr }) {
  return <div className="computer-card"><div className="computer-screen"><div className="screen-bar"><span /><span /><span /></div><div className="screen-lines"><i style={{ width: `${65 + index * 5}%` }} /><i style={{ width: `${44 + index * 8}%` }} /><i style={{ width: `${78 - index * 6}%` }} /><i style={{ width: `${31 + index * 7}%` }} /></div><span className="screen-pill">{index === 3 ? '0 fixed' : index === 2 ? 'ship' : 'working'}</span></div><div className="computer-meta"><span className="agent-avatar mini" style={{ background: Object.values(agentColors)[index] }}>{name.slice(0, 1)}</span><span>{name}</span><small>{index === 3 ? tr('正在保存视频', 'Saving the clip') : index === 2 ? tr('正在复述目标', 'Saying the goal back') : tr('正在写入修复', 'Writing the fix')}</small></div></div>
}
