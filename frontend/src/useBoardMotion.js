import { useLayoutEffect, useRef } from 'react'
import './motion.css'

const ease = 'cubic-bezier(.22,.75,.24,1)'

// Only departure and return change the sprite's home. A progress tick or a
// transition between code, fix and test must never restart a jump.
export function useSpriteJumps(rootRef, tasks, paused) {
  const last = useRef(null)
  const working = tasks.filter(task => ['code', 'fix', 'test', 'accept'].includes(task.phase))
    .map(task => task.agent).sort((a, b) => a - b).join(',')
  const flights = useRef(new Map())
  useLayoutEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    function reset() {
      for (const stop of flights.current.values()) stop()
    }
    window.addEventListener('scroll', reset, true)
    window.addEventListener('resize', reset)
    reduced.addEventListener('change', reset)
    return () => {
      reset()
      last.current = null
      window.removeEventListener('scroll', reset, true)
      window.removeEventListener('resize', reset)
      reduced.removeEventListener('change', reset)
    }
  }, [])
  useLayoutEffect(() => {
    const root = rootRef.current
    const before = last.current
    const docks = new Map()
    const skip = paused || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (skip) for (const stop of flights.current.values()) stop()
    for (const slot of root.querySelectorAll('.sprite-slot')) {
      if (slot.childElementCount) docks.set(slot.dataset.dock, slot)
    }
    let delay = 0
    for (const home of root.querySelectorAll('[data-home]')) {
      const id = home.dataset.home
      const dock = docks.get(id)
      const previous = before?.get(id)
      if (skip || !!dock === !!previous) continue
      flights.current.get(id)?.()
      const target = dock || home
      const sprite = target.querySelector('.sprite')
      const start = dock ? home.getBoundingClientRect() : previous
      const end = target.getBoundingClientRect()
      const inside = box => box.top >= 0 && box.bottom <= window.innerHeight
      const visibleArea = dock?.closest('.cards').getBoundingClientRect()
      if (!sprite || !inside(start) || !inside(end) ||
          (visibleArea && (end.top < visibleArea.top || end.bottom > visibleArea.bottom))) continue
      const copy = sprite.cloneNode(true)
      copy.className = 'sprite jumping-sprite'
      target.classList.add('in-flight')
      document.body.append(copy)
      const startX = start.left + start.width / 2
      const startY = start.top + start.height / 2
      const begin = performance.now() + delay
      delay += 65
      let frame
      function stop() {
        cancelAnimationFrame(frame)
        copy.remove()
        target.classList.remove('in-flight')
        flights.current.delete(id)
      }
      // The target card may still be settling into its new row.
      function jump(now) {
        const p = Math.max(0, Math.min(1, (now - begin) / 640))
        if (!target.isConnected || p === 1) {
          stop()
          if (target.isConnected) target.animate?.(
            [{ scale: '1.15 .84' }, { scale: '.95 1.09' }, { scale: '1' }], { duration: 240 })
          return
        }
        const box = target.getBoundingClientRect()
        const arc = Math.sin(Math.PI * p)
        const blend = p * p * (3 - 2 * p)
        const x = startX + (box.left + box.width / 2 - startX) * blend
        const y = startY + (box.top + box.height / 2 - startY) * blend - arc * Math.min(116, box.top * .52, startY * .58)
        const scale = .82 + .58 * arc
        copy.style.transform = `translate3d(${x}px,${y}px,0) rotate(${(dock ? 12 : -12) * arc}deg) scale(${scale})`
        frame = requestAnimationFrame(jump)
      }
      flights.current.set(id, stop)
      jump(performance.now())
    }
    last.current = new Map(Array.from(docks, ([id, dock]) => [id, dock.getBoundingClientRect()]))
  }, [rootRef, working, paused])
}

