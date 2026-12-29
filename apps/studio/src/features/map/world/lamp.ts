// Where Sophia's light is on the page (docs/plans/project-map.md): each section keeps a place for it, and there is one light,
// so when a person goes from one to the next it is seen to go there too. The page having scrolled or been given another
// size, it is simply where its place is now. The room draws it (scene/); the place itself is empty.
import { useEffect } from 'react'
import { hasHer } from '../../../app/one-take.ts'
import { justLeft } from '../../../app/passage.ts'
import { goesIn, onLanded } from './goes-in.ts'
import { roomNow, useWorld } from './world.ts'
import type { Lamp } from '../scene/scene.ts'
import { onOut, outAt } from '../../light/her/out.ts'

let place: HTMLElement | null = null
/** How long the light waits for the next section's place before it goes out, in ms. */
const WAITS = 900
let out: ReturnType<typeof setTimeout> | undefined

/** The Studio's own light is as wide as its stage, and says where on it she is and how far she reaches (light/shape.ts): her
 * orb there is 0.6 of that across (app/theme.css), and the room's stands just inside it. */
const OF_STAGE = 0.29

/** Her orb swells by this much at her loudest (light/shape.ts): so much of it is so loud. */
const SWELLS = 0.24
const loudOf = (by: number) => Math.min(1, Math.max(0, (by - 1) / SWELLS))

/** The Studio's light on its way in (../section-stage.css). */
const comes = (a: Animation) => a instanceof CSSAnimation && a.animationName === 'ws-her' && a.playState !== 'finished'

/** Null where it isn't; undefined while the page doesn't say yet, and it stays where it was. */
function lampAt(el: HTMLElement): Lamp | null | undefined {
  // She is at something she tells of, and the page has her there.
  const at = outAt()
  if (at) return { ...at, whole: true }
  const { left, top, width, height } = el.getBoundingClientRect()
  // Come nearer to in the Studio, its box is larger than it says (set/look.ts).
  const grown = width / (el.offsetWidth || width)
  // Stood back for something else on its stage, it isn't there (next/studio/studio-room.css).
  if (width === 0 || getComputedStyle(el).visibility === 'hidden') return null
  const [x, y, r, by] = ['--lx', '--ly', '--lr', '--ls'].map((name) => parseFloat(el.style.getPropertyValue(name)))
  if (x && y && r)
    return {
      x: left + x * grown,
      y: top + y * grown,
      r: r * grown * OF_STAGE * Math.min(1.2, by || 1),
      loud: loudOf(by || 1),
      // Its own fades in over the room's, which goes only then.
      whole: !goesIn() && !el.getAnimations().some(comes),
    }
  // The Studio's says so a moment after it is there: until then it is only its stage, and she is nowhere on it yet.
  if (el.matches('.light')) return undefined
  // She is drawn there herself, once the room has brought her (HerLamp.tsx).
  return { x: left + width / 2, y: top + height / 2, r: Math.min(width, height) / 2, whole: isThere(el) }
}

/** So long the room takes to bring her, and she to be the page's own from then on. */
const BRINGS = { takes: 1150, fades: 300 }
const isThere = (el: HTMLElement) => el.dataset['here'] === 'whole'
/** `elsewhere`: she was somewhere else on the page a moment ago. If not, she is there herself from the first moment, and isn't waited for. */
function brings(el: HTMLElement, again: () => void, elsewhere: boolean): () => void {
  if (el.matches('.light')) return () => undefined
  if (!elsewhere) {
    el.dataset['here'] = 'whole'
    return () => delete el.dataset['here']
  }
  el.dataset['comes'] = ''
  const near = setTimeout(() => {
    delete el.dataset['comes']
    el.dataset['here'] = ''
  }, BRINGS.takes)
  const whole = setTimeout(() => {
    el.dataset['here'] = 'whole'
    again()
  }, BRINGS.takes + BRINGS.fades)
  return () => {
    clearTimeout(near)
    clearTimeout(whole)
    delete el.dataset['comes']
    delete el.dataset['here']
  }
}

/** Its place moved without a word of it: it is there. */
export function lampAgain(): void {
  if (place) puts(place)
}

/** The first that the page says of it is somewhere to go; after that it is simply there. */
let met = false
let last: Lamp | null = null
function puts(el: HTMLElement) {
  // Its section went, and says so a moment after its place is off the page: she is where she was, and goes on from there.
  if (!el.isConnected) return
  const lamp = lampAt(el)
  if (lamp === undefined) return
  roomNow()?.scene.lamp(lamp, met ? 'is' : 'goes')
  met = true
  last = lamp
}

/** Whether she was on the page until now, at another place. */
let stood = false
function hold(el: HTMLElement): () => void {
  clearTimeout(out)
  place = el
  met = false
  // From Home, or one's own space, she comes from where she was there.
  const from = justLeft(['room'])
  if (from) roomNow()?.scene.lamp({ x: from.x, y: from.y, r: from.size / 2 }, 'stood')
  // It is told before she is put there: where she is herself the room doesn't draw her.
  const brought = brings(el, () => place === el && puts(el), from !== null || stood)
  stood = true
  puts(el)
  const has = hasHer(() => last && { x: last.x, y: last.y, size: last.r * 2 })
  const again = () => {
    if (place === el) puts(el)
  }
  const says = new MutationObserver(again)
  says.observe(el, { attributes: true, attributeFilter: ['style'] })
  if (el.parentElement) says.observe(el.parentElement, { childList: true })
  const sizes = new ResizeObserver(again)
  sizes.observe(el)
  sizes.observe(document.body)
  window.addEventListener('scroll', again, { passive: true })
  window.addEventListener('resize', again)
  el.addEventListener('animationend', again)
  const left = onLanded(again)
  const goes = onOut(again)
  return () => {
    has()
    says.disconnect()
    sizes.disconnect()
    window.removeEventListener('scroll', again)
    window.removeEventListener('resize', again)
    el.removeEventListener('animationend', again)
    left()
    goes()
    brought()
    if (place !== el) return
    place = null
    // The page's own orb went with its section: the room's is seen again, from there.
    if (last?.whole) roomNow()?.scene.lamp({ ...last, whole: false }, 'is')
    out = setTimeout(() => {
      if (place !== null) return
      stood = false
      roomNow()?.scene.lamp(null, 'goes')
    }, WAITS)
  }
}

/** Her light is where this is on the page, while the section that has it is. `on` is false while it is out of sight. */
export function useLampOf(selector: string, on = true): void {
  const world = useWorld()
  useEffect(() => {
    if (!on || !world || world === 'none') return undefined
    const el = document.querySelector<HTMLElement>(selector)
    return el ? hold(el) : undefined
  }, [world, selector, on])
}
