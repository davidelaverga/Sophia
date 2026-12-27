// A report one reads (docs/plans/made-on-the-board.md): two of its pages open, and a press on one turns it over the spine, as a leaf of paper is.
// What is on them is a picture of each, and the same in words for whoever can't see that.
import { useState } from 'react'
import { spreadOf } from './doing.ts'
import type { Leaf } from './making.ts'
import './book.css'

const Side = ({ leaf, side }: { leaf: Leaf | undefined; side: 'left' | 'right' }) =>
  leaf?.picture ? <img src={leaf.picture} alt="" data-side={side} draggable={false} /> : null

interface Props {
  leaves: readonly Leaf[]
  at: number
  turn: (leaf: number) => void
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Which pages are to be seen as one leaf goes over the spine, `from` those that were open: what stays as it goes, what it uncovers, and the
 * two sides of it. */
function seenAs(open: number, from: number | null) {
  if (from === null) return { left: open, right: open + 1, front: open, back: open, on: false }
  return open > from
    ? { left: from, right: open + 1, front: from + 1, back: open, on: true }
    : { left: open, right: from + 1, front: from, back: open + 1, on: false }
}

export function Book({ leaves, at, turn }: Props) {
  const open = spreadOf(at)
  const [is, setIs] = useState<{ open: number; from: number | null }>({ open, from: null })
  // Whoever asked for less motion has the next pages there at once.
  if (is.open !== open) setIs({ open, from: calm() ? null : is.open })
  const { from } = is
  const { left, right, front, back, on } = seenAs(open, from)
  return (
    <div className="made-book" data-read>
      <Side leaf={leaves[left]} side="left" />
      <Side leaf={leaves[right]} side="right" />
      {from !== null && (
        <div
          key={`${String(from)} ${String(open)}`}
          className="made-turns-over"
          data-on={on || undefined}
          onAnimationEnd={(e) => e.target === e.currentTarget && setIs({ open, from: null })}
        >
          <Side leaf={leaves[front]} side={on ? 'right' : 'left'} />
          <Side leaf={leaves[back]} side={on ? 'left' : 'right'} />
        </div>
      )}
      <div className="sr-only">
        {leaves.slice(open, open + 2).map(({ id, label, text }) => (
          <section key={id} aria-label={label}>
            {text}
          </section>
        ))}
      </div>
      {/* The same as the presses under it, for a hand on the page itself. */}
      {open > 0 && <button type="button" tabIndex={-1} aria-hidden data-side="left" onClick={() => turn(open - 2)} />}
      {open + 2 < leaves.length && (
        <button type="button" tabIndex={-1} aria-hidden data-side="right" onClick={() => turn(open + 2)} />
      )}
    </div>
  )
}

/** On a phone one page is under the other, and it is read by going down. */
export const Pages = ({ leaves }: Pick<Props, 'leaves'>) => (
  <div className="made-pages" data-read>
    {leaves.map(({ id, picture, text, label }) => picture && <img key={id} src={picture} alt={text ?? label} />)}
  </div>
)
