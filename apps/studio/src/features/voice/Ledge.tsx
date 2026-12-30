// The foot of the room as one surface (docs/plans/one-place-two-ways.md): the switch, the dock and the panels are on it; what is said
// and what is asked comes out of it and goes back in; and it swells a little under the hand. It is drawn under them, by where
// they are: nothing on it knows of it.
import { useId, useLayoutEffect, useRef } from 'react'
import { DOCK } from './dock-words.ts'
import { firstThatFits, type Wide } from './foot-fit.ts'
import { beyondOf, inLedge, rooted, round, rowOf, type Part } from './ledge.ts'
import { partOf, partsIn } from './ledge-parts.ts'
import { goesOn, leave, take } from './ledge-stays.ts'
import { fitDock } from './useDockFit.ts'
import './ledge.css'

/** Where it is the foot of something: that, what is in the middle of it and what else is on it, what comes out of it, what of it is
 * pressed, and by what the page's sheets know that it is there. */
interface Foot {
  stage: string
  main: string
  on: readonly string[]
  out: string
  pressed: string
  mark: string
  /**
   * On one line: what is at its left, in its middle and at its right, and what gives way where they don't fit, first to last. Where all of that isn't enough
   * `up` goes over the line: what is at its left, or who is at the door.
   */
  line: { left: string; middle: string; right: string; folds: readonly string[]; up: 'left' | 'door' }
}
const ROOM: Foot = {
  stage: '.room-stage',
  main: '.dock',
  on: ['.room-tools', '.panel-toggles', '.ht[data-on-bar]'],
  out: '.toast[data-shown], .new-version, [data-rises], .keys-tip, .hear-me > .stays-card, .dock .menu, .dock-more[data-open] .dock-tray, .room-tools :is(.furnish, .ways-said), .now-news, .now-out, .dock-wrap > :is(.dock-note, .sophia-looking), .dock-wrap .door, .door-list, .made-ask, .made-under, .made-said[data-doing="uses"]',
  pressed: '.dock :is(button, a), .panel-toggles button, .room-furnishes button',
  mark: 'data-ledge',
  line: {
    left: '.room-tools',
    middle: '.dock',
    right: '.panel-toggles',
    folds: ['panels', 'decorate', 'hers', 'shown', 'line', 'camera', 'clock', 'yours', 'whom', 'tight', 'more'],
    up: 'left',
  },
}
/** Every other section of the project has the same: how it looks, the room, and the field. */
const SECTION: Foot = {
  stage: '.map',
  main: '.map-as',
  // On a phone a talk with Sophia is on it too, in place of what is there otherwise (next/room/in-room.css).
  on: ['.map-room', '.map-room .now', '.map-room .door', '.map-field-box', '.ht[data-on-bar]'],
  out: '.toast[data-shown], .new-version, [data-rises], .keys-tip, .door-list, .now-news, .map-offers, .made-under, .map-room .dock-notes > *',
  pressed: '.map-as > button, .map-room button',
  mark: 'data-foot',
  line: {
    left: '.map-as',
    middle: '.map-room',
    right: '.map-field-box',
    folds: ['field', 'shown', 'mic', 'line', 'whom'],
    up: 'door',
  },
}
const PHONE = 600
const SIZES = { around: 6, round: 32, phone: 30, apart: 28 }

