// One place goes on into the next without a cut (docs/plans/one-canvas.md). What one leaves stays on the page as it was, in a copy nobody
// reads, over what comes, and goes out from there: each piece of Home to the side it is at, anything else as it stands. What comes is
// under it already, on its own way in, and Sophia goes from where she was. Only with the pilot's look. It is of this page and this
// moment. Outside React.
import { grows } from './panel/worn.ts'
import { leftAt, type At } from './passage.ts'

/** What each place has on the page, the first that is seen being where one is. */
const PAGES = {
  board: 'main.vh-home[data-boards]',
  face: '.places[data-face]',
  room: ':is(.shell, .places:not([data-face]))',
} as const
type Kind = keyof typeof PAGES
const KINDS: readonly Kind[] = ['board', 'face', 'room']

/** How long each takes to go, and until when a piece of Home is seen on its way. */
const TAKES = { aside: 520, melts: 300, turns: 200 }
const AWAY = 'cubic-bezier(0.3, 0, 0.5, 1)'
const OUT = 'cubic-bezier(0.3, 0.6, 0.4, 1)'
/** What a copy has nothing of: it would be seen empty; nor of Sophia, where she isn't at her place but goes on from there by herself. */
const EMPTY = 'video, iframe, script, .keys-tip, canvas[data-elsewhere]'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const px = (n: number) => `${n.toFixed(1)}px`

/** The room as it is drawn now, from whoever draws it; and her light, from whoever has it on the page. */
let room: (() => HTMLCanvasElement | null) | null = null
let her: (() => At | null) | null = null
const stands = new Map<HTMLCanvasElement, () => void>()

export function picturesRoom(by: () => HTMLCanvasElement | null): () => void {
  room = by
  return () => {
    if (room === by) room = null
  }
}
export function hasHer(by: () => At | null): () => void {
  her = by
  return () => {
    if (her === by) her = null
  }
}
/** Where she is on the page now, whichever place it is. */
export const herIs = (): At | null => her?.() ?? null
/** A canvas that is drawn on by the card is empty but while it is drawn: this draws it as it stands. */
export function drawsAgain(canvas: HTMLCanvasElement, draw: () => void): () => void {
  stands.set(canvas, draw)
  return () => stands.delete(canvas)
}

/** What is on its way out, from here or from Home (features/personal/face/from-home.ts), is no place one is in. */
const GOING = '[data-leaves], .self-leaves, .self-stays'
const isSeen = (el: HTMLElement) => !el.closest(GOING) && el.checkVisibility()
function here(): { kind: Kind; page: HTMLElement } | null {
  for (const kind of KINDS) {
    const page = [...document.querySelectorAll<HTMLElement>(PAGES[kind])].find(isSeen)
    if (page) return { kind, page }
  }
  return null
}

/** What a copy doesn't have of itself: what is drawn, and what is written in a field. */
function fillsOne(el: Element, to: Element | undefined): void {
  if (el instanceof HTMLTextAreaElement && to instanceof HTMLTextAreaElement) to.value = el.value
  if (!(el instanceof HTMLCanvasElement && to instanceof HTMLCanvasElement)) return
  stands.get(el)?.()
  if (el.width > 0 && el.height > 0) to.getContext('2d')?.drawImage(el, 0, 0)
}
/** Each with its own, and as far down as it was turned. */
export function fills(page: Element, copy: Element): void {
  const to = [...copy.querySelectorAll('*')]
  const is = [...page.querySelectorAll('*')]
  for (const [i, el] of is.entries()) fillsOne(el, to[i])
  for (const [i, el] of is.entries()) if (el.scrollTop > 0) to[i]?.scrollTo(0, el.scrollTop)
}

/** A copy of it where it is, that nobody reads nor presses. */
function copyOf(page: HTMLElement, kind: string): HTMLElement | null {
  const copy = page.cloneNode(true)
  if (!(copy instanceof HTMLElement)) return null
  const { x, y, width, height } = page.getBoundingClientRect()
  copy.inert = true
  copy.ariaHidden = 'true'
  copy.dataset['leaves'] = kind
  for (const el of [copy, ...copy.querySelectorAll('[id]')]) el.removeAttribute('id')
  Object.assign(copy.style, { left: px(x), top: px(y), width: px(width), height: px(height) })
  // It stays as far aside as it was, though what it was aside for goes too.
  const root = getComputedStyle(document.documentElement)
  for (const side of ['--panel-left', '--panel-right'])
    copy.style.setProperty(side, root.getPropertyValue(side) || '0px')
  document.body.append(copy)
  fills(page, copy)
  for (const el of copy.querySelectorAll(EMPTY)) el.remove()
  return copy
}

let gone: (() => void) | null = null
/** The root's mark while something is on its way out: what a place does of its own to go is told by this instead (room-look/one-take.css). */
const MARK = 'take'
/** What comes may still be asked for: what was there stays until it is, and no longer than this. */
const WAITS = 1600
/** A page is there with what stands on it: one's projects, once their rooms are asked for. */
const THERE: Record<Kind, string> = { ...PAGES, room: ':is(.shell, .places:not([data-face]):has(> .ws))' }
const isThere = (kind: Kind) => [...document.querySelectorAll<HTMLElement>(THERE[kind])].some(isSeen)

