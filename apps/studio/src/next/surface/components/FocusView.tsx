// The card brought forward (design 02 section 1.5): it comes to the centre, larger, from where it stood, and everything
// else is blurred back behind a veil. It is a dialog over the same page, never a page change: Esc, the Close press and a
// press on the veil close it, Tab stays inside it, and the host returns focus to the card's opener.
import { Button, Card as UiCard } from '@sophia/ui'
import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from 'react'
import { useRuntime } from '../runtime-context.ts'
import { Result } from './CardFrame.tsx'
import { CLOSE_WORDS } from './card-view.ts'
import { msOf, startFrom, tabTarget } from './focus-motion.ts'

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

export function FocusView({ title, body, evidence, actions, onClose }: FocusViewProps) {
  const { state, origin } = useRuntime()
  const titleId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const view = useComeForward(origin)
  useEffect(() => heading.current?.focus(), [])
  useEscape(onClose)
  useHoldFocus(view)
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
        <header className="vs-focus-head">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="vs-focus-title">
            {title}
          </h2>
          <Button className="vs-close" aria-describedby={titleId} onClick={onClose}>
            {CLOSE_WORDS}
          </Button>
        </header>
        <div className="vs-body">{body}</div>
        <div className="vs-evidence">{evidence}</div>
        <div className="vs-actions">{actions}</div>
        <Result state={state} />
      </UiCard>
    </>
  )
}
