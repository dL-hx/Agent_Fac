import { useState, useEffect } from 'react'
import { LayoutGrid, Users, Boxes, Clock3 } from 'lucide-react'
import { ThemeSwitch } from './Theme'
import { SpriteLibrary } from './Sprite'
import { Board, Details } from './Board'
import { createFactory, crew, groupTasks, sources } from './factory'

function Clock() {
  const [time, setTime] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return <time className="clock">{time.toTimeString().slice(0, 5)}</time>
}

export function App() {
  const [state] = useState(createFactory)
  const [view, open] = useState(null)
  const groups = groupTasks(state.tasks)
  const close = () => open(null)
  return (
    <div className="factory">
      <SpriteLibrary />
      <header className="topbar">
        <span className="brand"><img width="29" height="29" src="/bot.svg" alt="" />OpenBOT</span>
        <div className="controls">
          <ThemeSwitch />
          <Clock />
        </div>
      </header>
      <nav className="rail">
        <button className="icon-button current" onClick={close} aria-current="page" aria-label="Software factory">
          <LayoutGrid size={19} />
        </button>
      </nav>
      <main>
        <div className="board-heading">
          <div>
            <h1>Software factory</h1>
            <div className="metadata">
              <span><Users size={14} />{crew.length} agents</span>
              <span><Boxes size={14} />{sources.length} sources</span>
              <span><Clock3 size={14} />On a schedule</span>
            </div>
          </div>
        </div>
        <Board state={state} groups={groups} open={open} />
      </main>
      {view && <Details state={state} view={view} open={open} close={close} />}
    </div>
  )
}
