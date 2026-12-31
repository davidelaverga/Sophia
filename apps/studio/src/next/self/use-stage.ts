// The stage and what React draws, together (stage.ts, SelfSpace.tsx): after each change of what there is, where all of it stands is worked
// out again, and it goes there.
import { useGlad } from '../../features/light/her/now.ts'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useMedia } from '../../app/useMedia.ts'
import { thingOf } from './acts.ts'
import { directorNow } from './director.ts'
import type { Near } from '../../features/personal/face/told.ts'
import { SENDING, Stage, type Parts } from './stage.ts'
import { now, runsOf, workOf, type Mode, type Self } from './store.ts'
import { called } from './named.ts'
import { NOTES } from './notes.ts'
import { isSample } from './samples.ts'
import { TASTE } from './taste.ts'
import type { Thing } from './types.ts'
import { face, keeps, page, type Asked, type Item, type Laid } from './views.ts'

const PHONE = '(max-width: 719px)'
type Refs = { readonly [name in keyof Parts]: React.RefObject<Parts[name] | null> }

function useRefs(): Refs {
  const refs: Refs = {
    root: useRef<HTMLDivElement>(null),
    orb: useRef<HTMLCanvasElement>(null),
    glow: useRef<HTMLDivElement>(null),
    tint: useRef<HTMLDivElement>(null),
    her: useRef<HTMLDivElement>(null),
    choices: useRef<HTMLDivElement>(null),
    margin: useRef<HTMLElement>(null),
    foot: useRef<HTMLDivElement>(null),
    hints: useRef<HTMLDivElement>(null),
    back: useRef<HTMLButtonElement>(null),
  }
  const kept = useRef(refs)
  return kept.current
}
function partsOf(refs: Refs): Parts | null {
  const { root, orb, glow, tint, her, choices, margin, foot, hints, back } = refs
  if (!root.current || !orb.current || !glow.current || !tint.current || !her.current) return null
  if (!choices.current || !margin.current || !foot.current || !hints.current || !back.current) return null
  return {
    root: root.current,
    orb: orb.current,
    glow: glow.current,
    tint: tint.current,
    her: her.current,
    choices: choices.current,
    margin: margin.current,
    foot: foot.current,
    hints: hints.current,
    back: back.current,
  }
}

const isWho = (who: string | undefined) => (who === 'you' || who === 'sophia' ? who : null)
const isKind = (kind: string | undefined) => (kind === 'said' || kind === 'day' ? kind : 'more')

interface Came {
  at: number
  item: Item
}
function saidIn(root: HTMLElement): Came[] {
  return [...root.querySelectorAll<HTMLElement>('.self-said[data-key]')].map((el) => {
    const { key = '', kind, who, now: is, long, at } = el.dataset
    const what = { key, el, kind: isKind(kind), who: isWho(who), thing: null } as const
    const marks = { now: is !== undefined, long: long !== undefined, way: key === SENDING }
    return { at: Number(at ?? 0), item: { ...what, ...marks } }
  })
}
const madeOf = (thing: Thing): Came => ({
  at: thing.made.getTime(),
  item: {
    key: thing.id,
    el: thing.el,
    kind: 'thing',
    who: null,
    now: false,
    long: false,
    thing,
    apart: thing.id === NOTES || thing.id === TASTE || isSample(thing.id),
    sample: isSample(thing.id),
  },
})
/** All there is, in the order it came: what she made stands where it was made. */
const itemsOf = (root: HTMLElement, things: readonly Thing[]): readonly Item[] =>
  [...saidIn(root), ...things.map(madeOf)].toSorted((a, b) => a.at - b.at).map(({ item }) => item)

interface Goes {
  self: Self
  mode: Mode
  near: Near
  evening: boolean
  hidden: boolean
}
interface Room {
  phone: boolean
  works: { y: number } | null
}
/** What it says of what is being written stands over what is put away, and not on it. */
function saysOver(foot: HTMLElement): boolean {
  const over = foot.querySelector<HTMLElement>('.c3-over')
  return over !== null && over.offsetHeight > 0
}
/** Of what is put away, what is spoken of: in what is being written; and where that names nothing, in what is said now, by either. */
function calledIn({ foot }: Parts, items: readonly Item[], things: readonly Thing[]): readonly string[] {
  const written = called(foot.querySelector('textarea')?.value ?? '', things)
  if (written.length > 0) return written
  return called(items.map((item) => (item.now ? item.el.textContent : '')).join(' '), things)
}
function asked(parts: Parts, self: Self, items: readonly Item[], { phone, works }: Room): Asked {
  const { root, her, choices, margin, foot, hints, back } = parts
  const bar = foot.querySelector<HTMLElement>('.message-bar')
  return {
    w: root.clientWidth,
    h: root.clientHeight,
    phone,
    items,
    her,
    choices,
    margin,
    works,
    open: items.find((item) => item.key === self.open) ?? null,
    also: items.find((item) => item.key === self.also) ?? null,
    leads: self.leads,
    picks: self.picks.flatMap((key) => items.filter((item) => item.key === key)),
    up: self.up,
    calls: calledIn(parts, items, self.things),
    fresh: self.fresh,
    lands: self.lands,
    field: bar?.offsetHeight ?? 60,
    hints: hints.childElementCount > 0 || saysOver(foot) ? 44 : 0,
    more: !back.hidden,
    voice: self.talks,
    spreads: self.spreads,
    held: self.held,
    back: self.back,
    looks: self.looks || self.part !== null || self.her?.at !== null,
  }
}

