// The parts of the ledge as they are on the page (Ledge.tsx): each a box of its own that goes where ledge.ts sends it.
import { resting, rests, sprung, type Part, type Sprung } from './ledge.ts'

/** Where something is, in the pixels of what it is drawn in; null while it isn't seen. */
export function partOf(el: Element, from: DOMRect): Part | null {
  const { left, top, width, height } = el.getBoundingClientRect()
  const { visibility, borderTopLeftRadius } = getComputedStyle(el)
  if (width < 2 || height < 2 || visibility === 'hidden') return null
  const r = Math.min(parseFloat(borderTopLeftRadius) || 0, height / 2)
  return { x: left - from.left, y: top - from.top, w: width, h: height, r }
}

interface One {
  is: Sprung
  el: HTMLElement
  /** It is on its way back in, and gone once it is there. */
  goes: boolean
}

function draw({ el, is: { at } }: One) {
  Object.assign(el.style, {
    transform: `translate(${at.x.toFixed(2)}px, ${at.y.toFixed(2)}px)`,
    width: `${at.w.toFixed(2)}px`,
    height: `${at.h.toFixed(2)}px`,
    borderRadius: `${Math.min(at.r, at.h / 2, at.w / 2).toFixed(2)}px`,
  })
}

/** What is written on something that comes out is seen as far as that has come: it is uncovered, and never there alone. */
function uncover(of: unknown, { at, to }: Sprung) {
  if (!(of instanceof HTMLElement)) return
  const cut = [at.y - to.y, to.x + to.w - at.x - at.w, 0, at.x - to.x].map((n) => Math.max(0, n))
  if (cut.some((n) => n > 0.5)) of.style.clipPath = `inset(${cut.map((n) => `${n.toFixed(1)}px`).join(' ')})`
  else of.style.removeProperty('clip-path')
}

/** One that is there and of nothing (Ledge.tsx), or a new one. */
function spareIn(under: HTMLElement): HTMLElement {
  const spare = under.querySelector<HTMLElement>(':scope > [hidden]')
  if (spare) {
    spare.hidden = false
    return spare
  }
  const el = document.createElement('div')
  under.append(el)
  return el
}
/** Out of sight, for the next one. */
function put(el: HTMLElement) {
  el.removeAttribute('style')
  el.className = ''
  el.hidden = true
}

const HURRY = 2.4

/** All of them, by what each is of. */
export function partsIn(under: HTMLElement) {
  const all = new Map<unknown, One>()
  return {
    /** There from now on; one that wasn't comes from `from`. */
    be: (of: unknown, to: Part, from: Part, kind = '') => {
      const was = all.get(of)
      if (was) {
        all.set(of, { ...was, is: { ...was.is, to }, goes: false })
        return
      }
      const el = spareIn(under)
      el.className = kind
      const one = { el, goes: false, is: { ...resting(from), to } }
      all.set(of, one)
      draw(one)
      uncover(of, one.is)
    },
    keep: (of: ReadonlySet<unknown>, home: (at: Part) => Part) => {
      for (const [id, one] of all)
        if (!of.has(id) && !one.goes) all.set(id, { ...one, goes: true, is: { ...one.is, to: home(one.is.at) } })
    },
    /** Where each of them is by now, and where it goes. */
    now: (): readonly Sprung[] => [...all.values()].filter((one) => !one.goes).map((one) => one.is),
    /** Whether any of them is still on its way. */
    step: (seconds: number, quick: boolean) => {
      let moves = false
      for (const [id, one] of all) {
        // What was written on it is gone already: it goes in as soon as it can.
        const is = quick ? resting(one.is.to) : sprung(one.is, one.goes ? seconds * HURRY : seconds)
        const next = { ...one, is }
        all.set(id, next)
        draw(next)
        if (!one.goes) uncover(id, is)
        if (!rests(is)) moves = true
        else if (one.goes) {
          put(one.el)
          all.delete(id)
        }
      }
      return moves
    },
    ends: () => {
      for (const { el } of all.values()) put(el)
      all.clear()
    },
  }
}
