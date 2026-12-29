// How Home's pieces move (docs/plans/home-board.md): each comes in by itself, what is chosen grows out of where it was, and a
// room is come into by its picture. All on the page's own animations: nothing runs while nothing moves.
import { nightNow } from '../../app/night.ts'
import { lapse } from '../../app/spring.ts'
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { gives, herAt, take, type At } from '../../app/passage.ts'

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Goes a little past where it stops, and comes back. */
export const SPRING =
  'linear(0, 0.009, 0.035 2.1%, 0.141, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.017, 1.077, 1.121, 1.149 24.3%, 1.159, 1.163, 1.161, 1.154 29.9%, 1.129 32.8%, 1.051 39.6%, 1.017 43.1%, 0.991, 0.977 51%, 0.974 53.8%, 0.975 57.1%, 0.997 69.8%, 1.003 76.9%, 1.004 83.8%, 1)'
const TAKES = { grows: 720, glides: 900, born: 860, back: 460, room: 640, stays: 1700, fades: 260 }
/** Between one that comes and the next. */
const APART = 80

const MOVES = '[data-moves]'
const isFirst = (one: HTMLElement) => one.classList.contains('hb-lead')
const nameOf = (one: HTMLElement) => one.dataset.moves ?? ''
/** Whatever comes first is one piece, by whatever name: what it holds changes, and it goes on from where it stands. */
const FIRST = 'lead'

/** By its middle, on the board itself. */
export interface Stood {
  x: number
  y: number
  w: number
  h: number
}
type Places = ReadonlyMap<string, Stood>

/** Where it will be, and not where it is on its way there. */
export function stands(one: HTMLElement, board: HTMLElement): Stood {
  const [w, h] = [one.offsetWidth, one.offsetHeight]
  let [x, y] = [w / 2, h / 2]
  for (let up: Element | null = one; up instanceof HTMLElement && up !== board; up = up.offsetParent)
    [x, y] = [x + up.offsetLeft, y + up.offsetTop]
  return { x, y, w, h }
}

const ownMoves = (one: HTMLElement) => one.getAnimations({ subtree: true }).filter((a) => a.id === MOVES)
const moved = (one: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) =>
  one.animate(frames, { ...timing, id: MOVES })

/** From where it is now, on its way or not, to where it stands. */
function goes(one: HTMLElement, was: Stood, to: Stood): void {
  if (Math.abs(was.x - to.x) + Math.abs(was.y - to.y) + Math.abs(was.w - to.w) + Math.abs(was.h - to.h) < 0.5) return
  const { m41, m42, a, d } = new DOMMatrix(getComputedStyle(one).transform)
  for (const old of ownMoves(one)) old.cancel()
  const [x, y] = [was.x + m41 - to.x, was.y + m42 - to.y]
  const [wide, high] = [(was.w * a) / to.w, (was.h * d) / to.h]
  const by = `translate(${px(x)}, ${px(y)}) scale(${String(wide)}, ${String(high)})`
  moved(one, [{ transform: by }, { transform: 'none' }], { duration: TAKES.grows, easing: SPRING })
  // What is about as large as it was only goes there: it is read all the way.
  if (Math.abs(was.w / to.w - 1) < 0.2 && Math.abs(was.h / to.h - 1) < 0.35) return
  for (const inside of one.children)
    inside.animate([{ opacity: 0 }, { opacity: 0, offset: 0.08 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }], {
      duration: TAKES.grows * 0.7,
      easing: 'ease-out',
    })
}

/* ── While one talks with Sophia ── */
const GLIDES = 'glides'
/** It sets out and gets there little by little, and never past it: nobody pressed it, it was asked for. */
export const GLIDE = 'cubic-bezier(0.4, 0.04, 0.1, 1)'
const glidingOf = (one: HTMLElement) => one.getAnimations().find((a) => a.id === GLIDES)
/** With what is on its way where it will be, for as long as it is asked about. */
export function whereItWillBe<T>(board: HTMLElement, asks: () => T): T {
  const all = piecesOf(board).flatMap((one) => glidingOf(one) ?? [])
  const times = all.map(({ currentTime }) => currentTime)
  for (const a of all) a.cancel()
  const is = asks()
  for (const [i, a] of all.entries()) {
    a.play()
    a.currentTime = times[i] ?? null
  }
  return is
}
/**
 * From where it was to where it stands, as wide and as high on the way as it is then: what is in it is as large as it will be from the
 * beginning, and is read all the way. It takes the room it will have, so nothing else moves for it.
 */