/** As wide as it is once what grows in it has grown. */
function wideOf(stage: HTMLElement, name: string): number {
  const el = stage.querySelector<HTMLElement>(name)
  if (!el) return 0
  const grows = [...el.querySelectorAll<HTMLElement>('[data-grows]')]
  return grows.reduce(
    (w, one) => w - one.offsetWidth + (one.dataset.grows === '' ? one.scrollWidth : 0),
    el.offsetWidth,
  )
}
const GAP = 18
/** So laid, how wide each part is. `up`: what goes over the line is, and is no part of it. */
function readAs(under: Under, main: HTMLElement, step: number, up: boolean): Wide {
  const { stage } = under
  const { line } = under.of
  const folds = line.folds.slice(0, step)
  stage.dataset.folds = folds.join(' ')
  stage.toggleAttribute('data-up', up)
  main.toggleAttribute('data-tight', folds.includes('tight'))
  main.toggleAttribute('data-fold', folds.includes('more'))
  return widthsOf(under, up)
}
/** As it is laid now. */
function widthsOf({ stage, of: { line } }: Under, up: boolean): Wide {
  const side = stage.querySelector<HTMLElement>(line.left)?.offsetLeft ?? 24
  const [middle, right] = [wideOf(stage, line.middle), wideOf(stage, line.right)]
  return {
    stage: stage.clientWidth,
    side,
    gap: GAP,
    left: up && line.up === 'left' ? 0 : wideOf(stage, line.left),
    middle,
    right,
  }
}
/** What goes aside with it. It is told only to that: on the stage all of the section would be worked out again for it. */
const standsAside = (main: HTMLElement): HTMLElement => main.closest<HTMLElement>('.dock-wrap') ?? main
const WIDE = ['stage', 'side', 'left', 'middle', 'right'] as const
const isSame = (a: Wide, b: Wide) => WIDE.every((part) => Math.abs(a[part] - b[part]) < 1)
/** What it was fitted as. */
interface Fit {
  wide: Wide | null
  up: boolean
}
/** All of it on one line (foot-fit.ts), told to the page's sheets by what has given way and how far its middle goes. On a phone it is
 * more than one, and the dock has its own (useDockFit.ts). */
