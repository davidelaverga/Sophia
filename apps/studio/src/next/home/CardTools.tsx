// What Home draws on each card beside the card's own presses (GUARANTEES.md 11 and 12): a small "about this card"
// button that opens one line saying why the card stands there, and the corrections the person may make (pin, move, not
// this); a grip to drag it by; and the marks "Pinned" and "new". It takes no room in the card: it sits on the card's
// top edge. The words are in home-view.ts and why.ts; what each press does is the caller's.
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { itemsFor } from './card-tools.ts'
import type { CardTool, ToolAct } from './card-tools.ts'
import { DRAG_HINT, MORE_LABEL, NEW_MARK, PINNED_MARK, WHY_LABEL } from './home-view.ts'

const Dots = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden focusable="false">
    <circle cx="3" cy="8" r="1.4" fill="currentColor" />
    <circle cx="8" cy="8" r="1.4" fill="currentColor" />
    <circle cx="13" cy="8" r="1.4" fill="currentColor" />
  </svg>
)

const Grip = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden focusable="false">
    {[5, 11].flatMap((x) =>
      [3, 8, 13].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />),
    )}
  </svg>
)

const GAP = 6
const EDGE = 12

type Place = { top: number; right: number } | { bottom: number; right: number }

/**
 * Where the opened panel stands: under its button, its right edge on the button's; over the button when there is no
 * room under it. Kept inside the window either way.
 */
function placeBy(anchor: HTMLElement, width: number, height: number): Place {
  const box = anchor.getBoundingClientRect()
  // On a phone a card may stand half out of its row: the panel then stops at the window's edge, on either side.
  const right = Math.max(EDGE, Math.min(window.innerWidth - box.right, window.innerWidth - width - EDGE))
  const under = box.bottom + GAP
  if (under + height <= window.innerHeight - EDGE || box.top - GAP - height < EDGE) return { top: under, right }
  return { bottom: window.innerHeight - box.top + GAP, right }
}

interface PanelProps {
  anchor: HTMLElement
  tool: CardTool
  onAct: (act: ToolAct) => void
  /** `back` puts the focus on the button again (Esc, a press); a press elsewhere leaves it where it went. */
  onClose: (back: boolean) => void
}

/** Closes the panel on a press outside it, and keeps it by its button while the page scrolls or the window changes. */
function usePlace(
  panel: React.RefObject<HTMLDivElement | null>,
  anchor: HTMLElement,
  onClose: (back: boolean) => void,
) {
  const [at, setAt] = useState<Place>(() => placeBy(anchor, 0, 0))
  useLayoutEffect(() => {
    const stand = () => setAt(placeBy(anchor, panel.current?.offsetWidth ?? 0, panel.current?.offsetHeight ?? 0))
    const away = (event: Event) => {
      const where = event.target
      if (where instanceof Node && (panel.current?.contains(where) || anchor.contains(where))) return
      onClose(false)
    }
    stand()
    document.addEventListener('pointerdown', away, true)
    window.addEventListener('resize', stand)
    window.addEventListener('scroll', stand, true)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      window.removeEventListener('resize', stand)
      window.removeEventListener('scroll', stand, true)
    }
  }, [panel, anchor, onClose])
  return at
}

/** The opened panel: the "why this" line, then the menu. Drawn on Home itself, so no card's edge or scroll clips it. */
function Panel({ anchor, tool, onAct, onClose }: PanelProps) {
  const panel = useRef<HTMLDivElement>(null)
  const whyId = useId()
  const items = itemsFor(tool)
  const at = usePlace(panel, anchor, onClose)
  useLayoutEffect(() => {
    const first = panel.current?.querySelector<HTMLElement>('[role="menuitem"]')
    ;(first ?? panel.current)?.focus({ preventScroll: true })
  }, [])
  const onKeyDown = (event: ReactKeyboardEvent) => {
    const all = [...(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const here = all.findIndex((item) => item === document.activeElement)
    if (event.key === 'Escape') onClose(true)
    else if (event.key === 'Tab') onClose(true)
    else if (event.key === 'ArrowDown') all[(here + 1) % all.length]?.focus()
    else if (event.key === 'ArrowUp') all[(here - 1 + all.length) % all.length]?.focus()
    else return
    event.preventDefault()
    event.stopPropagation()
  }
  const host = anchor.closest('[data-next]') ?? document.body
  return createPortal(
    <div
      ref={panel}
      className="vh-pop"
      data-pop={tool.id}
      style={at}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      // With nothing to choose it is not a menu: only the line, named and read as the focus reaches it.
      {...(items.length === 0 && { role: 'dialog', 'aria-label': MORE_LABEL, 'aria-describedby': whyId })}
    >
      <p id={whyId} className="vh-why" data-why>
        <span className="vh-why-label">{WHY_LABEL}</span>
        {tool.why}
      </p>
      {items.length > 0 && (
        <div className="vh-menu" role="menu" aria-label={MORE_LABEL} aria-describedby={whyId}>
          {items.map((item) => (
            <button
              key={item.act}
              type="button"
              role="menuitem"
              className="vh-item"
              tabIndex={-1}
              onClick={() => onAct(item.act)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>,
    host,
  )
}

export interface CardToolsProps {
  tool: CardTool
  /** What the card says, so its button is told apart from the others'. */
  name: string
  onAct: (act: ToolAct, id: string) => void
}

export function CardTools({ tool, name, onAct }: CardToolsProps) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback((back: boolean) => {
    setOpen(false)
    if (back) button.current?.focus()
  }, [])
  const act = (what: ToolAct) => {
    close(what !== 'aside')
    onAct(what, tool.id)
  }
  const drags = !tool.held && tool.group.length > 1
  return (
    <>
      {tool.pinned && (
        <span className="vh-mark" data-mark="pinned">
          {PINNED_MARK}
        </span>
      )}
      {tool.fresh && (
        <span className="vh-mark" data-mark="new">
          {NEW_MARK}
        </span>
      )}
      {drags && (
        <span className="vh-grip" draggable data-grip={tool.id} title={DRAG_HINT} aria-hidden>
          <span className="vh-face">
            <Grip />
          </span>
        </span>
      )}
      <button
        ref={button}
        type="button"
        className="vh-more"
        data-more={tool.id}
        aria-label={`${MORE_LABEL}: ${name}`}
        aria-haspopup={itemsFor(tool).length > 0 ? 'menu' : 'dialog'}
        aria-expanded={open}
        onClick={() => setOpen((on) => !on)}
      >
        <span className="vh-face">
          <Dots />
        </span>
      </button>
      {open && button.current && <Panel anchor={button.current} tool={tool} onAct={act} onClose={close} />}
    </>
  )
}