/** Put away it is opened by its name, and nothing in it is come to by the keyboard, behind the field. */
function shuts(el: HTMLElement, is: boolean): void {
  // Said again it would be another page for the browser, all through it.
  for (const one of el.children) if (one instanceof HTMLElement && one.inert !== is) one.inert = is
}
/** How each of them is just now, for the sheet: put away or not, the one at hand, the one by it, and the one that is spoken of. */
function dressed(thing: Thing, tab: HTMLElement | null, is: { mini: boolean; called: boolean }): void {
  const { open, also, lands } = now()
  thing.el.toggleAttribute('data-mini', is.mini)
  thing.el.toggleAttribute('data-open', open === thing.id)
  thing.el.toggleAttribute('data-also', also === thing.id)
  thing.el.toggleAttribute('data-lands', lands === thing.id)
  thing.el.toggleAttribute('data-called', is.called)
  thing.el.toggleAttribute('data-ready', is.mini && thing.news?.isReady === true)
  if (tab && tab.hidden === is.mini) tab.hidden = !is.mini
}
interface Dressed {
  laid: Laid
  items: readonly Item[]
  tabs: Map<string, HTMLElement>
  calls: readonly string[]
}
/** What is put away has its name over it, as wide as it is seen; and each has its corners, whatever its size. */
function dresses(root: HTMLElement, { laid, items, tabs, calls }: Dressed) {
  tabs.clear()
  for (const item of items) {
    const { key, thing } = item
    if (!thing) continue
    const place = laid.at.get(item)
    const [tab, mini] = [root.querySelector<HTMLElement>(`.self-tab[data-of='${key}']`), place?.mini === true]
    dressed(thing, tab, { mini, called: calls.includes(key) })
    shuts(thing.el, mini || !place?.o)
    if (tab) tabs.set(key, tab)
  }
  // All of it is another first, and only then measured, and then written: one after the other the whole page is laid out anew for each.
  const wide = items.flatMap((item) => {
    const [tab, s] = [tabs.get(item.key), laid.at.get(item)?.s]
    return tab && item.thing && s !== undefined ? [{ tab, is: item.thing.el.offsetWidth * s }] : []
  })
  for (const { tab, is } of wide) tab.style.width = `${String(is)}px`
}

/** Those there is no room for, by how many they are, where the next of them would be. */
function names(root: HTMLElement, rest: Laid['rest']): void {
  const el = root.querySelector<HTMLElement>('.self-rest')
  if (!el) return
  if (el.hidden === Boolean(rest)) el.hidden = !rest
  if (!rest) return
  const says = `${String(rest.many)} more`
  if (el.textContent !== says) el.textContent = says
  el.style.width = `${String(rest.w)}px`
  el.style.translate = `${String(rest.x)}px ${String(rest.y)}px`
}
/** As long as a word takes to be written, about. */
const WORD = 260
/** What is said of what is being written comes and goes there, by itself. */
function followsFoot(foot: HTMLElement, lays: () => void): () => void {
  const says = new MutationObserver(lays)
  const [later, own] = [() => requestAnimationFrame(lays), new AbortController()]
  says.observe(foot, { childList: true, subtree: true })
  for (const type of ['focusin', 'focusout'] as const) foot.addEventListener(type, later, own)
  // Something that is put away may be named in it, once a word of it is whole.
  let waits: ReturnType<typeof setTimeout> | undefined
  const written = () => {
    clearTimeout(waits)
    waits = setTimeout(lays, WORD)
  }
  foot.addEventListener('input', written, own)
  return () => {
    clearTimeout(waits)
    says.disconnect()
    own.abort()
  }
}
/** What there is may be another size without anything being told: she writes in it, or one does. */
function useSizes(lays: () => void): (els: readonly Element[]) => void {
  const follows = useMemo(() => {
    let seen = new WeakSet<Element>()
    const sizes = new ResizeObserver(lays)
    const adds = (els: readonly Element[]) => {
      for (const el of els) if (!seen.has(el)) sizes.observe(el)
      for (const el of els) seen.add(el)
    }
    const stop = () => {
      sizes.disconnect()
      seen = new WeakSet()
    }
    return { adds, stop }
  }, [lays])
  useEffect(() => follows.stop, [follows])
  return follows.adds
}