function glides(one: HTMLElement, was: Stood, to: Stood): void {
  if (Math.abs(was.x - to.x) + Math.abs(was.y - to.y) + Math.abs(was.w - to.w) + Math.abs(was.h - to.h) < 0.5) return
  const now = glidingOf(one)
  const { m41, m42 } = new DOMMatrix(getComputedStyle(one).transform)
  const [w, h] = now ? [one.offsetWidth, one.offsetHeight] : [was.w, was.h]
  now?.cancel()
  for (const old of ownMoves(one)) old.cancel()
  const [x, y] = [was.x - was.w / 2 - (to.x - to.w / 2) + m41, was.y - was.h / 2 - (to.y - to.h / 2) + m42]
  one.animate(
    [
      { transform: `translate(${px(x)}, ${px(y)})`, width: px(w), height: px(h), marginBottom: px(to.h - h) },
      { transform: 'none', width: px(to.w), height: px(to.h), marginBottom: '0px' },
    ].map((at) => ({ ...at, overflow: 'clip' })),
    { id: GLIDES, duration: TAKES.glides, easing: GLIDE },
  )
  if (Math.abs(w / to.w - 1) < 0.2 && Math.abs(h / to.h - 1) < 0.35) return
  for (const inside of one.children)
    inside.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TAKES.glides * 0.4, easing: 'ease-out' })
}

/** What wasn't there is, where it is: nothing flies as one talks. */
const shows = (one: HTMLElement) =>
  one.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1 }], {
    duration: calm() ? TAKES.fades : TAKES.glides * 0.6,
    easing: GLIDE,
    fill: 'backwards',
  })

const GROWS = 'grows'
/** Where it was, only it holds more now: it grows, or shrinks, from there down, and what is in it goes on being read. */
const holdsMore = (was: Stood | undefined, to: Stood | undefined): boolean =>
  was !== undefined &&
  to !== undefined &&
  Math.abs(was.h - to.h) >= 1 &&
  Math.abs(was.w - to.w) + Math.abs(was.x - to.x) + Math.abs(was.y - was.h / 2 - to.y + to.h / 2) < 1

/** Her light is over the corner of what comes first: only its foot is cut off there. */
const cutOf = (one: HTMLElement): Keyframe =>
  isFirst(one) ? { clipPath: 'inset(-120px -120px 0 -120px)' } : { overflow: 'hidden' }
const growsTo = (one: HTMLElement, was: Stood, to: Stood) =>
  one.animate(
    [was, to].map(({ h }) => ({ height: px(h), ...cutOf(one) })),
    {
      id: GROWS,
      duration: TAKES.grows * 0.7,
      easing: 'cubic-bezier(0.3, 0.7, 0.1, 1)',
    },
  )

/** Still growing as something else came: it is as high as it is seen, and goes on from there. */
function growing(board: HTMLElement, before: Places | null): Places | null {
  if (!before) return null
  const is = new Map(before)
  for (const one of piecesOf(board)) {
    const grows = one.getAnimations().find((a) => a.id === GROWS)
    const at = is.get(nameOf(one))
    if (!grows || !at) continue
    const h = one.offsetHeight
    grows.cancel()
    is.set(nameOf(one), { ...at, y: at.y - at.h / 2 + h / 2, h })
  }
  return is
}

