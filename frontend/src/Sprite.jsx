import { memo } from 'react'

// One set of paint servers and silhouettes for the crew, cards and details.
const shapes = {
  orb: 'M4 24C4 12 13 4 24 4S44 12 44 24 36 44 24 44 4 36 4 24Z',
  gem: 'M17 6Q24 0 31 6L42 17Q48 24 42 31L31 42Q24 48 17 42L6 31Q0 24 6 17Z',
  bell: 'M3 30C3 15 12 6 24 6S45 15 45 30Q45 41 35 41H13Q3 41 3 30Z',
  cube: 'M4 17Q4 5 16 5H32Q44 5 44 17V32Q44 43 32 43H16Q4 43 4 32Z',
  drop: 'M15 10Q24 -3 33 10L44 30Q49 43 34 43H14Q-1 43 4 30Z',
  bean: 'M2 26C2 15 11 10 24 10S46 15 46 26 38 42 24 42 2 37 2 26Z',
  pentagon: 'M18 5Q24 1 30 5L42 15Q46 18 44 25L40 37Q38 43 32 43H16Q10 43 8 37L4 25Q2 18 6 15Z',
  bunny: 'M7 16C5 3 11 0 19 10Q24 9 29 10C37 0 43 3 41 16C49 33 40 44 24 44 8 44-1 33 7 16Z',
}

export const SpriteLibrary = memo(function SpriteLibrary() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <radialGradient id="roundness" cx="39%" cy="26%" r="77%">
          <stop stopColor="#fff" stopOpacity=".38" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          <stop offset=".68" stopColor="#26091d" stopOpacity=".05" />
          <stop offset=".92" stopColor="#250932" stopOpacity=".27" />
          <stop offset="1" stopColor="#fff" stopOpacity=".12" />
        </radialGradient>
        <linearGradient id="catchlight" x1="0" y1="0" x2=".25" y2="1">
          <stop stopColor="white" stopOpacity=".48" />
          <stop offset=".37" stopColor="white" stopOpacity="0" />
        </linearGradient>
        {Object.entries(shapes).map(([name, path]) => (
          <g id={name} key={name}>
            <path d={path} fill="currentColor" />
            <path d={path} fill="url(#roundness)" />
            <path d={path} fill="url(#catchlight)" />
          </g>
        ))}
      </defs>
    </svg>
  )
})

export const spriteShapes = Object.keys(shapes)

export const Sprite = memo(function Sprite({ agent }) {
  const { id = 0, shape, color } = agent
  return (
    <span className="sprite" aria-hidden="true" style={{ color, '--offset': `-${(id * 1.37).toFixed(2)}s` }}>
      <svg viewBox="0 0 48 48">
        <use href={'#' + shape} />
        <g className="eyes">
          <rect x="16" y="22" width="5" height="10" rx="2.5" fill="white" />
          <rect x="28" y="22" width="5" height="10" rx="2.5" fill="white" />
        </g>
      </svg>
    </span>
  )
})
