// Where someone points on what is shared: an arrow whose tip is that place, and whose it is under it.
import type { CSSProperties } from 'react'
import type { Pointed } from './shown.ts'

/** Past this much of its width what is said beside a place on it is at the left of that. */
export const FAR = 0.72
export const partly = (n: number) => `${(n * 100).toFixed(2)}%`

export function Hand({ who, mine, x, y }: Pointed) {
  const style: CSSProperties = { left: partly(x), top: partly(y) }
  return (
    <span className="wall-point" data-mine={mine || undefined} data-left={x > FAR || undefined} style={style}>
      <svg viewBox="-2 -2 24 24" width="24" height="24" aria-hidden>
        <path d="M0 0 18 7 10 10 7 18Z" />
      </svg>
      <b>
        {mine ? 'Everyone sees this' : who}
        {!mine && <span className="sr-only"> points here</span>}
      </b>
    </span>
  )
}