/** What is under one that grows goes down with it by itself. */
const goesWith = (one: HTMLElement, grown: readonly HTMLElement[]): boolean =>
  grown.some(
    (g) =>
      g !== one &&
      g.closest('.hb-col') === one.closest('.hb-col') &&
      (g.compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  )

/** Out of her light and to its place. */
function born(one: HTMLElement, from: Stood, to: Stood, delay: number): void {
  const by = `translate(${px(from.x - to.x)}, ${px(from.y - to.y)}) scale(${String(from.w / to.w)}, ${String(from.h / to.h)})`
  const timing = { duration: TAKES.born, delay, fill: 'backwards' as const }
  for (const old of ownMoves(one)) old.cancel()
  moved(one, [{ transform: by, opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: 'none' }], {
    ...timing,
    easing: SPRING,
  })
  for (const inside of one.children)
    inside.animate([{ opacity: 0 }, { opacity: 0, offset: 0.24 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }], timing)
}

/** A place of the page, on the board. */
function onBoard(board: HTMLElement, { x, y, width, height }: Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>): Stood {
  const [at, larger] = [board.getBoundingClientRect(), board.currentCSSZoom]
  return {
    x: (x + width / 2 - at.x) / larger,
    y: (y + height / 2 - at.y) / larger,
    w: width / larger,
    h: height / larger,
  }
}

/** Where her light is: on her way here, or beside what comes first. */
function lightOf(board: HTMLElement, at: At | null): Stood {
  if (at) return onBoard(board, { x: at.x - at.size / 2, y: at.y - at.size / 2, width: at.size, height: at.size })
  const { x, y, width } = (board.querySelector('.hb-her') ?? board).getBoundingClientRect()
  return onBoard(board, { x, y, width, height: width })
}

/** What is there now that wasn't, each out of her light, one after another. */
export function arrive(board: HTMLElement, came = piecesOf(board), her = herAt()): void {
  // What is in a piece comes with it.
  const each = came.filter((one) => one.offsetWidth > 0 && !came.some((other) => other !== one && other.contains(one)))
  if (each.length === 0) return
  gives()
  const from = lightOf(board, her)
  for (const [nth, one] of each.entries())
    if (calm()) one.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TAKES.fades })
    else born(one, from, stands(one, board), nth * APART)
}

