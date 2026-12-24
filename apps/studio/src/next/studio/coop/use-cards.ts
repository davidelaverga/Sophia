// Which of the two cards beside the design are open (VP-08 candidate): the conversation, only while a session is under
// way, and Sophia's activity, only while there is an edit to speak of. Esc closes the one opened last, and never ends
// the session.
import { useEffect, useRef, useState } from 'react'

export type Which = 'talk' | 'activity'

/** What the keyboard falls back to when what opened a card is gone: the live element, else the way in. */
const FALLBACK = '[data-coop-live] .vc-state, .vc-enter'

export function useCards(live: boolean, working: boolean) {
  const [open, setOpen] = useState<readonly Which[]>([])
  // A session that starts finds her activity as the small element: nothing opens it but a press.
  const [was, setWas] = useState(live)
  if (was !== live) {
    setWas(live)
    if (live) setOpen((now) => now.filter((w) => w !== 'activity'))
  }
  const root = useRef<HTMLDivElement>(null)
  const may = (which: Which): boolean => (which === 'talk' ? live : working)
  const shown = open.filter(may)
  if (shown.length !== open.length) setOpen(shown)
  const close = (which: Which) => setOpen((now) => now.filter((w) => w !== which))
  const toggle = (which: Which) =>
    setOpen((now) => (now.includes(which) ? now.filter((w) => w !== which) : [...now, which]))
  const top = shown.at(-1)
  useEffect(() => {
    if (!top) return undefined
    const onKey = (event: KeyboardEvent) => {
      const loop = root.current?.closest('.vt-root')
      const from = event.target
      const here = from === document.body || (from instanceof Node && loop?.contains(from) === true)
      if (event.key !== 'Escape' || !here) return
      event.stopPropagation()
      close(top)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [top])
  /** The keyboard back on what opened the card, once the card has gone. */
  const back = (which: Which) => () => {
    const at = root.current
    const to = at?.querySelector<HTMLElement>(`[data-opens="${which}"]`) ?? at?.querySelector<HTMLElement>(FALLBACK)
    to?.focus()
  }
  const [talk, activity] = [shown.includes('talk'), shown.includes('activity')]
  return { root, talk, activity, any: talk || activity, toggle, close, back }
}
