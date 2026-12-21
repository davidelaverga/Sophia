// Reordering by dragging (GUARANTEES.md 11): a card is taken by its grip and dropped on another it may trade places
// with. The field hears the drag once for all its cards; the keyboard has "Move earlier" and "Move later" for the same
// thing. Only a card's id travels with the drag, and it stays in this page.
import { useMemo, useRef } from 'react'
import type { DragEvent } from 'react'

const slotOf = (target: EventTarget): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>('.vs-slot[data-slot]') : null

export interface DragOrder {
  onDragStart: (event: DragEvent) => void
  onDragOver: (event: DragEvent) => void
  onDrop: (event: DragEvent) => void
  onDragEnd: () => void
}

interface Held {
  id: string | null
  from: HTMLElement | null
  over: HTMLElement | null
}

/** `canDrop(dragged, over)` says whether the two may trade places; `onMove(dragged, over)` does it. */
export function useDragOrder(
  canDrop: (dragged: string, over: string) => boolean,
  onMove: (dragged: string, over: string) => void,
): DragOrder {
  const held = useRef<Held>({ id: null, from: null, over: null })
  const latest = useRef({ canDrop, onMove })
  latest.current = { canDrop, onMove }
  return useMemo(() => {
    const hover = (slot: HTMLElement | null) => {
      if (held.current.over === slot) return
      held.current.over?.removeAttribute('data-drop')
      slot?.setAttribute('data-drop', '')
      held.current.over = slot
    }
    const end = () => {
      hover(null)
      held.current.from?.removeAttribute('data-dragging')
      held.current = { id: null, from: null, over: null }
    }
    /** The slot under the pointer, when the dragged card may be dropped on it. */
    const target = (event: DragEvent): HTMLElement | null => {
      const slot = slotOf(event.target)
      const { id } = held.current
      const over = slot?.dataset['slot']
      return slot && id !== null && over !== undefined && latest.current.canDrop(id, over) ? slot : null
    }
    return {
      onDragStart(event) {
        const grip = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-grip]') : null
        const from = grip ? slotOf(grip) : null
        if (!grip || !from) return
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', '')
        const card = grip.closest('.vs-card')
        if (card) event.dataTransfer.setDragImage(card, 24, 24)
        from.setAttribute('data-dragging', '')
        held.current = { id: grip.dataset['grip'] ?? null, from, over: null }
      },
      onDragOver(event) {
        const slot = target(event)
        hover(slot)
        if (!slot) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
      },
      onDrop(event) {
        const slot = target(event)
        const { id } = held.current
        const over = slot?.dataset['slot']
        end()
        if (id === null || over === undefined) return
        event.preventDefault()
        latest.current.onMove(id, over)
      },
      onDragEnd: end,
    }
  }, [])
}