/** Back into her light, each from where it is; done once they are in it. */
export async function goesBack(board: HTMLElement, ones: readonly HTMLElement[], her = herAt()): Promise<void> {
  const to = lightOf(board, her)
  const timing = { duration: calm() ? 0 : TAKES.back, fill: 'forwards' as const }
  const each = ones.map((one) => {
    const at = stands(one, board)
    const by = `translate(${px(to.x - at.x)}, ${px(to.y - at.y)}) scale(${String(to.w / at.w)}, ${String(to.h / at.h)})`
    for (const inside of one.children)
      moved(inside, [{ opacity: 1 }, { opacity: 0, offset: 0.35 }, { opacity: 0 }], timing)
    const frames = [
      { transform: 'none', opacity: 1 },
      { opacity: 1, offset: 0.8 },
      { transform: by, opacity: 0 },
    ]
    return moved(one, frames, { ...timing, easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)' }).finished
  })
  await Promise.allSettled(each)
}

const piecesOf = (board: HTMLElement) => [...board.querySelectorAll<HTMLElement>(MOVES)]
function placesOf(board: HTMLElement): Places {
  const all = piecesOf(board).map((one) => ({ one, at: stands(one, board) }))
  const first = all.find(({ one }) => isFirst(one))
  return new Map([
    ...all.map(({ one, at }) => [nameOf(one), at] as const),
    ...(first ? [[FIRST, first.at] as const] : []),
  ])
}

/** Each from where it stood to where it stands now; what stood nowhere is given back. */
function settles(board: HTMLElement, before: Places, is: Places, quietly: boolean): HTMLElement[] {
  const all = piecesOf(board)
  const stoodAt = (one: HTMLElement) => before.get(nameOf(one)) ?? (isFirst(one) ? before.get(FIRST) : undefined)
  const grown = all.filter((one) => holdsMore(stoodAt(one), is.get(nameOf(one))))
  for (const one of calm() ? [] : all) {
    const [at, to] = [stoodAt(one), is.get(nameOf(one))]
    if (!at || !to || to.w === 0) continue
    if (quietly) {
      glides(one, at, to)
      continue
    }
    if (grown.includes(one)) growsTo(one, at, to)
    else if (!goesWith(one, grown)) goes(one, at, to)
  }
  return all.filter((one) => !stoodAt(one))
}

/**
 * What has the same name before and after goes from the one place to the other, and to its size there. Whatever is in it is
 * read once it is all but as large as it will be. The first time it is told where the way in left each (app/passage.ts), and
 * from then on what wasn't there comes out of her light.
 */
export function useMoves(ref: RefObject<HTMLElement | null>): void {
  const was = useRef<Places | null>(null)
  const talked = useRef(false)
  useLayoutEffect(() => {
    const board = ref.current
    if (!board) return
    const from = was.current ? null : take()
    if (from) {
      board.dataset.brought = ''
      board.closest('main')?.setAttribute('data-arrives', '')
      was.current = new Map([...from].map(([name, rect]) => [name, onBoard(board, rect)]))
    }
    const before = growing(board, was.current)
    was.current = whereItWillBe(board, () => placesOf(board))
    // As a talk is over too, it goes back as it came.
    const quietly = talked.current || board.dataset.talks !== undefined
    talked.current = board.dataset.talks !== undefined
    if (!before) return
    const came = settles(board, before, was.current, quietly)
    if (quietly) for (const one of came) shows(one)
    else if (board.dataset.brought !== undefined) arrive(board, came)
  })
  // The window changed and nothing on the board did: it stands where it now is.
  useLayoutEffect(() => {
    const board = ref.current
    if (!board) return undefined
    const sizes = new ResizeObserver(() => (was.current = whereItWillBe(board, () => placesOf(board))))
    sizes.observe(board)
    return () => sizes.disconnect()
  }, [ref])
}

/** The room is drawn under its picture, from where that was taken: from there one walks in (map/scene/hall.ts). */
const isIn = () => document.querySelector('.room-stage[data-set]') !== null

/** Into a room: it grows out of what was pressed until it is all there is, the page changes under it, and one is there. */
export function goIn(from: HTMLElement, picture: string, go: () => void): void {
  const page = from.closest('main')?.getBoundingClientRect()
  if (!page || calm()) {
    go()
    return
  }
  const at = from.getBoundingClientRect()
  const copy = document.createElement('img')
  copy.className = 'hb-goes-in'
  copy.alt = ''
  copy.src = picture
  // Taken by day, in the evening the room is as the lamps have it; by night it has its own.
  if (from.closest('[data-evening]') && !nightNow()) copy.style.filter = 'brightness(0.86) sepia(0.14)'
  const to = { x: page.x, y: Math.max(0, page.y), w: page.width, h: window.innerHeight - Math.max(0, page.y) }
  Object.assign(copy.style, { left: px(to.x), top: px(to.y), width: px(to.w), height: px(to.h) })
  document.body.append(copy)
  const by = `translate(${px(at.x - to.x)}, ${px(at.y - to.y)}) scale(${String(at.width / to.w)}, ${String(at.height / to.h)})`
  const grows = copy.animate(
    [
      { transform: by, borderRadius: '90px', opacity: 0 },
      { opacity: 1, offset: 0.3 },
      { transform: 'none', borderRadius: '0px', opacity: 1 },
    ],
    { duration: TAKES.room, easing: 'cubic-bezier(0.32, 0.72, 0.16, 1)', fill: 'both' },
  )
  grows.onfinish = () => {
    go()
    const began = performance.now()
    const ready = () => {
      if (!isIn() && performance.now() - began < TAKES.stays) {
        setTimeout(ready, 60)
        return
      }
      copy.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: TAKES.fades,
        easing: 'ease-in-out',
        fill: 'both',
      }).onfinish = () => copy.remove()
    }
    setTimeout(ready, 120)
  }
}
const px = (n: number) => `${n.toFixed(1)}px`

/** How far the pieces go with the pointer, the nearer ones more: enough to be felt and not seen. */
const DEPTH = 7
export function useDepth(board: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = board.current
    if (!el || calm() || !window.matchMedia('(hover: hover)').matches) return undefined
    let [x, y, to, frame, last] = [0, 0, { x: 0, y: 0 }, 0, 0]
    const step = (now: number) => {
      const by = 1 - Math.exp(-(lapse(now, last) / 1000) * 7)
      last = now
      x += (to.x - x) * by
      y += (to.y - y) * by
      el.style.setProperty('--px', `${(x * DEPTH).toFixed(2)}px`)
      el.style.setProperty('--py', `${(y * DEPTH).toFixed(2)}px`)
      frame = Math.abs(to.x - x) + Math.abs(to.y - y) > 0.002 ? requestAnimationFrame(step) : 0
    }
    const move = (e: PointerEvent) => {
      to = { x: 0.5 - e.clientX / window.innerWidth, y: 0.5 - e.clientY / window.innerHeight }
      if (frame !== 0) return
      last = performance.now()
      frame = requestAnimationFrame(step)
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => {
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(frame)
    }
  }, [board])
}
