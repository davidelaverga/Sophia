// The thread from the card a person looks at to its piece on the table under it (wire.ts has its way). It is written on the
// page without React: where the cards stand is read while they settle, and every look of the camera moves its lower end.
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { onStage, type Camera, type View } from './camera.ts'
import type { Box, Point } from './map-layout.ts'
import { PHONE } from './table.ts'
import { wireOf, type Wire } from './wire.ts'

/** As long as anything on Home takes to come to rest: a card's lift, its glide, a piece that rises. */
const SETTLES = 1400

const CARD = '.vs-stays > .vs-card, .vs-fallback'

interface Standing extends Box {
  /** It is the card's larger view: nothing else stands between it and the table. */
  open: boolean
  /** Where the other cards rest: the thread goes round them, and a little move of theirs under the pointer turns nothing. */
  others: readonly Box[]
}

/** Where a card rests, whatever moves it now. */
function resting(card: HTMLElement, stage: DOMRect): Box | null {
  const field = card.offsetParent?.getBoundingClientRect()
  if (!field) return null
  const [left, top] = [field.left - stage.left + card.offsetLeft, field.top - stage.top + card.offsetTop]
  return { left, top, right: left + card.offsetWidth, bottom: top + card.offsetHeight }
}

function othersOf(slot: Element | null | undefined, stage: DOMRect): Box[] {
  const all = slot?.closest('.vh-field')?.querySelectorAll<HTMLElement>('.vs-stays > .vs-card') ?? []
  return [...all].flatMap((el) => (slot?.contains(el) ? [] : (resting(el, stage) ?? [])))
}

/** How wide the last line of the words that stand is taken to be, each way: the press they end in. */
const LEAVES = 56

/** Words have no edge to leave from: their thread comes out of the middle of their last line, and goes round nothing. */
function wordsOf(card: Element, stage: HTMLElement): Standing {
  // On the board of the room they are far from the table: it is her light, over it, that points to the piece.
  const her = stage.closest('[data-next][data-room]')?.querySelector('.vh-say .vn-light')
  const [r, under] = [(her ?? card).getBoundingClientRect(), stage.getBoundingClientRect()]
  const middle = r.left - under.left + r.width / 2
  return {
    left: middle - LEAVES,
    right: middle + LEAVES,
    top: r.top - under.top,
    bottom: r.bottom - under.top,
    open: false,
    others: [],
  }
}

/** Where the card the thread leaves stands on the stage now, or its larger view while that is open; null when it is not there. */
function standing(stage: HTMLElement, id: string): Standing | null {
  const slot = stage.closest('[data-next]')?.querySelector(`[data-slot="${CSS.escape(id)}"]`)
  const large = slot?.querySelector('[data-focus]') ?? null
  const card = large ?? slot?.querySelector(CARD)
  if (!card) return null
  if (!large && slot?.hasAttribute('data-stands')) return wordsOf(card, stage)
  const under = stage.getBoundingClientRect()
  const { left, top } = under
  const r = card.getBoundingClientRect()
  return {
    left: r.left - left,
    top: r.top - top,
    right: r.right - left,
    bottom: r.bottom - top,
    open: large !== null,
    others: large ? [] : othersOf(slot, under),
  }
}

export interface Seat extends Point {
  /** The card it is asked by. */
  card: string
  z: number
}

export interface WireHand {
  look: (c: Camera, view: View) => void
  /** Something on the page is on its way: the thread stays with it until it rests. */
  follow: () => void
}

/** How far what the thread says stands from it, and from the side of the window. */
const BESIDE = 14
const SIDE = 16
/** How far over the table it stands. */
const OVER = 10

/** How far under an open card, and the least under any. */
const UNDER = 12
const CLEAR = 6
/** How far in from its start the thread meets a tag. */
const TAG = 24
/** From so far over its piece, what is said would read as another goal's: it hangs from the piece instead. */
const FAR = 70

