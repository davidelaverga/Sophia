// Where a notice comes from (docs/plans/night.md, «What is said for a moment»): out of the foot of the place one is in, as a drop, and back into it. A project
// has a foot of its own that does it (voice/Ledge.tsx). Everywhere else it is this: with a field to write in, that is the foot; with none, the
// page's own edge. It is drawn only while something is said. Outside React; Rise.tsx has it on the page.
import { inLedge, rooted, type Part } from '../../features/voice/ledge.ts'
import { partOf, partsIn } from '../../features/voice/ledge-parts.ts'
import { pressed } from '../../app/panel/pressed.ts'
import './rise.css'

/** What is said for a moment, wherever it is written. */
const SAID = '.toast[data-shown], .new-version, [data-rises]'
/** And what stays until it is answered: only where nothing has to make way for it. */
const TIP = '.keys-tip:not(.keys-tip-measure)'
const ANY = `${SAID}, ${TIP}`
/** Any of them, also while it isn't said. */
const NOTICE = '.toast, .new-version, [data-rises], .keys-tip'
/** A project's own foot. */
const OWN = '.room-stage[data-ledge], .map[data-foot]'
/** What one writes in, as the foot of the place it is in: its surface is under it, and what lies on that makes way. */
const FIELD = { bar: '.self .message-bar', in: '.self' }
const PANEL = '.sheet-backdrop:not(.palette-veil) .sheet'
/** The page's edge is a little out of sight, and as wide as there is something to rise from at its sides. */
const EDGE = { over: 60, high: 80 }
const NARROW = 560
const ASIDE = 24

interface Foot {
  kind: 'field' | 'edge'
  /** What it is drawn in. */
  host: HTMLElement
  /** Where it is in the window. */
  at: Part
}

const boxAt = (el: Element): Part | null => partOf(el, new DOMRect(0, 0, 0, 0))

function footNow(): Foot | null {
  if (document.querySelector(OWN)) return null
  const panel = [...document.querySelectorAll(PANEL)].map(boxAt).find((box) => box !== null)
  // A sheet has all of a phone, and there what is said is over it (app/theme.css).
  if (panel && window.innerWidth <= NARROW) return null
  const bar = document.querySelector(FIELD.bar)
  const host = bar?.closest<HTMLElement>(FIELD.in)
  const at = bar && !bar.closest('[inert]') ? boxAt(bar) : null
  if (host && at && !panel) return { kind: 'field', host, at }
  const w = window.innerWidth + 2 * EDGE.over
  return { kind: 'edge', host: document.body, at: { x: -EDGE.over, y: window.innerHeight, w, h: EDGE.high, r: 0 } }
}

