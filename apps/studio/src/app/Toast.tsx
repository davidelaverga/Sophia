// The toast: one line for a result whose place is not on screen (a note carried away, a room left from elsewhere,
// the padlock shut), with Undo when it can be undone. One at a time for eight seconds, the time left drawn along its
// foot; pointed at or holding the focus, its time waits (docs/plans/toast-holds.md). A new one replaces the last. A
// result whose place stays on screen is said there instead, as the lobby says "Declined … · Let in instead". It rests
// above the floor (--floor), so it never covers the dock or a message bar.
// The words come from the caller's view module. In the pilot's look it comes out of what was pressed, and the time it has left is told by its
// press (next/room-look/notice.css).
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { pressed } from './panel/pressed.ts'
import { grows } from './panel/worn.ts'
import { toastClock, type ToastClock } from './toast-clock.ts'

export interface Notice {
  id: number
  message: string
  undo: (() => void) | null
  /** The words on its press: Undo, unless the notice offers something else (Try again). */
  act: string
  /** The control the focus was on when it appeared: Undo, which goes with the toast, hands the focus back there. */
  from: HTMLElement | null
}

const SHOWN_MS = 8000

/** Where the focus is, when it is on a control (not the page). */
function focused(): HTMLElement | null {
  const at = document.activeElement
  return at instanceof HTMLElement && at !== document.body ? at : null
}

/** Back to `el`, while it is still on screen. */
function handBack(el: HTMLElement | null) {
  if (el?.isConnected && el.getClientRects().length > 0) el.focus({ preventScroll: true })
}

export function useToast() {
  const [notice, setNotice] = useState<Notice | null>(null)
  const next = useRef(0)
  const show = useCallback((message: string, undo?: () => void, act = 'Undo') => {
    next.current += 1
    const id = next.current
    const at = focused()
    // Come while the last notice's own press has the focus: that press stays and is this one's, so its Undo hands the
    // focus back where the last one's would have, never to itself as it goes.
    setNotice((last) => ({
      id,
      message,
      undo: undo ?? null,
      act,
      from: at?.closest('.toast') ? (last?.from ?? null) : at,
    }))
  }, [])
  const hide = useCallback(() => setNotice(null), [])
  return { notice, show, hide }
}

/**
 * The toast's eight seconds, kept by the toast itself (it is what is pointed at): they run from each new notice and
 * wait while it is attended. `data-held` says so to the line along its foot, which waits with them.
 */
function useShownTime(notice: Notice | null, onHide: () => void) {
  const box = useRef<HTMLDivElement>(null)
  const clock = useRef<ToastClock | null>(null)
  // A pointer over it, by its own enter and leave: a finger's tap leaves `:hover` behind on what it touched, even on a
  // computer whose main pointer hovers, and no leave would come to let the time run again.
  const over = useRef(false)
  // The time runs from the notice alone: a caller's `onHide` made anew on a render never starts it over.
  const end = useEffectEvent(onHide)
  useEffect(() => {
    const el = box.current
    if (!notice || !el) return undefined
    const time = toastClock(SHOWN_MS, () => end())
    clock.current = time
    // A notice that comes under the pointer, or while the last one's press has the focus, starts held.
    const held = over.current || el.contains(document.activeElement)
    el.toggleAttribute('data-held', held)
    if (held) time.hold()
    return () => {
      time.cancel()
      clock.current = null
      el.removeAttribute('data-held')
    }
  }, [notice])
  const hold = (on: boolean) => {
    box.current?.toggleAttribute('data-held', on)
    if (on) clock.current?.hold()
    else clock.current?.release()
  }
  const pointer = (on: boolean) => {
    over.current = on
    hold(on || !!box.current?.contains(document.activeElement))
  }
  return { box, hold, pointer, over }
}

/** How long it takes from what was pressed to where it is read, a little past it and back. */
const COMES = { duration: 620, easing: 'cubic-bezier(0.3, 1.24, 0.42, 1)' }
/** It comes out of what was pressed: what happened, and where one hears of it, are one thing. */
function useComes(box: React.RefObject<HTMLDivElement | null>, id: number | undefined) {
  useLayoutEffect(() => {
    const el = box.current
    const from = id === undefined ? null : pressed()
    if (!el || !from || !grows() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const { left, top, width, height } = el.getBoundingClientRect()
    const [x, y] = [from.box.x + from.box.w / 2 - left - width / 2, from.box.y + from.box.h / 2 - top - height / 2]
    el.animate(
      [
        { translate: `${x}px ${y}px`, scale: '0.4' },
        { translate: '0 0', scale: '1' },
      ],
      COMES,
    )
  }, [box, id])
}

export type ShowToast = ReturnType<typeof useToast>['show']

export function Toast({ notice, onHide }: { notice: Notice | null; onHide: () => void }) {
  const { box, hold, pointer, over } = useShownTime(notice, onHide)
  useComes(box, notice?.id)
  return (
    <div
      ref={box}
      className="toast"
      data-shown={notice ? '' : undefined}
      role="status"
      aria-live="polite"
      onPointerEnter={() => pointer(true)}
      onPointerLeave={() => pointer(false)}
      onFocus={() => hold(true)}
      onBlur={(e) => hold(e.currentTarget.contains(e.relatedTarget) || over.current)}
    >
      <span>{notice?.message}</span>
      {notice?.undo && (
        <button
          key={notice.id}
          className="text-button"
          type="button"
          onClick={() => {
            onHide()
            notice.undo?.()
            handBack(notice.from)
          }}
        >
          {notice.act}
        </button>
      )}
      {/* A new notice restarts the line. */}
      <span className="toast-time" key={notice?.id ?? 0} aria-hidden />
    </div>
  )
}
