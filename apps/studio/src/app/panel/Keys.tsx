// Keys as they are (docs/plans/panels-grow.md): each a cap, and the one that is pressed goes down, so what one is looking for is found by pressing
// it. With a panel open a letter does nothing else.
import { useEffect, useState } from 'react'
import { capsOf, nameOf } from './caps.ts'

/** What is held down now. */
export function useHeld(): ReadonlySet<string> {
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const set = (key: string, on: boolean) =>
      setHeld((was) => {
        const next = new Set(was)
        if (on) next.add(nameOf(key))
        else next.delete(nameOf(key))
        return next
      })
    const down = (e: KeyboardEvent) => set(e.key, true)
    const up = (e: KeyboardEvent) => set(e.key, false)
    const none = () => setHeld(new Set())
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', none)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', none)
    }
  }, [])
  return held
}

export function Keys({ label, held }: { label: string; held: ReadonlySet<string> }) {
  return (
    <span className="panel-keys">
      {capsOf(label).map((cap) => (
        <kbd key={cap} data-down={held.has(cap.toLowerCase()) || undefined}>
          {cap}
        </kbd>
      ))}
    </span>
  )
}
