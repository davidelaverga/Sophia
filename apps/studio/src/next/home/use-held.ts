// "Let it go" is held before it is kept, as the Studio's Undo after a Hold is: for HELD_MS the row says it was let go
// and offers Undo where the press was; then the choice is kept and the row leaves. It used to leave within a frame,
// kept for good, with no way back from a slip of the finger.
import { useCallback, useEffect, useRef, useState } from 'react'
import { HELD_MS } from './home-view.ts'

type Timer = ReturnType<typeof setTimeout>

/** The ids being held, and the two presses: hold one, or take it back. `keep` is called once per id that is not undone. */
export function useHeld(keep: (id: string) => void) {
  const [held, setHeld] = useState<readonly string[]>([])
  const timers = useRef(new Map<string, Timer>())
  const latest = useRef(keep)
  useEffect(() => {
    latest.current = keep
  })
  const settle = useCallback((id: string, kept: boolean) => {
    const timer = timers.current.get(id)
    if (timer === undefined) return
    clearTimeout(timer)
    timers.current.delete(id)
    setHeld((was) => was.filter((other) => other !== id))
    if (kept) latest.current(id)
  }, [])
  const hold = useCallback(
    (id: string) => {
      if (timers.current.has(id)) return
      timers.current.set(
        id,
        setTimeout(() => settle(id, true), HELD_MS),
      )
      setHeld((was) => [...was, id])
    },
    [settle],
  )
  const undo = useCallback((id: string) => settle(id, false), [settle])
  // Leaving Home is not an Undo: what was let go is kept as it would have been.
  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const [id, timer] of pending) {
        clearTimeout(timer)
        latest.current(id)
      }
      pending.clear()
    }
  }, [])
  return { held, hold, undo }
}
