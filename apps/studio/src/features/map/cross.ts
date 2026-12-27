// The hand that crosses from one place to the next (crossing.ts): the wheel, or two fingers. As it pulls, the look gives and
// the place it leads to lights in the bar, which is the same way by a press. There is one hand in the whole app, so what it
// did in one place is known in the next. Outside React.
import { crossed, LET_GO, partOf, seenOf, STILL, turned, type Pull } from './crossing.ts'

/** Where it leads: the place's name in the bar, where it has one, and going there. */
export interface Way {
  to: 'home' | 'work' | null
  go: () => void
}

export interface Crossing {
  /** A turn of the wheel, over 0 farther; whether it was one of this, or what is left of one that crossed. */
  turn: (by: number, edge: boolean) => boolean
  /** Two fingers have closed this much of the way; or have let go. */
  pinch: (part: number) => void
  letGo: () => void
  stop: () => void
}

interface Leads {
  way: (farther: boolean) => Way | null
  /** How much of it is pulled, to draw it; null once it is let go of. */
  pulled: (part: number | null, farther: boolean) => void
}

let pull: Pull = STILL

function light(to: Way['to'], part: number) {
  for (const el of document.querySelectorAll<HTMLElement>('button[data-pulled]')) {
    el.removeAttribute('data-pulled')
    el.style.removeProperty('--pulled')
  }
  if (to === null || part === 0) return
  for (const el of document.querySelectorAll<HTMLElement>(`button[data-place="${to}"]`)) {
    el.setAttribute('data-pulled', '')
    el.style.setProperty('--pulled', part.toFixed(3))
  }
}

export function crossing({ way, pulled }: Leads): Crossing {
  let timer: ReturnType<typeof setTimeout> | undefined
  let on: { part: number; farther: boolean } | null = null
  const draw = (part: number, farther: boolean) => {
    on = { part, farther }
    light(way(farther)?.to ?? null, part)
    pulled(seenOf(part), farther)
  }
  const done = () => {
    clearTimeout(timer)
    light(null, 0)
    on = null
  }
  const back = () => {
    const was = on
    done()
    if (was) pulled(null, was.farther)
  }
  const cross = (farther: boolean) => {
    const to = way(farther)
    // It lets go of the look too: what it crosses to may be this same place, with nothing open in it.
    back()
    pull = crossed(performance.now())
    to?.go()
  }
  return {
    turn: (by, edge) => {
      const farther = by > 0
      pull = turned(pull, { by, edge: edge && way(farther) !== null, now: performance.now() })
      const part = partOf(pull)
      if (part === 0) {
        back()
        return pull.rest
      }
      if (part === 1) cross(farther)
      else {
        draw(part, farther)
        clearTimeout(timer)
        timer = setTimeout(back, LET_GO)
      }
      return true
    },
    pinch: (part) => draw(part, true),
    letGo: () => {
      if (on?.part === 1) cross(on.farther)
      else back()
    },
    stop: done,
  }
}

/** A step of the wheel in pixels, whatever the wheel counts in; two fingers on a trackpad count little for what they do. */
export const stepOf = ({ deltaY, deltaMode, ctrlKey }: WheelEvent) =>
  deltaY * (deltaMode === 1 ? 33 : deltaMode === 2 ? 400 : 1) * (ctrlKey ? 6 : 1)
