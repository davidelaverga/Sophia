// The room in the middle of a section's foot (docs/plans/one-place-two-ways.md): the shell, which has the call, puts its small dock here
// (foot.ts), and in it what goes on in the call (voice/CallNow.tsx).
import { useEffect, useState } from 'react'
import { haveDoor, haveFoot } from './foot.ts'

/** `who`: before one joins, whose names Join says. */
export function Here({ who }: { who: readonly string[] | null }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const names = who === null ? null : who.join('\n')
  useEffect(() => {
    if (!el) return undefined
    haveFoot({ el, who: names === null ? null : names.split('\n').filter(Boolean) })
    return () => haveFoot(null)
  }, [el, names])
  return (
    <div className="map-room" data-own ref={setEl}>
      <div className="door-at" ref={haveDoor} />
    </div>
  )
}
