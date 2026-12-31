import { Bot, CheckCircle2, ChevronDown, FileCode2, Grid2X2, ListChecks, ListTodo, MessagesSquare, Settings2, Sparkles, Video, Radio } from 'lucide-react'
import { cn } from '../lib/cn'

const navItems = [
  ['factory', Grid2X2, '软件工厂', 'Software factory'],
  ['tasks', ListTodo, '任务中心', 'Task center'],
  ['conversation', MessagesSquare, '对话工作区', 'Conversation'],
  ['onebot', Radio, 'OneBot 面板', 'OneBot panel'],
  ['activity', ListChecks, '活动流', 'Activity'],
  ['proofs', Video, '验证证据', 'Proofs'],
  ['repositories', FileCode2, '代码仓库', 'Repositories'],
  ['crew', Bot, 'AI 员工', 'Crew'],
  ['settings', Settings2, '设置', 'Settings'],
]

export function Sidebar({ route, onNavigate, tr }) {
  return <aside className="sidebar"><div className="brand"><div className="brand-mark"><Sparkles size={15} /></div><span>OpenBOT</span><small>factory</small></div><div className="workspace-pill"><div className="workspace-avatar">L</div><ChevronDown size={14} /></div><nav className="side-nav">{navItems.map(([key, Icon, zh, en]) => <button key={key} aria-label={tr(zh, en)} className={cn('nav-item', route === key && 'active')} onClick={() => onNavigate(key)}><Icon size={18} /><span className="nav-tooltip">{tr(zh, en)}</span></button>)}</nav><div className="sidebar-bottom"><div className="connection"><CheckCircle2 size={13} />{tr('服务已连接', 'Service connected')}</div></div></aside>
}
