// Which card a person is looking at, by the pointer over it or the focus in it: what stands under the cards answers to it
// (the project's model, features/map/HomeTable.tsx). Moving from one card to the next is one look, not a look away and
// back, so leaving is said a moment later. A card that is opened is the one looked at until it closes. It only tells; it
// changes nothing on the cards.
import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

/** Long enough to cross the space between two cards. */
const LEAVES = 140

const idAt = (target: EventTarget | null): string | null =>
  target instanceof Element ? (target.closest<HTMLElement>('[data-slot]')?.dataset['slot'] ?? null) : null

/** The card whose larger view is open. */
const openIn = (field: HTMLElement) =>
  field.querySelector<HTMLElement>('[data-slot][data-open]')?.dataset['slot'] ?? null

/** Told which card is looked at, and whether it is open. */
export type OnLook = (id: string | null, open: boolean) => void

export function useLook(field: RefObject<HTMLElement | null>, onLook: OnLook | undefined): void {
  const latest = useRef(onLook)
  useEffect(() => {
    latest.current = onLook
  })
  const listens = onLook !== undefined
  useEffect(() => {
    const el = field.current
    if (!el || !listens) return undefined
    let said: string | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let open: string | null = null
    const say = (id: string | null) => {
      clearTimeout(timer)
      if (open !== null || id === said) return
      const tell = () => {
        said = id
        latest.current?.(id, false)
      }
      if (id === null) timer = setTimeout(tell, LEAVES)
      else tell()
    }
    const at = (e: Event) => say(idAt(e.target))
    const away = (e: FocusEvent | PointerEvent) => say(idAt(e.relatedTarget))
    const opened = new MutationObserver(() => {
      const now = openIn(el)
      if (now === open) return
      open = now
      clearTimeout(timer)
      said = now
      latest.current?.(now, now !== null)
    })
    opened.observe(el, { subtree: true, attributes: true, attributeFilter: ['data-open'] })
    el.addEventListener('pointerover', at)
    el.addEventListener('focusin', at)
    el.addEventListener('pointerleave', away)
    el.addEventListener('focusout', away)
    return () => {
      clearTimeout(timer)
      opened.disconnect()
      el.removeEventListener('pointerover', at)
      el.removeEventListener('focusin', at)
      el.removeEventListener('pointerleave', away)
      el.removeEventListener('focusout', away)
    }
  }, [field, listens])
}
