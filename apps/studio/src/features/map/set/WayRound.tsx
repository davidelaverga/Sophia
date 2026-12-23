// From one section to the one beside it, by the edges of the room (docs/plans/room-knows.md): near an edge the section that is
// that way in the bar says its name there, and a press goes to it as its link does. The bar is still the way for the keyboard and
// for a finger: here nothing is offered that isn't there.
import { useEffect, useState } from 'react'
import { useMedia } from '../../../app/useMedia.ts'
import './way-round.css'

type Side = -1 | 1
interface On {
  side: Side
  name: string
}

/** So near an edge, in pixels, and between these parts of the height: over the bar and the dock it isn't meant. */
const EDGE = 76
const HIGH = { from: 0.16, to: 0.84 }

function beside(side: Side): HTMLAnchorElement | null {
  const all = [...document.querySelectorAll<HTMLAnchorElement>('.view-nav a')]
  const at = all.findIndex((a) => a.hasAttribute('aria-current'))
  return at < 0 ? null : (all[at + side] ?? null)
}

const nameOf = (link: HTMLAnchorElement) => link.firstChild?.textContent?.trim() ?? ''

/** What the pointer is near; nothing while something is open over the room, or a hand is moving it. */
function near(e: PointerEvent): On | null {
  const { innerWidth: w, innerHeight: h } = window
  const side = e.clientX < EDGE ? -1 : e.clientX > w - EDGE ? 1 : null
  const own = e.target instanceof Element && e.target.closest('.way-round') !== null
  const over = e.target instanceof Element && e.target.closest('button, a, input, textarea, [role="dialog"], .furnish')
  if (side === null || e.buttons !== 0 || (over && !own)) return null
  if (e.clientY < h * HIGH.from || e.clientY > h * HIGH.to) return null
  const link = beside(side)
  return link ? { side, name: nameOf(link) } : null
}

export function WayRound() {
  const fine = useMedia('(hover: hover) and (pointer: fine)')
  const [on, setOn] = useState<On | null>(null)
  useEffect(() => {
    if (!fine) return undefined
    const see = (e: PointerEvent) => {
      const next = near(e)
      setOn((was) => (was?.side === next?.side && was?.name === next?.name ? was : next))
    }
    const out = () => setOn(null)
    window.addEventListener('pointermove', see, { passive: true })
    document.documentElement.addEventListener('pointerleave', out)
    return () => {
      window.removeEventListener('pointermove', see)
      document.documentElement.removeEventListener('pointerleave', out)
    }
  }, [fine])
  if (!on) return null
  return (
    <button
      key={`${String(on.side)} ${on.name}`}
      type="button"
      className="way-round"
      data-side={on.side}
      tabIndex={-1}
      aria-hidden
      onClick={() => {
        beside(on.side)?.click()
        setOn(null)
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d={on.side < 0 ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'} />
      </svg>
      <span>{on.name}</span>
    </button>
  )
}
