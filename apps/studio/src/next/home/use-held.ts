// "Let it go" is held before it is kept, as the Studio's Undo after a Hold is: for HELD_MS the row says it was let go
// and offers Undo where the press was; then the choice is kept and the row leaves. It used to leave within a frame,
// kept for good, with no way back from a slip of the finger. The rule is held.ts; this joins it to a component and to
// the page: what is still held is kept when Home is left and when the page itself goes away (a reload, a closed tab).
import { useEffect, useRef, useState } from 'react'
import { heldFor } from './held.ts'
import type { Held } from './held.ts'
import { FOLD_MS, HELD_MS } from './home-view.ts'

/** The ids being held, and the two presses: hold one, or take it back. `keep` is called once per id that is not undone. */
export function useHeld(keep: (id: string) => void) {
  const [held, setHeld] = useState<readonly string[]>([])
  const [going, setGoing] = useState<readonly string[]>([])
  const latest = useRef(keep)
  useEffect(() => {
    latest.current = keep
  })
  const [rule] = useState<Held>(() =>
    heldFor({
      keep: (id) => latest.current(id),
      onChange: (ids, folding) => {
        setHeld(ids)
        setGoing(folding)
      },
      holdMs: HELD_MS,
      foldMs: FOLD_MS,
      later: (fn, ms) => setTimeout(fn, ms),
      cancel: (timer) => clearTimeout(timer),
    }),
  )
  useEffect(() => {
    window.addEventListener('pagehide', rule.flush)
    return () => {
      window.removeEventListener('pagehide', rule.flush)
      rule.flush()
    }
  }, [rule])
  return { held, going, hold: rule.hold, undo: rule.undo }
}
