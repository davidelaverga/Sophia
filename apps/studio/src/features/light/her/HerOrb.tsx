// Sophia herself, in any place of the app that has one for her (docs/plans/one-sophia.md): the same light as in the person's own space, with what she
// feels, her breath and how near she is. The place says where she is and what she does there; the rest is one for all of them (now.ts).
import { lapse } from '../../../app/spring.ts'
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { levelNow } from '../../../app/graphics.ts'
import { nightNow } from '../../../app/night.ts'
import { calm } from '../../home/moves.ts'
import type { Mode } from './feels.ts'
import { herNow, isJustGlad, onHer } from './now.ts'
import { BALL } from './orb.ts'
import { Out } from './out.ts'
import { Presence, type Lives, type Stands } from './presence.ts'
import './her.css'

export interface HerProps {
  /** What her place is: where she is in it is asked of `at`, for it moves. */
  place: RefObject<HTMLElement | null>
  /** Null where she isn't seen just now. */
  at: (place: HTMLElement) => Stands | null
  mode: Mode
  /** How loud whoever is heard is, 0…1. */
  loud?: (place: HTMLElement) => number
  /** She isn't with the others yet, or stopped for a while. */
  pale?: boolean
  /** She is on her way there. */
  comes?: boolean
  /** A finger on her. */
  onTouch?: () => void
}

const silent = () => 0

/** What she does there, and what happens to her everywhere. */
function livesOf({ mode, comes = false }: HerProps, loud: () => number): Lives {
  const { near: reached, works, glad, tried, lost, troubled } = herNow()
  const near = comes && reached === 'here' ? 'comes' : reached
  // With others she goes on with them; where she does nothing else it stays with her until it is set right, as in the person's own space.
  const does = near === 'far' ? 'offline' : lost || (troubled && works === 0 && mode === 'rest') ? 'stuck' : mode
  return { mode: does, near, loud, tried, muted: false, glad, works, runs: works > 0 ? 'thinks' : null }
}

export function HerOrb(props: HerProps): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null)
  const now = useRef(props)
  now.current = props
  useEffect(() => {
    const [el, place] = [canvas.current, props.place.current]
    if (!el || !place) return undefined
    const loud = () => (now.current.loud ?? silent)(place)
    const is = livesOf(now.current, loud)
    const her = new Presence(el, isJustGlad() ? { ...is, glad: is.glad - 1 } : is)
    const out = new Out()
    let [frame, last, tinted] = [0, performance.now(), 0]
    const step = (at: number) => {
      frame = requestAnimationFrame(step)
      if (at - last < (levelNow() === 'low' ? SPARED : 0)) return
      const dt = lapse(at, last) / 1000
      last = at
      const own = now.current.at(place)
      el.toggleAttribute('data-out', !own)
      if (!own) return
      const stands = out.step(own, () => place.getBoundingClientRect(), dt, place.hasAttribute('data-comes'))
      // Out of her place, whatever that is in goes without her: she goes on from where she is (app/one-take.ts).
      if (el.hasAttribute('data-elsewhere') !== out.isOut) el.toggleAttribute('data-elsewhere', out.isOut)
      her.tells(livesOf(now.current, loud))
      her.light.wants.night = nightNow() ? 1 : 0
      if (now.current.pale) her.light.wants.pale = Math.max(her.light.wants.pale, PALE)
      her.goes(at)
      her.light.fits((stands.r / BALL) * SWELLS)
      her.light.draw(dt, calm())
      if (at - tinted > TINTS && (tinted === 0 || her.light.changes)) {
        tinted = at
        place.closest<HTMLElement>(LIT)?.style.setProperty('--feels', her.light.color())
      }
      const { x, y, r } = her.standsAt({ ...stands, r: her.largerAt(stands.r) * her.seenAs(at) }, dt, at)
      el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(r / BALL).toFixed(4)})`
    }
    frame = requestAnimationFrame(step)
    const quiet = onHer(() => her.tells(livesOf(now.current, loud)))
    const touch = (e: PointerEvent) => {
      const box = el.getBoundingClientRect()
      const far = Math.hypot(e.clientX - box.x - box.width / 2, e.clientY - box.y - box.height / 2)
      if (e.button !== 0 || box.width === 0 || far > box.width * EDGE) return
      her.touched()
      now.current.onTouch?.()
    }
    window.addEventListener('pointerdown', touch, HEARD)
    place.toggleAttribute('data-hers', true)
    return () => {
      cancelAnimationFrame(frame)
      quiet()
      window.removeEventListener('pointerdown', touch, HEARD)
      place.removeAttribute('data-hers')
      out.ends()
      her.light.stop()
    }
  }, [props.place])
  return <canvas data-her-light ref={canvas} className="her-orb" aria-hidden />
}

/** Where little is to be drawn she is every other time; her own way there is as long. */
const SPARED = 30
/** What is lit by her on Home has her colour, as that goes from one to another; not in every frame, for the page is reckoned anew by it. */
const LIT = '.vh-home'
const TINTS = 90
/** Not with the others yet, she is quieter, and still her own colour. */
const PALE = 0.22
/** She may be so much larger than her place says, as she talks. */
const SWELLS = 1.12
/** Her edge, as so much of what she is drawn on. */
const EDGE = 0.3
const HEARD = { capture: true, passive: true } as const
