// Where someone points on what is shared: a ring there, and their name beside it.
import type { CSSProperties } from 'react'
import type { Pointed } from './shown.ts'

/** Past this much of its width what is said beside a place on it is at the left of that. */
export const FAR = 0.72
export const partly = (n: number) => `${(n * 100).toFixed(2)}%`

export function Hand({ who, mine, x, y }: Pointed) {
  const style: CSSProperties = { left: partly(x), top: partly(y) }
  return (
    <span className="wall-point" data-mine={mine || undefined} data-left={x > FAR || undefined} style={style}>
      <b>{mine ? 'You point here' : `${who} points here`}</b>
    </span>
  )
}