function fitted(under: Under): Fit | null {
  const { stage, of } = under
  const main = stage.querySelector<HTMLElement>(of.line.middle)
  if (!main) return null
  if (stage.clientWidth <= PHONE) {
    delete stage.dataset.folds
    stage.removeAttribute('data-up')
    standsAside(main).style.removeProperty('--foot-shift')
    if (of === ROOM) fitDock(main, stage)
    return null
  }
  const steps = of.line.folds.length
  let wide: Wide | null = null
  const low = firstThatFits(steps, (step) => (wide = readAs(under, main, step, false)))
  const is = low ?? firstThatFits(steps, (step) => (wide = readAs(under, main, step, true)))
  standsAside(main).style.setProperty('--foot-shift', `${(is?.shift ?? 0).toFixed(1)}px`)
  return { wide, up: low === null }
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Where the hand is on it, in its own pixels, and what it is over. */
interface Hand {
  x: number
  over: Element | null
  down: boolean
}
/** It swells so much under it, and less while that presses. */
const SWELLS = { rests: { r: 21, up: 5 }, down: { r: 17, up: -3 } }
function swellOf({ x, down }: Hand, { y }: Part): Part {
  const { r, up } = down ? SWELLS.down : SWELLS.rests
  return { x: x - r * 1.5, y: y - up, w: r * 3, h: r * 2, r }
}

type Parts = ReturnType<typeof partsIn>

interface Under {
  stage: HTMLElement
  of: Foot
}

/** What stands on it, and what each of those is in, where that is one of them too. */
interface Stands {
  el: HTMLElement
  part: Part | null
  group: Part | null
}
/** All of it as the page has it, read together before anything is written: each time something is asked of a page that was written on since, all of the
 * page is worked out again (docs/plans/no-catch.md). */
interface Seen {
  from: DOMRect
  dock: Part | null
  groups: readonly Part[]
  outs: readonly (readonly [Element, Part])[]
  over: Part | null
}
function standing({ stage, of }: Under, from: DOMRect): Stands[] {
  const all = [of.main, ...of.on].join()
  return [...stage.querySelectorAll<HTMLElement>(all)].map((el) => {
    const within = el.parentElement?.closest(all)
    return { el, part: partOf(el, from), group: within ? partOf(within, from) : null }
  })
}
function seenOn({ stage, of }: Under, from: DOMRect, hand: Hand | null): Seen {
  const dock = stage.querySelector(of.main)
  return {
    from,
    dock: dock && partOf(dock, from),
    groups: of.on.flatMap((on) => [...stage.querySelectorAll(on)]).flatMap((el) => partOf(el, from) ?? []),
    outs: [...document.querySelectorAll(of.out)].flatMap((el) => {
      const part = partOf(el, from)
      return part ? [[el, part] as const] : []
    }),
    over: hand?.over ? partOf(hand.over, from) : null,
  }
}

/** The ledge itself, and what isn't in its row; null without a dock. */
function lay({ from, dock: at, groups }: Seen, parts: Parts, here: Set<unknown>): Part | null {
  if (!at) return null
  const phone = from.width <= PHONE
  const { on, off } = rowOf(at, groups, phone)
  const is = round(on, SIZES.around, phone ? SIZES.phone : SIZES.round) ?? at
  here.add('ledge')
  const was = take()
  parts.be('ledge', is, was ? { ...was, x: was.x - from.left, y: was.y - from.top } : { ...at, r: at.h / 2 })
  off.forEach((p, i) => {
    const id = `off ${String(i)}`
    here.add(id)
    parts.be(id, round([p], SIZES.around, SIZES.apart) ?? p, inLedge(p, is))
  })
  return is
}

/**
 * What stands on it is seen as far as it has come, as what comes out of it is: the surface goes to its place on a spring, and nothing of the foot is ever
 * seen off the foot. Up and down, what is over a press (its menu, its tip) isn't cut.
 */
function uncovers(stands: readonly Stands[], parts: Parts): void {
  const is = parts.now()
  for (const { el, part, group } of stands) {
    // What is in one of them goes with it, but for what stands over it.
    const over = part && !(group && part.y + part.h > group.y + 1) ? beyondOf(part, is) : null
    if (!over) {
      el.style.removeProperty('clip-path')
      continue
    }
    const [top, right, left] = [over.top > 0.5 ? over.top : -999, over.right, over.left]
    el.style.clipPath = `inset(${top.toFixed(1)}px ${right.toFixed(1)}px -999px ${left.toFixed(1)}px)`
  }
}

/** Where it begins and ends in the window, for what comes out of it at its ends: that never sticks out of it. */
function tellsEnds(is: Part, from: DOMRect): void {
  const { style } = document.documentElement
  const ends = { '--ledge-left': is.x + from.left, '--ledge-right': window.innerWidth - is.x - is.w - from.left }
  for (const [name, at] of Object.entries(ends)) {
    const px = `${Math.round(at)}px`
    if (style.getPropertyValue(name) !== px) style.setProperty(name, px)
  }
}

/** Everything as it is on the page now: `goo` is what melts into one, `light` what lies on that. */
function measure(seen: Seen, parts: Parts, glide: Parts, hand: Hand | null): Part | null {
  const { from, outs, over } = seen
  const here = new Set<unknown>()
  const is = lay(seen, parts, here)
  if (!is) {
    parts.keep(here, (p) => p)
    glide.keep(here, (p) => p)
    return null
  }
  tellsEnds(is, from)
  for (const [el, out] of outs) {
    here.add(el)
    parts.be(el, rooted(out, is), inLedge(out, is))
  }
  if (hand) {
    here.add('hand')
    const swell = swellOf(hand, is)
    parts.be('hand', swell, { ...swell, y: is.y + is.h / 4 })
  }
  parts.keep(here, (p) => inLedge(p, is))
  if (over) glide.be('over', over, over, 'ledge-over')
  glide.keep(new Set(over ? ['over'] : []), (p) => p)
  return is
}

const onIt = ({ x, y, w, h }: Part, at: { x: number; y: number }) =>
  at.y > y - 2 && at.y < y + h && at.x > x + 18 && at.x < x + w - 18

/** Told whenever anything of it may be elsewhere. */
function watch(
  under: Under,
  goo: HTMLElement,
  { again, atOnce, isAsFitted }: Record<'again' | 'atOnce', () => void> & { isAsFitted: () => boolean },
): () => void {
  const { stage, of } = under
  // Before anything of it is drawn: it is never seen on two lines, nor over what is beside it. As it is first told it was fitted just now, and isn't
  // again unless something came to it, or grew, since then.
  let first = true
  const sizes = new ResizeObserver(() => {
    if (!first || !isAsFitted()) fitted(under)
    first = false
    again()
  })
  // Whatever comes to be on it later is a part of it from then on: it is fitted again as that comes.
  const parts = new WeakSet()
  const find = () => {
    for (const el of stage.querySelectorAll([of.main, ...of.on].join())) {
      if (parts.has(el)) continue
      parts.add(el)
      sizes.observe(el)
    }
  }
  find()
  sizes.observe(stage)
  const changes = new MutationObserver((all) => {
    if (all.some((one) => one.addedNodes.length > 0)) find()
    // Before it is seen: what comes out isn't there for a moment without what it is written on.
    if (all.some(({ target }) => !goo.parentElement?.contains(target))) atOnce()
  })
  const attributeFilter = ['data-shown', 'data-tight', 'data-fold', 'data-corner-up', 'data-open', 'hidden']
  changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter })
  const ends = ['animationend', 'transitionend'] as const
  for (const end of ends) document.addEventListener(end, again)
  return () => {
    sizes.disconnect()
    changes.disconnect()
    for (const end of ends) document.removeEventListener(end, again)
  }
}

