import { LAPS } from '@/lib/companion'

/**
 * Seven laps, drawn as what they are. Tawaf: seven rings seen from above, each from the Black Stone's corner, counter-clockwise,
 * in every language (never mirrored). Sa'i: seven lines between two hills, going and coming back.
 * `done` rings are gold; the next one is marked; the last one finished draws itself when `fresh`.
 */
export function TawafRings({ done, fresh = false, className = '' }: { done: number; fresh?: boolean; className?: string }) {
  return (
    <svg className={`laps ${className}`} viewBox="0 0 240 240" aria-hidden="true">
      <path className="from" d="M141 145L203 207" />
      {Array.from({ length: LAPS }, (_, i) => {
        const r = 43 + i * 11
        return (
          <g key={i} transform="translate(120 120) rotate(45) scale(1 -1)">
            <circle r={r} className="track" />
            {i < done && <circle r={r} pathLength={100} className={`done${fresh && i === done - 1 ? ' fresh' : ''}`} />}
            {i === done && <circle r={r} className="next" />}
          </g>
        )
      })}
      <rect x="102" y="99" width="36" height="42" rx="2" className="house" /><path d="M102 109.5h36" className="band" />
      <circle cx="138" cy="141" r="4.5" className="stone" />
    </svg>
  )
}

/** Safa on the right and Marwa on the left, as on the guide's own map. */
export function SaiLines({ done, fresh = false, className = '' }: { done: number; fresh?: boolean; className?: string }) {
  return (
    <svg className={`laps ${className}`} viewBox="0 0 240 190" aria-hidden="true">
      <path className="hill" d="M196 182V34Q214 6 232 34V182ZM8 182V34Q26 6 44 34V182Z" />
      <path className="green" d="M102 30V182M152 30V182" />
      {Array.from({ length: LAPS }, (_, i) => {
        const y = 42 + i * 21
        const d = i % 2 === 0 ? `M190 ${y}H50` : `M50 ${y}H190`
        return <g key={i}><path d={d} className="track" />{i < done && <path d={d} pathLength={100} className={`done${fresh && i === done - 1 ? ' fresh' : ''}`} />}{i === done && <path d={d} className="next" />}</g>
      })}
    </svg>
  )
}
