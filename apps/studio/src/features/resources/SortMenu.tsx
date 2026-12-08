// The tiles' order, at the toolbar's end: a menu in the app's own look (the kit's, as the account's), not the system's
// list. It opens on the order in use, the arrows move through the others, Enter or a press chooses, and Escape gives
// the focus back to its button (usePopover). It offers the orders its view can keep (every one, unless told).
import { useEffect, useLayoutEffect, useState } from 'react'
import { Button, Icon, MENU, Menu, MenuItem, usePopover, type Popover } from '@sophia/ui'
import { ORDER_LABEL, ORDERS, type Order } from './order.ts'

interface Props {
  order: Order
  onChange: (order: Order) => void
  /** The orders offered, in this order; all of them when absent. */
  orders?: readonly Order[] | undefined
}

/** A return to a shorter menu can clip the item that already has focus, even without a new key press. */
function keepFocusedOptionVisible(panel: HTMLElement) {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !panel.contains(active)) return
  const option = active.getBoundingClientRect()
  const top = panel.getBoundingClientRect().top + panel.clientTop
  const bottom = top + panel.clientHeight
  panel.scrollTop += Math.min(0, option.top - top) + Math.max(0, option.bottom - bottom)
}

/** Prefer the kit's usual gap below, then above. When neither side fits, keep the menu inside the list. */
function positionInList(list: HTMLElement, anchor: HTMLElement, panel: HTMLElement, close: () => void) {
  if (!list.nextElementSibling?.classList.contains('resource-room-row')) {
    panel.style.removeProperty('top')
    panel.style.removeProperty('max-height')
    return
  }
  const viewport = list.getBoundingClientRect()
  const at = anchor.getBoundingClientRect()
  if (at.bottom <= viewport.top || at.top >= viewport.bottom || viewport.height === 0) {
    // When scrolling takes the opener away, stay in the list without jumping back to the hidden control.
    if (panel.contains(document.activeElement)) {
      if (!list.hasAttribute('tabindex')) list.tabIndex = -1
      list.focus({ preventScroll: true })
    }
    close()
    return
  }
  const naturalHeight = panel.scrollHeight + panel.offsetHeight - panel.clientHeight
  const height = Math.min(naturalHeight, list.clientHeight)
  const below = at.bottom + MENU.offset
  const above = at.top - MENU.offset - height
  const preferred = below + height > viewport.bottom && above >= viewport.top ? above : below
  const top = Math.max(viewport.top, Math.min(preferred, viewport.bottom - height))
  panel.style.top = `${top - at.top - anchor.clientTop}px`
  panel.style.maxHeight = `${String(list.clientHeight)}px`
  keepFocusedOptionVisible(panel)
}

function useResourceSortPosition(open: boolean, { panel, wrap }: Popover, setOpen: (open: boolean) => void) {
  useLayoutEffect(() => {
    const list = wrap.current?.closest<HTMLElement>('main[data-content]')
    const menu = panel.current
    const anchor = wrap.current
    if (!open || !list || !menu || !anchor) return undefined

    const place = () => positionInList(list, anchor, menu, () => setOpen(false))
    place()
    const observer = new ResizeObserver(place)
    observer.observe(list)
    observer.observe(anchor)
    const resources = list.querySelector('.resources')
    if (resources) observer.observe(resources)
    list.addEventListener('scroll', place, { passive: true })
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', place)
    }
  }, [open, panel, wrap, setOpen])
}

export function SortMenu({ order, onChange, orders = ORDERS }: Props) {
  const [open, setOpen] = useState(false)
  const menu = usePopover(open, () => setOpen(false))
  useResourceSortPosition(open, menu, setOpen)
  useEffect(() => {
    if (open) menu.panel.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
  }, [open, menu.panel])
  const choose = (o: Order) => {
    menu.opener.current?.focus()
    setOpen(false)
    if (o !== order) onChange(o)
  }
  return (
    <div ref={menu.wrap} className="field quiet resource-sort">
      <Button
        ref={menu.opener}
        kind="ghost"
        size="lg"
        className="resource-sort-button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="resource-sort-label">Sort</span>
        {ORDER_LABEL[order]}
        <Icon name="chevron" size={12} />
      </Button>
      {open && (
        <Menu popover={menu} label="Sort" className="resource-sort-menu">
          {orders.map((o) => (
            <MenuItem key={o} checked={o === order} onClick={() => choose(o)}>
              {ORDER_LABEL[o]}
            </MenuItem>
          ))}
        </Menu>
      )}
    </div>
  )
}
