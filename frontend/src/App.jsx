import { useState, useEffect } from 'react'
import { LayoutGrid } from 'lucide-react'
import { ThemeSwitch } from './Theme'

function Clock() {
  const [time, setTime] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return <time className="clock">{time.toTimeString().slice(0, 5)}</time>
}

export function App() {
  return (
    <div className="factory">
      <header className="topbar">
        <span className="brand"><img width="29" height="29" src="/bot.svg" alt="" />OpenBOT</span>
        <div className="controls">
          <ThemeSwitch />
          <Clock />
        </div>
      </header>
      <nav className="rail">
        <a className="icon-button current" href="./" aria-current="page" aria-label="Software factory">
          <LayoutGrid size={19} />
        </a>
      </nav>
      <main>
        <div className="board-heading">
          <h1>Software factory</h1>
        </div>
        <div className="workspace">
          <section className="panel"><h2>Crew</h2></section>
          {['Todo', 'Working', 'Ready', 'Shipped'].map(name => (
            <section className="panel" key={name}>
              <h2><i className="dot" data-lane={name} />{name}</h2>
            </section>
          ))}
        </div>
      </main>
    </div>
  )
}
