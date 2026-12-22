// Puts every word on the model where its solid is (docs/plans/project-map.md). Each says its place on the map
// (data-placed) and whether it lies there (data-lies) or stands up; for every look its place on the stage is worked out here
// and written on it alone, so a move costs what is placed and nothing else on the page: by variables every word inherits, it
// took the browser three times as long. A word whose solid rises or sinks goes with it, in the same time and on the same
// curve as scene/ takes. Outside React: the camera tells it every look, and a render that something may stand elsewhere.
import { lieOf, type Camera, type View } from './camera.ts'
import { headFor, moving, still, valueAt, type Going } from './scene/tween.ts'

/** As long as a solid takes (scene/scene.ts). */
const MOVE = 420

/** Something by its corner, by its middle, or a goal's name, which is printed larger the farther it is. */
type Lies = 'corner' | 'middle' | 'name'

/** Where something stands, in the map's own units and how high over its ground, for what is written there. */
export const placed = ({ x, y }: { x: number; y: number }, z = 0) => ({
  'data-placed': `${String(x)} ${String(y)} ${String(z)}`,
})

/** The same, for what lies on the model as its solid does. */
export const lying = (at: { x: number; y: number }, z: number, how: Lies = 'corner') => ({
  ...placed(at, z),
  'data-lies': how,
})

export interface Words {
  /** The camera is here now. */
  look: (c: Camera, view: View) => void
  /** Something may have been given another place, or be new. */
  follow: () => void
  stop: () => void
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const short = (n: number) => String(Math.round(n * 1e5) / 1e5)

/** 1 while pieces are too far to be read, 0 once they can be: as --afar in map.css. */
const afarOf = (k: number) => Math.max(0, Math.min(1, (0.7 - k) * 4))

const OWN: Readonly<Record<string, (k: number) => string>> = {
  middle: () => ' translate(-50%, -50%)',
  name: (k) => ` scale(${short(1 + 0.54 * afarOf(k))})`,
}

function write(el: HTMLElement, { at, lies }: ReturnType<ReturnType<typeof lieOf>>, k: number) {
  el.style.translate = `${short(at.x)}px ${short(at.y)}px`
  const how = el.dataset.lies
  if (how) el.style.transform = `matrix(${lies.map(short).join(',')},0,0)${OWN[how]?.(k) ?? ''}`
  else el.style.setProperty('--at', `${short(at.x)}px`)
}

export function wordsOn(stage: HTMLElement): Words {
  const known = new WeakMap<HTMLElement, { said: string; going: Going }>()
  let last: { c: Camera; view: View } | null = null
  let k = 0
  let frame = 0

  const goingOf = (el: HTMLElement, now: number): Going => {
    const said = el.dataset.placed ?? ''
    const word = known.get(el)
    if (word?.said === said) return word.going
    const to = said.split(' ').map(Number)
    const going = word && !calm() ? headFor(word.going, to, now, MOVE) : still(to)
    known.set(el, { said, going })
    return going
  }
  /** Writes them all, and says whether any is still on its way. */
  const put = (): boolean => {
    if (!last) return false
    const now = performance.now()
    const lie = lieOf(last.c, last.view)
    let on = false
    for (const el of stage.querySelectorAll<HTMLElement>('[data-placed]')) {
      const going = goingOf(el, now)
      const [x = 0, y = 0, z = 0] = valueAt(going, now)
      write(el, lie(x, y, z), last.c.k)
      on ||= moving(going, now)
    }
    return on
  }
  const step = () => {
    frame = put() ? requestAnimationFrame(step) : 0
  }
  return {
    look: (c, view) => {
      last = { c, view }
      // What fades or grows with nearness reads this; a move that comes no nearer leaves it.
      if (c.k !== k) stage.style.setProperty('--k', short(c.k))
      k = c.k
      if (put() && frame === 0) frame = requestAnimationFrame(step)
    },
    follow: () => {
      cancelAnimationFrame(frame)
      step()
    },
    stop: () => cancelAnimationFrame(frame),
  }
}
