// The line of a decision, which parts into its ways: on its card on Home, and in its larger view, where a press stands at
// the end of each. The way that was chosen is drawn again over the rest, in ink. Seen only: the choices say it all.
import { FORK } from './thing-view.ts'
import type { Way } from './thing-view.ts'
import './things.css'

export function Lines({ ways, h, chosen = -1 }: { ways: readonly Way[]; h: number; chosen?: number }) {
  const taken = ways[chosen]
  return (
    <svg
      className="vo-lines"
      width={FORK}
      height={h}
      viewBox={`0 0 ${String(FORK)} ${String(h)}`}
      fill="none"
      aria-hidden
    >
      {ways.map((way) => (
        <path key={way.d} d={way.d} />
      ))}
      {taken && <path className="vo-taken" d={taken.d} pathLength={1} />}
      <circle cx="5" cy={h / 2} r="4" />
    </svg>
  )
}