/** Only the last one is on its way: whoever goes on at once doesn't leave three behind. `begins`, once there is something under it. */
function goes(ones: readonly HTMLElement[], to: Kind, ms: number, begins: () => void): void {
  gone?.()
  const since = performance.now()
  let [timer, frame]: [ReturnType<typeof setTimeout> | undefined, number] = [undefined, 0]
  const done = () => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    for (const one of ones) one.remove()
    if (gone !== done) return
    gone = null
    delete document.documentElement.dataset[MARK]
  }
  gone = done
  document.documentElement.dataset[MARK] = ''
  const looks = () => {
    if (!isThere(to) && performance.now() - since < WAITS) {
      frame = requestAnimationFrame(looks)
      return
    }
    begins()
    timer = setTimeout(done, ms)
  }
  frame = requestAnimationFrame(looks)
}
const melts = (one: Element, duration: number, delay = 0) =>
  one.animate([{ opacity: 1 }, { opacity: 0 }], { duration, delay, easing: OUT, fill: 'both' })

/** What of it is no piece, nor holds one, each as whole as it is. */
const besides = (el: Element): readonly Element[] =>
  [...el.children].flatMap((one) =>
    one.matches('[data-moves]') ? [] : one.querySelector('[data-moves]') ? besides(one) : [one],
  )

/** Home: its pieces to their sides, and its ground open on what is under it. */
function boardGoes(page: HTMLElement, to: Kind): void {
  const copy = copyOf(page, 'board')
  if (!copy) return
  const { x: from, width: all } = page.getBoundingClientRect()
  for (const one of copy.querySelectorAll<HTMLElement>('[data-moves]')) {
    if (one.parentElement?.closest('[data-moves]')) continue
    const { x, width } = one.getBoundingClientRect()
    const by = (x + width / 2 < from + all / 2 ? -1 : 1) * all * 0.34
    const frames = [
      { transform: 'none', opacity: 1 },
      { opacity: 0, offset: 0.7 },
      { transform: `translateX(${px(by)}) scale(0.9)`, opacity: 0 },
    ]
    one.animate(frames, { duration: TAKES.aside, easing: AWAY, fill: 'both' })
  }
  // Its ground is by itself: what is on it is seen on its way after there is something else under it.
  const ground = document.createElement('div')
  ground.dataset['leaves'] = 'ground'
  ground.style.background = getComputedStyle(page).background
  copy.before(ground)
  copy.style.background = 'none'
  goes([copy, ground], to, TAKES.aside, () => {
    for (const one of [ground, ...besides(copy)]) melts(one, TAKES.melts)
  })
}

/** Anything else as it stood, the room with it. */
function standsAndGoes(page: HTMLElement, kind: Kind, to: Kind, ms: number, parts: string | null): void {
  const picture = kind === 'room' ? (room?.() ?? null) : null
  const copy = copyOf(page, kind)
  if (parts && copy) copy.dataset['only'] = ''
  if (picture) {
    picture.dataset['leaves'] = parts ? 'room' : 'over'
    picture.ariaHidden = 'true'
    if (copy) copy.before(picture)
    else document.body.append(picture)
  }
  const ones = [copy, picture].filter((one) => one !== null)
  goes(ones, to, ms, () => {
    for (const one of ones) melts(one, ms)
  })
}

/** Where one goes, as the address says it. */
interface Goes {
  projectId: string | null
  view: string
  place: string
  /** What of all of a person's projects is seen together. */
  all?: string
}
const isHome = (to: Goes) => to.projectId === null && to.place === 'home'
const isPersonal = (to: Goes) => to.projectId === null && to.place === 'personal'
const same = (a: Goes, b: Goes) =>
  a.projectId === b.projectId && (a.projectId === null ? a.place === b.place && a.all === b.all : a.view === b.view)

const kindOf = (to: Goes): Kind => (isHome(to) ? 'board' : isPersonal(to) ? 'face' : 'room')
/** Between Home and one's own space what they have in common is told by the one to the other (features/personal/face/from-home.ts). */
const isTold = (from: Kind, to: Kind) => (from === 'board' && to === 'face') || (from === 'face' && to === 'board')
/** Into a room by its picture, that is all there is to see (features/home/moves.ts). */
const isAPicture = () => document.querySelector('.hb-goes-in') !== null
const isSeenToGo = () => grows() && !calm() && !document.hidden && !isAPicture()

/** The page is about to be another one: what is on it is left as it should be. */
export function leaves(from: Goes, to: Goes): void {
  if (same(from, to) || !isSeenToGo()) return
  const is = here()
  if (!is) return
  const at = herIs()
  if (at) leftAt(at, is.kind)
  const into = kindOf(to)
  if (isTold(is.kind, into)) return
  if (is.kind === 'board') boardGoes(is.page, into)
  // From one section to the next the bar and the foot stay: only what is between them is another.
  else if (is.kind === 'room' && into === 'room') standsAndGoes(is.page, is.kind, into, TAKES.turns, 'section')
  else standsAndGoes(is.page, is.kind, into, TAKES.melts, null)
}