/** How it is: what of it is still to be drawn, where the hand is on it, and where it was the last time it was read. */
interface Now {
  frame: number
  last: number
  dirty: boolean
  hand: Hand | null
  ledge: Part | null
  from: DOMRect | null
  /** What colour it was then. */
  paper: string
}
const paperOf = (goo: HTMLElement) =>
  goo.firstElementChild ? getComputedStyle(goo.firstElementChild).backgroundColor : ''

/** It swells under the hand, and is told what of it that is over. */
function underHand({ stage, of }: Under, goo: HTMLElement, now: Now, again: () => void): () => void {
  /** What was pressed is done with: its tip isn't there again until the hand goes on. */
  let pressed: { x: number; y: number } | null = null
  const still = (e: PointerEvent) => {
    if (e.type === 'pointerdown') pressed = { x: e.clientX, y: e.clientY }
    else if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 14) pressed = null
    stage.toggleAttribute('data-pressed', pressed !== null)
  }
  const move = (e: PointerEvent) => {
    still(e)
    const { left, top } = now.from ?? goo.getBoundingClientRect()
    const at = { x: e.clientX - left, y: e.clientY - top }
    const on = now.ledge !== null && e.pointerType === 'mouse' && onIt(now.ledge, at)
    if (!on && !now.hand) return
    const over = e.target instanceof Element ? e.target.closest(of.pressed) : null
    now.hand = on ? { x: at.x, over, down: e.buttons > 0 } : null
    again()
  }
  const ways = ['pointermove', 'pointerdown', 'pointerup'] as const
  for (const way of ways) window.addEventListener(way, move, { passive: true })
  return () => {
    stage.removeAttribute('data-pressed')
    for (const way of ways) window.removeEventListener(way, move)
  }
}