function positions(root) {
  const cards = new Map()
  for (const list of root.querySelectorAll('.lane .cards')) {
    const bounds = list.getBoundingClientRect()
    for (const card of list.querySelectorAll('.task[data-task]')) {
      const box = card.getBoundingClientRect()
      const visible = box.bottom > Math.max(bounds.top, 0) && box.top < Math.min(bounds.bottom, window.innerHeight)
      cards.set(card.dataset.task, { card, list, box, bounds, visible, phase: card.dataset.phase })
    }
  }
  return cards
}

// A fixed, inert copy can cross the clipping boundaries of both scrollable lanes.
function fly(from, to, delay, animations) {
  const { card, box } = to
  const copy = card.cloneNode(true)
  copy.removeAttribute('data-task')
  copy.setAttribute('aria-hidden', 'true')
  copy.inert = true
  copy.classList.add('moving-task')
  Object.assign(copy.style, {
    left: box.left + 'px', top: box.top + 'px', width: box.width + 'px',
  })
  document.body.append(copy)

  const dx = from.box.left - box.left
  const start = Math.min(from.bounds.bottom - box.height, Math.max(from.bounds.top, from.box.top))
  const dy = start - box.top
  const duration = 410
  const tilt = dx < 0 ? 5 : -5
  const flight = copy.animate([
    { transform: `translate(${dx}px,${dy}px)`, opacity: from.visible ? 1 : 0 },
    { transform: `translate(${dx * .56}px,${dy * .56 - 14}px) rotate(${tilt}deg) scale(1.03)`, opacity: 1 },
    { transform: 'none', opacity: 1 },
  ], { delay, duration, easing: 'cubic-bezier(.36,.05,.2,1)', fill: 'backwards' })
  const reveal = card.animate([{ opacity: 0 }, { opacity: 0 }], { duration: duration + delay })
  flight.onfinish = flight.oncancel = () => copy.remove()
  animations.push(reveal, flight)
  return copy
}

export function useBoardMotion(rootRef, tasks, paused) {
  const previous = useRef(null)
  // Progress-only ticks change neither layout nor phase.
  const order = tasks.map(task => task.id + ':' + task.phase).join('|')
  useLayoutEffect(() => {
    const root = rootRef.current
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!root || reduced.matches || document.hidden || !Element.prototype.animate) {
      previous.current = null
      return
    }
    const before = previous.current
    const current = positions(root)
    previous.current = current
    const animations = []
    const copies = []
    for (const [id, to] of current) {
      if (!before || !to.visible) continue
      const { card, box, list, phase } = to
      const from = before.get(id)
      if (!from) {
        animations.push(card.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }],
          { duration: 240, easing: ease }))
        continue
      }
      if (from.list !== list) {
        if (Math.abs(from.bounds.top - to.bounds.top) < 2 && from.bounds.top >= 0 && copies.length < 6) {
          copies.push(fly(from, to, Math.min(copies.length * 26, 75), animations))
        } else {
          animations.push(card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 }))
        }
      } else {
        const dy = from.box.top - box.top
        if (Math.abs(dy) > 1) {
          animations.push(card.animate([
            { transform: `translateY(${Math.max(-box.height * 2, Math.min(box.height * 2, dy))}px)` },
            { transform: 'none' },
          ], { duration: 300, easing: ease }))
        }
        if (phase !== from.phase) {
          animations.push(card.animate([{ borderColor: 'var(--signal)' }, { borderColor: 'var(--edge)' }],
            { duration: 480, easing: 'ease-in' }))
        }
      }
    }

    function stop() {
      for (const animation of animations) animation.cancel()
      for (const copy of copies) copy.remove()
    }
    function invalidate() {
      stop()
      previous.current = null
    }
    window.addEventListener('scroll', invalidate, true)
    window.addEventListener('resize', invalidate)
    reduced.addEventListener('change', invalidate)
    return () => {
      stop()
      window.removeEventListener('scroll', invalidate, true)
      window.removeEventListener('resize', invalidate)
      reduced.removeEventListener('change', invalidate)
    }
  }, [rootRef, order, paused])
}