/** Where all of it stands now, by how large each is. */
function laysOut(parts: Parts, seen: Self, items: readonly Item[], phone: boolean): Laid {
  const { root, margin } = parts
  const [at, open] = [seen.her?.at?.(), thingOf(seen.open)]
  const works = at && open ? { y: at.y - open.el.getBoundingClientRect().top } : null
  const laid = (seen.reads ? page : face)(asked(parts, seen, items, { phone, works }))
  margin.toggleAttribute('data-row', laid.margin?.row === true)
  root.dataset['align'] = laid.align
  if (laid.margin) margin.style.width = `${String(laid.margin.w)}px`
  parts.foot.style.setProperty('--shelf', `${String(laid.papers)}px`)
  root.style.setProperty('--low', `${String(root.clientHeight - (laid.roll?.floor ?? 0))}px`)
  return laid
}

const REST = {
  mode: 'rest',
  at: () => null,
  open: null,
  gives: [],
  close: false,
  near: 'here',
  tried: 0,
  muted: false,
  glad: 0,
  works: 0,
  runs: null,
  heirs: {},
} as const
const loud = () => directorNow()?.loud() ?? 0

const toldOf = (self: Self) => ({
  open: thingOf(self.open) ?? null,
  // Of what is shown in more than one way, the one she speaks of.
  // Only of what she made: one’s notes and what one brought are one’s own.
  gives: [self.leads, self.open, self.also].flatMap((id) => thingOf(id) ?? []).filter(({ own }) => !own),
  loud,
  at: () => now().her?.at?.() ?? now().hand?.() ?? null,
  close: self.her?.is === 'write' && self.open === 'letter',
  tried: self.tried,
  muted: self.talks && self.muted,
  glad: self.glad,
  works: workOf(self),
  runs: runsOf(self),
  heirs: self.heirs,
})
export function useStage({ self, mode, near, evening, hidden }: Goes) {
  const glad = useGlad(self.glad)
  const refs = useRefs()
  const stage = useRef<Stage | null>(null)
  const first = useRef(true)
  const last = useRef<Laid | null>(null)
  const is = useRef(self)
  is.current = self
  const phone = useMedia(PHONE)
  const follows = useRef<ReturnType<typeof useSizes>>(() => undefined)
  const lays = useCallback(() => {
    const [parts, on, seen] = [partsOf(refs), stage.current, is.current]
    if (!parts || !on || parts.root.clientWidth === 0) return
    const items = itemsOf(parts.root, seen.things)
    const held = parts.her.querySelector('.self-acts:hover') !== null
    const goes = laysOut(parts, seen, items, phone)
    const laid = (held || seen.talks) && seen.picks.length === 0 ? keeps(goes, last.current, held) : goes
    const calls = seen.spreads ? calledIn(parts, items, seen.things) : []
    dresses(parts.root, { laid, items, tabs: on.tabs, calls })
    names(parts.root, laid.rest)
    on.lays(laid, items, first.current)
    follows.current([...items.map(({ el }) => el), parts.her, parts.margin])
    first.current = false
    last.current = laid
  }, [refs, phone])
  follows.current = useSizes(lays)
  useLayoutEffect(() => {
    const parts = partsOf(refs)
    if (!parts || hidden) return undefined
    const on = new Stage(parts, { ...REST, loud })
    stage.current = on
    first.current = true
    const sizes = new ResizeObserver(lays)
    sizes.observe(parts.root)
    const forgets = followsFoot(parts.foot, lays)
    parts.her.addEventListener('pointerleave', lays)
    void document.fonts.ready.then(lays)
    return () => {
      sizes.disconnect()
      forgets()
      parts.her.removeEventListener('pointerleave', lays)
      on.stop()
      stage.current = null
    }
  }, [refs, hidden, lays])
  useEffect(() => stage.current?.evening(evening), [evening, hidden])
  useLayoutEffect(() => {
    stage.current?.tells({ mode, near, ...toldOf(self), glad })
    lays()
  })
  return useMemo(() => ({ refs, stage, last, lays }), [refs, lays])
}