function ledgeOn(under: Under, goo: HTMLElement, light: HTMLElement): () => void {
  const { stage, of } = under
  const [parts, glide] = [partsIn(goo), partsIn(light)]
  const now: Now = { frame: 0, last: 0, dirty: true, hand: null, ledge: null, from: null, paper: '' }
  const reads = () => {
    const from = goo.getBoundingClientRect()
    now.from = from
    now.paper = paperOf(goo)
    return { from, stands: standing(under, from) }
  }
  const step = (at: number) => {
    now.frame = 0
    const { from, stands } = reads()
    if (now.dirty) now.ledge = measure(seenOn(under, from, now.hand), parts, glide, now.hand)
    now.dirty = false
    const seconds = now.last === 0 ? 1 / 60 : (at - now.last) / 1000
    const moves = [parts, glide].map((all) => all.step(seconds, calm())).some(Boolean)
    uncovers(stands, parts)
    now.last = moves ? at : 0
    if (moves) now.frame = requestAnimationFrame(step)
  }
  const again = () => {
    now.dirty = true
    if (now.frame === 0) now.frame = requestAnimationFrame(step)
  }
  const atOnce = () => {
    const { from, stands } = reads()
    now.ledge = measure(seenOn(under, from, now.hand), parts, glide, now.hand)
    uncovers(stands, parts)
    again()
  }
  let fit: Fit | null = null
  /** Whether all of it is as wide as it was when it was fitted. */
  const isAsFitted = () => fit?.wide !== null && fit !== null && isSame(fit.wide, widthsOf(under, fit.up))
  const quiet = watch(under, goo, { again, atOnce, isAsFitted })
  const letGo = underHand(under, goo, now, again)
  // Drawn with it where that is known (RoomStage.tsx): put there afterwards, the page is worked out once more for it.
  if (!stage.hasAttribute(of.mark)) stage.setAttribute(of.mark, '')
  stage.toggleAttribute('data-goes-on', goesOn())
  fit = fitted(under)
  if (document.fonts.status !== 'loaded') void document.fonts.ready.then(() => fitted(under))
  // Before it is seen: what the last one left is over it until then.
  atOnce()
  return () => {
    // Where it was last: to ask it now would have the whole page worked out for it, as it goes.
    const { from } = now
    if (now.ledge && from && goo.parentElement)
      leave(goo.parentElement, { ...now.ledge, x: now.ledge.x + from.left, y: now.ledge.y + from.top }, now.paper)
    cancelAnimationFrame(now.frame)
    quiet()
    letGo()
    stage.removeAttribute(of.mark)
    parts.ends()
    glide.ends()
  }
}

/** Only on the pilot: today's room has its pieces apart. */
export const Ledge = () => (DOCK.said ? <TheLedge of={ROOM} /> : null)
export const SectionLedge = () => <TheLedge of={SECTION} />

/** What is near is one with it, over so much of the page: as little as there is something to melt. */
const Melts = (over: { id: string; y: string; height: string }) => (
  <filter {...over} x="-2%" width="104%" colorInterpolationFilters="sRGB">
    <feGaussianBlur in="SourceGraphic" stdDeviation="7" />
    <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -11" />
  </filter>
)

/** Its pieces are there from the first, and out of sight: to put another on the page, or take one off, has all of the page worked out again. */
const SPARE = [0, 1, 2, 3, 4]

function TheLedge({ of }: { of: Foot }) {
  const goo = useRef<HTMLDivElement>(null)
  const light = useRef<HTMLDivElement>(null)
  const melts = useId()
  // Before the page has taken it away: what it leaves is a copy of it, where it was.
  useLayoutEffect(() => {
    const stage = goo.current?.closest<HTMLElement>(of.stage)
    return stage && goo.current && light.current ? ledgeOn({ stage, of }, goo.current, light.current) : undefined
  }, [of])
  return (
    <div className="ledge" aria-hidden>
      <svg width="0" height="0">
        <Melts id={melts} y="-10%" height="120%" />
        <Melts id={`${melts}-high`} y="-120%" height="230%" />
      </svg>
      <div
        ref={goo}
        className="ledge-goo"
        style={{ ['--melts' as string]: `url(#${melts})`, ['--melts-high' as string]: `url(#${melts}-high)` }}
      >
        {SPARE.map((n) => (
          <div key={n} hidden />
        ))}
      </div>
      <div ref={light} className="ledge-light" />
    </div>
  )
}
