import { ChevronDown, Grid2X2, Settings2, Sparkles } from 'lucide-react'

export function Sidebar({ tr }) {
  return <aside className="sidebar"><div className="brand"><div className="brand-mark"><Sparkles size={15} /></div><span>nightshift</span><small>factory</small></div><div className="workspace-pill"><div className="workspace-avatar">L</div><ChevronDown size={14} /></div><div className="factory-nav selected"><Grid2X2 size={18} /></div><div className="sidebar-bottom"><button className="nav-item"><Settings2 size={17} /></button></div></aside>
}