/** By what was pressed, as far as all of it is seen and nothing is over it. */
function middleOf({ kind, at }: Foot, wide: number): number {
  if (kind === 'field') return at.x + at.w / 2
  const panel = [...document.querySelectorAll(PANEL)].map(boxAt).find((box) => box !== null)
  const to = (panel?.x ?? window.innerWidth) - ASIDE - wide / 2
  const from = pressed()?.box
  return Math.max(ASIDE + wide / 2, Math.min(to, from ? from.x + from.w / 2 : window.innerWidth / 2))
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The surface it all comes out of, there while there is anything to come out of it. */
function surfaceIn(host: HTMLElement, melts: string) {
  const el = document.createElement('div')
  el.className = 'rise'
  el.ariaHidden = 'true'
  const goo = document.createElement('div')
  goo.className = 'rise-goo'
  goo.style.filter = melts
  el.append(goo)
  host.append(el)
  return { host, el, goo, parts: partsIn(goo) }
}

interface Rising {
  melts: string
  on: ReturnType<typeof surfaceIn> | null
  /** Where each came out: there it stays, for as long as it says the same. */
  placed: WeakMap<Element, { x: number; says: string }>
  frame: number
  last: number
  dirty: boolean
}

/** Only what is another is written: at the root it has the whole page reckoned anew. */
function tells(kind: Foot['kind'] | null, says: boolean): void {
  const root = document.documentElement
  if ((root.dataset['rise'] ?? null) !== kind) {
    if (kind) root.dataset['rise'] = kind
    else delete root.dataset['rise']
  }
  if (root.hasAttribute('data-says') !== says) root.toggleAttribute('data-says', says)
}
function gives(el: HTMLElement, name: string, px: number): void {
  const is = `${String(Math.round(px))}px`
  if (el.style.getPropertyValue(name) !== is) el.style.setProperty(name, is)
}

function clear(all: Rising): void {
  all.on?.el.remove()
  all.on = null
  tells(null, false)
}

function place({ placed }: Rising, foot: Foot, said: readonly HTMLElement[]): void {
  tells(foot.kind, document.documentElement.hasAttribute('data-says'))
  for (const el of said) {
    const [says, was] = [el.textContent, placed.get(el)]
    const stays = was?.says === says && foot.kind === 'edge'
    const x = stays ? was.x : middleOf(foot, el.offsetWidth)
    placed.set(el, { x, says })
    gives(el, '--rise-y', window.innerHeight - foot.at.y)
    gives(el, '--rise-x', x)
  }
}

/** Everything as it is on the page now. */
function measure(all: Rising): void {
  const foot = document.querySelector(ANY) || all.on ? footNow() : null
  if (all.on && all.on.host !== foot?.host) clear(all)
  if (!foot) return
  const said = [...document.querySelectorAll<HTMLElement>(foot.kind === 'edge' ? ANY : SAID)]
  place(all, foot, said)
  all.on ??= surfaceIn(foot.host, all.melts)
  const { goo, parts } = all.on
  const from = goo.getBoundingClientRect()
  const base = { ...foot.at, x: foot.at.x - from.left, y: foot.at.y - from.top }
  const here = new Set<unknown>(['foot'])
  parts.be('foot', base, base)
  for (const el of said) {
    const out = partOf(el, from)
    if (!out) continue
    here.add(el)
    parts.be(el, rooted(out, base), inLedge(out, base))
  }
  parts.keep(here, (p) => inLedge(p, base))
  tells(foot.kind, here.size > 1)
}

function step(all: Rising, at: number): void {
  all.frame = 0
  if (all.dirty) measure(all)
  all.dirty = false
  if (!all.on) return
  const moves = all.on.parts.step(all.last === 0 ? 1 / 60 : (at - all.last) / 1000, calm())
  all.last = moves ? at : 0
  if (moves) all.frame = requestAnimationFrame((next) => step(all, next))
  else if (!document.documentElement.hasAttribute('data-says')) clear(all)
}
function again(all: Rising): void {
  all.dirty = true
  if (all.frame === 0) all.frame = requestAnimationFrame((at) => step(all, at))
}

const isSaid = (node: Node) => node instanceof Element && (node.matches(NOTICE) || node.querySelector(NOTICE) !== null)
const isOf = ({ target, addedNodes, removedNodes }: MutationRecord) =>
  (target instanceof Element && target.closest(NOTICE) !== null) || [...addedNodes, ...removedNodes].some(isSaid)

/** The page before anyone is in has the look too, and that of the app is put on over it: only one of them does this at a time. */
const waits = new Set<() => void>()
let stops: (() => void) | null = null
/** Until told to stop. `melts`: what makes one of what is near (Rise.tsx). */
export function rises(melts: string): () => void {
  const begins = () => (stops = watches(melts))
  if (stops) {
    waits.add(begins)
    return () => waits.delete(begins)
  }
  begins()
  return () => {
    stops?.()
    stops = null
    const [next] = waits
    if (!next) return
    waits.delete(next)
    next()
  }
}

function watches(melts: string): () => void {
  const all: Rising = { melts, on: null, placed: new WeakMap(), frame: 0, last: 0, dirty: false }
  const changes = new MutationObserver((some) => {
    // Before it is seen: it is never there for a moment without what it is written on.
    if (some.some(isOf)) {
      measure(all)
      again(all)
    } else if (all.on && some.some(({ target }) => !all.on?.el.contains(target))) again(all)
  })
  const attributeFilter = ['data-shown', 'data-rises', 'data-ledge', 'data-foot', 'inert']
  changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter })
  const moved = () => all.on && again(all)
  window.addEventListener('resize', moved)
  if (document.querySelector(ANY)) again(all)
  return () => {
    changes.disconnect()
    window.removeEventListener('resize', moved)
    cancelAnimationFrame(all.frame)
    clear(all)
  }
}
