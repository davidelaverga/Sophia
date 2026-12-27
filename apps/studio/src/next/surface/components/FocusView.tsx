// The card brought forward (design 02 section 1.5): it comes to the centre, larger, from where it stood, and everything
// else is blurred back behind a veil. It is a dialog over the same page, never a page change: Esc, the Close press and a
// press on the veil close it, Tab stays inside it, and the host returns focus to the card's opener. Under a finger it
// can also be dragged down by its head: it follows the finger, and a release far enough or fast enough lets it go on
// down and close, at the speed it was thrown; otherwise it settles back.
import { Button, Card as UiCard } from '@sophia/ui'
import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  RefObject,
} from 'react'
import { useRuntime } from '../runtime-context.ts'
import { Result } from './CardFrame.tsx'
import { CLOSE_WORDS } from './card-view.ts'
import { dragBy, msOf, releaseOf, restMs, speedAt, startFrom, tabTarget } from './focus-motion.ts'

export interface FocusViewProps {
  title: string
  body?: ReactNode
  evidence?: ReactNode
  actions?: ReactNode
  /** Closes it: the spec's `close` action when it bound one, the host's own close when it did not. */
  onClose: () => void
}

/** Esc closes, wherever focus is inside the page while the view is open. */
function useEscape(onClose: () => void) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) latest.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}

const CAN_HOLD_FOCUS = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** Tab goes round inside the view while it is open. */
function keepTab(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab') return
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(CAN_HOLD_FOCUS)]
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const next = tabTarget(items, active, event.shiftKey)
  if (!next) return
  event.preventDefault()
  next.focus()
}

/** Focus that lands outside the view while it is open (a press on the veil's edge, a browser's own shortcut) comes back to it. */
function useHoldFocus(view: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onFocus = (event: FocusEvent) => {
      const el = view.current
      if (el && event.target instanceof Node && !el.contains(event.target)) el.focus()
    }
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [view])
}

/** The view starts over the card it came from and settles into its own place, in the focus time; never under reduced motion. */
function useComeForward(origin: DOMRect | null) {
  const view = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = view.current
    if (!el || typeof el.animate !== 'function') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const from = startFrom(origin, el.getBoundingClientRect())
    const style = getComputedStyle(el)
    const duration = msOf(style.getPropertyValue('--vn-motion-duration-focus'))
    if (!from || duration <= 0) return
    const easing = style.getPropertyValue('--vn-motion-easing-settle').trim() || 'ease-out'
    el.animate([{ transform: from }, { transform: 'none' }], { duration, easing })
  }, [origin])
  return view
}

const DRAG = '--vs-drag'

interface Moment {
  y: number
  t: number
}

/** What a release does to the view: back where it was, or on down at the speed it was thrown, then closed. */
function released(
  el: HTMLElement,
  was: { start: Moment; moves: readonly Moment[]; last: Moment },
  do_: { tokenMs: (name: string) => number; after: (ms: number, then: () => void) => void; onClose: () => void },
) {
  const dy = was.last.y - was.start.y
  const speed = speedAt(was.moves, was.last)
  if (releaseOf(dy, speed, el.offsetHeight) === 'settle') {
    el.dataset['settling'] = ''
    el.style.setProperty(DRAG, '0px')
    do_.after(do_.tokenMs('--vn-motion-duration-enter'), () => delete el.dataset['settling'])
    return
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return do_.onClose()
  const least = do_.tokenMs('--vn-motion-duration-press')
  const ms = restMs(window.innerHeight - dy, speed, least, do_.tokenMs('--vn-motion-duration-focus'))
  el.dataset['leaving'] = ''
  el.style.setProperty('transition-duration', `${String(ms)}ms`)
  el.style.setProperty(DRAG, `${String(window.innerHeight)}px`)
  do_.after(ms, do_.onClose)
}

/**
 * The view dragged down by its head under a finger (a mouse has the Close press and the veil). Each move puts the view
 * where the finger is; the release decides by focus-motion.ts. The view's own sheet draws the settle and the leaving
 * (`data-settling`, `data-leaving`); the close is by timer, so it never waits on an animation that a hidden page
 * would not run.
 */
function useDragDown(view: RefObject<HTMLElement | null>, onClose: () => void) {
  const drag = useRef<{ start: Moment; moves: Moment[] } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  const tokenMs = (name: string) => {
    const el = view.current
    return el ? msOf(getComputedStyle(el).getPropertyValue(name)) : 0
  }
  const after = (ms: number, then: () => void) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(then, ms)
  }
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    const pressed = e.target instanceof Element ? e.target.closest('button, a') : null
    if (e.pointerType === 'mouse' || pressed || !view.current) return
    const now = { y: e.clientY, t: e.timeStamp }
    drag.current = { start: now, moves: [now] }
    e.currentTarget.setPointerCapture(e.pointerId)
    delete view.current.dataset['settling']
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const el = view.current
    if (!drag.current || !el) return
    // The last few moves are enough to read the speed of the release (focus-motion.ts, speedAt).
    drag.current.moves = [...drag.current.moves.slice(-7), { y: e.clientY, t: e.timeStamp }]
    el.dataset['dragging'] = ''
    el.style.setProperty(DRAG, `${String(dragBy(e.clientY - drag.current.start.y))}px`)
  }
  /** The finger lets go where and when it does; a drag the browser takes away ends where it last was, at rest. */
  const end = (el: HTMLElement, last: Moment | null) => {
    const was = drag.current
    drag.current = null
    if (!was) return
    delete el.dataset['dragging']
    const at = was.moves.at(-1) ?? was.start
    released(el, { ...was, last: last ?? { y: at.y, t: Infinity } }, { tokenMs, after, onClose })
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    if (view.current) end(view.current, { y: e.clientY, t: e.timeStamp })
  }
  const onPointerCancel = () => {
    if (view.current) end(view.current, null)
  }
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel }
}

export function FocusView({ title, body, evidence, actions, onClose }: FocusViewProps) {
  const { state, origin, art, more } = useRuntime()
  const titleId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const view = useComeForward(origin)
  useEffect(() => heading.current?.focus(), [])
  useEscape(onClose)
  useHoldFocus(view)
  const grip = useDragDown(view, onClose)
  return (
    <>
      <div className="vs-veil" data-veil onClick={onClose} />
      <UiCard
        as="section"
        ref={view}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        className="vs-card vs-focus"
        data-focus
        aria-labelledby={titleId}
        onKeyDown={keepTab}
      >
        <div className="vs-grip" data-grip {...grip}>
          <span className="vs-grab" aria-hidden />
          <header className="vs-focus-head">
            <h2 id={titleId} ref={heading} tabIndex={-1} className="vs-focus-title">
              {title}
            </h2>
            <Button className="vs-close" aria-describedby={titleId} onClick={onClose}>
              {CLOSE_WORDS}
            </Button>
          </header>
        </div>
        {art !== null && art !== undefined && (
          <div className="vs-art" aria-hidden>
            {art}
          </div>
        )}
        <div className="vs-body">{body}</div>
        <div className="vs-evidence">{evidence}</div>
        {more !== null && more !== undefined && <div className="vs-more">{more}</div>}
        <div className="vs-actions">{actions}</div>
        <Result state={state} />
      </UiCard>
    </>
  )
}
