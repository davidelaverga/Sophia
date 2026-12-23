// How Home's pieces move (docs/plans/home-board.md): each comes in by itself, what is chosen grows out of where it was, and a
// room is come into by its picture. All on the page's own animations: nothing runs while nothing moves.
import { useLayoutEffect, useRef, type RefObject } from 'react'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Goes a little past where it stops, and comes back. */
const SPRING =
  'linear(0, 0.009, 0.035 2.1%, 0.141, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.017, 1.077, 1.121, 1.149 24.3%, 1.159, 1.163, 1.161, 1.154 29.9%, 1.129 32.8%, 1.051 39.6%, 1.017 43.1%, 0.991, 0.977 51%, 0.974 53.8%, 0.975 57.1%, 0.997 69.8%, 1.003 76.9%, 1.004 83.8%, 1)'
const TAKES = { grows: 720, room: 640, stays: 1700, fades: 260 }

/** As large, but for a line more or less. */
const alike = (a: DOMRect, b: DOMRect) => Math.abs(a.width - b.width) < 2 && Math.abs(a.height / b.height - 1) < 0.35

type Rects = ReadonlyMap<string, DOMRect>
const MOVES = '[data-moves]'

function goes(one: HTMLElement, from: DOMRect, to: DOMRect, larger: number): void {
  if (Math.abs(from.x - to.x) < 1 && Math.abs(from.y - to.y) < 1) return
  const by = `translate(${String((from.x - to.x) / larger)}px, ${String((from.y - to.y) / larger)}px) scale(${String(from.width / to.width)}, ${String(from.height / to.height)})`
  one.animate([{ transform: by }, { transform: 'none' }], { duration: TAKES.grows, easing: SPRING })
  // What is as large as it was only goes there: it is read all the way.
  if (alike(from, to)) return
  for (const inside of one.children)
    inside.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], {
      duration: TAKES.grows * 0.7,
      easing: 'ease-out',
    })
}

/**
 * What has the same name before and after goes from the one place to the other, and to its size there. Whatever is in it is
 * read once it is all but as large as it will be.
 */
export function useMoves(board: RefObject<HTMLElement | null>, when: unknown): void {
  const was = useRef<Rects>(new Map())
  const last = useRef(when)
  useLayoutEffect(() => {
    const el = board.current
    if (!el) return
    const all = [...el.querySelectorAll<HTMLElement>(MOVES)]
    const is = new Map(all.map((one) => [one.dataset.moves ?? '', one.getBoundingClientRect()]))
    // What is measured is as large as the board is shown; what moves it is not.
    const larger = el.currentCSSZoom
    if (last.current !== when && !calm())
      for (const one of all) {
        const [from, to] = [was.current.get(one.dataset.moves ?? ''), is.get(one.dataset.moves ?? '')]
        if (from && to) goes(one, from, to, larger)
      }
    last.current = when
    was.current = is
  })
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
  // It was taken by day: in the evening the room is as the lamps have it.
  if (from.closest('[data-evening]')) copy.style.filter = 'brightness(0.86) sepia(0.14)'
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
      const by = 1 - Math.exp(-(Math.min(50, now - last) / 1000) * 7)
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