/** Beside the thread, clear of it: to its right, or to its left where the window ends; on a phone, on the wider side. */
function beside(el: HTMLElement, { from, xAt }: Wire, top: number, wide: number) {
  const h = el.offsetHeight
  const [a, b] = [xAt(top), xAt(top + h)]
  const [left, right] = [Math.min(a, b) - BESIDE, Math.max(a, b) + BESIDE]
  const [before, after] = [left - SIDE, wide - SIDE - right]
  el.style.maxWidth = wide <= PHONE ? `${String(Math.round(Math.max(before, after)))}px` : ''
  const w = el.offsetWidth
  const x = w > after && before > after ? Math.max(SIDE, left - w) : right
  el.style.translate = `${String(Math.round(x))}px ${String(Math.round(top))}px`
  // Where the card leaves no air over the table, the thread alone says it.
  el.style.visibility = top < from.y + CLEAR ? 'hidden' : ''
}

/** A tag on the thread: under the open card it leaves, or at the piece it ends in. */
function across(el: HTMLElement, { xAt }: Wire, top: number, wide: number) {
  el.style.maxWidth = ''
  el.style.visibility = ''
  const w = el.offsetWidth
  const x = Math.max(SIDE, Math.min(wide - SIDE - w, xAt(top) - TAG))
  el.style.translate = `${String(Math.round(x))}px ${String(Math.round(top))}px`
}

/**
 * Where its words go. Under an open card, right under it, where nothing else stands. Over the table, in the air beside
 * the thread, for a piece at its back; one nearer the front has them at itself, over the thread where the dock is close.
 */
function saysAt(on: Standing, { from }: Wire, end: Point, view: View, tall: number): { top: number; tag: boolean } {
  if (on.open) return { top: from.y + UNDER, tag: true }
  const top = Math.min(view.clear.top, end.y) - OVER - tall
  if (view.w <= PHONE || end.y - top - tall < FAR) return { top, tag: false }
  const below = end.y + UNDER
  return { top: below + tall > view.h - view.clear.bottom ? end.y - UNDER - tall : below, tag: true }
}

/** The thread itself, and the marks at its two ends. */
function drawn(svg: SVGSVGElement, { from, d }: Wire, end: Point) {
  for (const path of svg.querySelectorAll('path')) path.setAttribute('d', d)
  const [ring, dot] = svg.querySelectorAll('circle')
  for (const [el, at] of [[ring, from] as const, [dot, end] as const]) {
    el?.setAttribute('cx', String(at.x))
    el?.setAttribute('cy', String(at.y))
  }
}

/** `seat` is where the thread ends: null draws none. `says` is its own words, put over its piece. */
export function useWire(
  stage: RefObject<HTMLElement | null>,
  svg: RefObject<SVGSVGElement | null>,
  says: RefObject<HTMLElement | null>,
  seat: Seat | null,
): WireHand {
  const last = useRef<{ c: Camera; view: View } | null>(null)
  const stands = useRef<Standing | null>(null)
  const ends = useRef(seat)
  const loop = useRef({ frame: 0, until: 0 })
  const put = useCallback(() => {
    const [on, to, look] = [stands.current, ends.current, last.current]
    if (!svg.current || !on || !to || !look) return
    const end = onStage(look.c, look.view, to, to.z)
    const { w: wide } = look.view
    const wire = wireOf(on, end, { others: wide <= PHONE ? [] : on.others, wide })
    drawn(svg.current, wire, end)
    const words = says.current
    if (!words) return
    const { top, tag } = saysAt(on, wire, end, look.view, words.offsetHeight)
    words.toggleAttribute('data-tag', tag)
    if (tag) across(words, wire, top, look.view.w)
    else beside(words, wire, top, look.view.w)
  }, [svg, says])
  const follow = useCallback(() => {
    const going = loop.current
    going.until = performance.now() + SETTLES
    if (going.frame !== 0) return
    const step = () => {
      const [el, to] = [stage.current, ends.current]
      stands.current = el && to ? standing(el, to.card) : null
      put()
      const carried = el?.closest('[data-next]')?.querySelector('[data-arranging]')
      going.frame = carried || performance.now() < going.until ? requestAnimationFrame(step) : 0
    }
    step()
  }, [stage, put])
  useEffect(() => {
    ends.current = seat
    follow()
  }, [seat, follow])
  useEffect(() => {
    const going = loop.current
    return () => {
      cancelAnimationFrame(going.frame)
      going.frame = 0
    }
  }, [])
  const look = useCallback(
    (c: Camera, view: View) => {
      last.current = { c, view }
      put()
    },
    [put],
  )
  return { look, follow }
}
