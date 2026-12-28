// All of a section, with all that can be done there (docs/plans/old-look.md): one large sheet of paper that comes out of «Full view» at the
// room's foot and goes back into it. The room it is of stays behind it, saying nothing, and the foot stays where it is. It isn't a panel: one
// stays in it, and what is opened from it is over it. Only with the pilot's look; without it a section's full view is its own page.
import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { Button, Icon } from '@sophia/ui'
import { useBeside } from '../../app/panel/useBeside.ts'
import { modalOnScreen } from '../../app/shortcuts.ts'

/** The press at the foot it comes out of (map/ProjectMap.tsx); where there is none, as from an address, it comes by itself. */
const PRESS = '.map-as-all'
const press = () => document.querySelector<HTMLElement>(PRESS)
/** What is open over it has Esc first. */
const OVER = '.report-pane, .menu, [role="listbox"]'

/** What one is writing is not left by a key that clears it. */
const isWriting = (at: EventTarget | null) =>
  (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) && at.value !== ''

function useEsc(close: () => void) {
  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    let isOver = false
    // As the key goes down, and not after what is over it has closed by that same key.
    const looks = () => (isOver = modalOnScreen() || document.querySelector(OVER) !== null)
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || isOver || isWriting(e.target)) return
      e.preventDefault()
      latest.current()
    }
    window.addEventListener('keydown', looks, true)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('keydown', looks, true)
      window.removeEventListener('keydown', esc)
    }
  }, [])
}

interface Props {
  name: string
  onClose: () => void
  children: ReactNode
}

export function FullView({ name, onClose, children }: Props) {
  const paper = useRef<HTMLDivElement>(null)
  useBeside(paper, true, press, 'full')
  const close = useCallback(() => {
    // Whoever was in it is back at what they pressed.
    const was = paper.current?.contains(document.activeElement) === true
    onClose()
    if (was) requestAnimationFrame(() => press()?.focus({ preventScroll: true }))
  }, [onClose])
  useEsc(close)
  useEffect(() => {
    if (document.activeElement === press()) paper.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div ref={paper} className="full" role="region" aria-label={`${name}, full view`} tabIndex={-1}>
      <div className="full-roll">{children}</div>
      <Button
        kind="icon"
        size="sm"
        className="full-close"
        aria-label="Close the full view"
        onClick={close}
        tip={{ label: 'Close', keys: 'Esc', side: 'bottom', align: 'end' }}
      >
        <Icon name="close" />
      </Button>
    </div>
  )
}
