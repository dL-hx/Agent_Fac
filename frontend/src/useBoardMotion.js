import { useLayoutEffect, useRef } from 'react'
import './motion.css'

const ease = 'cubic-bezier(.22,.75,.24,1)'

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
