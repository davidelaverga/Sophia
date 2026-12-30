// What the bar of the browser grows for, under where the address is, one thing at a time: what is meant by what one writes, what can be done with the page that is seen,
// something to look for on it, what a page would like of the person's, and what came down. It is the bar that is larger: nothing is put over the page by itself.
import type { Tab } from './browser.ts'
import type { FileOut, Order } from './driver.ts'
import { glyph, make, press, type Glyph } from './el.ts'
import { sizeOf } from './rest.ts'

export type Grown = 'offers' | 'page' | 'find' | 'asks' | 'files' | 'closed'
export interface Under {
  el: HTMLElement
  is: Grown
  /** Anew, by what is known now. */
  tells: (tab: Tab) => void
}
type Orders = (order: Order) => void

const way = (what: Glyph, says: string, does: () => void): HTMLButtonElement => {
  const button = make('button', { type: 'button', class: 'br-way' }, glyph(what), make('span', {}, says))
  button.addEventListener('click', does)
  return button
}
const says = (button: HTMLElement, text: string): void => {
  const at = button.querySelector('span:last-child')
  if (at && at.textContent !== text) at.textContent = text
}
const hostOf = (address: string): string => address.replace(/^\w+:\/\//u, '').split('/')[0] ?? address

/** Where it goes, a step at a time. */
const [LEAST, MOST, STEP] = [0.5, 2, 0.1]
export const zoomed = (is: number, by: number): number =>
  by === 0 ? 1 : Math.min(MOST, Math.max(LEAST, Math.round((is + by * STEP) * 10) / 10))

/** What can be done with the page one is at. */
export function pageUnder(tab: Tab, does: { orders: Orders; finds: () => void; copies: () => void }): Under {
  let { is } = tab
  const safe = make('p', { class: 'br-safe' }, glyph('lock'), make('span'))
  const keep = way('keep', 'Keep', () => does.orders({ is: 'keep', on: !is.isKept }))
  const copy = way('link', 'Copy the address', () => {
    does.copies()
    says(copy, 'Copied')
  })
  const size = make('button', { type: 'button', class: 'br-size', title: 'As it was made' })
  size.addEventListener('click', () => does.orders({ is: 'zoom', to: 1 }))
  const zoom = (by: number) => () => does.orders({ is: 'zoom', to: zoomed(is.zoom, by) })
  const sizes = make('span', { class: 'br-sizes' }, press('Smaller', 'less', zoom(-1)), size)
  sizes.append(press('Larger', 'new', zoom(1)))
  const uses = make('span', { class: 'br-uses' })
  const ways = make('div', { class: 'br-ways' }, way('find', 'Find on it', does.finds), keep)
  ways.append(
    way('down', 'Save as PDF', () => does.orders({ is: 'save' })),
    copy,
    sizes,
  )
  const tells = (now: Tab) => {
    ;({ is } = now)
    const host = hostOf(now.page.address)
    says(safe, is.isSafe ? `Only ${host} reads what you write here` : `Not safe: others can read what you write here`)
    safe.toggleAttribute('data-not', !is.isSafe)
    says(keep, is.isKept ? 'Kept' : 'Keep')
    keep.ariaPressed = String(is.isKept)
    uses.textContent = is.uses > 0 ? `Uses ${sizeOf(is.uses)}` : ''
    size.textContent = `${String(Math.round(is.zoom * 100))} %`
  }
  tells(tab)
  return { is: 'page', el: make('div', { class: 'br-page' }, safe, uses, ways), tells }
}

/** Something is looked for on it, and is lit there. */
export function findUnder(tab: Tab, orders: Orders, ends: () => void): Under {
  const field = make('input', {
    'aria-label': 'Find on this page',
    placeholder: 'Find on this page',
    autocomplete: 'off',
    spellcheck: 'false',
  })
  const count = make('span', { class: 'br-count', role: 'status' })
  const goes = (by: -1 | 0 | 1) => () => orders({ is: 'find', text: field.value.trim(), by })
  field.addEventListener('input', goes(0))
  const form = make('form', { class: 'br-find' }, glyph('find'), field, count)
  form.append(press('The one before', 'up', goes(-1)), press('The next one', 'under', goes(1)))
  form.append(press('Done', 'close', ends))
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    goes(1)()
  })
  const tells = ({ is: { found } }: Tab) => {
    const none = field.value.trim() === '' || !found
    count.textContent = none ? '' : found.of === 0 ? 'Not on this page' : `${String(found.nth)} of ${String(found.of)}`
  }
  tells(tab)
  return { is: 'find', el: form, tells }
}

/** A page would like something of the person's: it is said by whom, and it is only for now. */
export function asksUnder(tab: Tab, orders: Orders): Under {
  const text = make('p', {})
  const answers = (label: string, yes: boolean) => {
    const button = make('button', { type: 'button', 'data-quiet': !yes }, label)
    button.addEventListener('click', () => orders({ is: 'answer', yes }))
    return button
  }
  const el = make('div', { class: 'br-asks', role: 'alertdialog', 'aria-label': 'The page asks' })
  el.append(
    make('img', { src: tab.page.icon, alt: '' }),
    text,
    answers('Not now', false),
    answers('Only this time', true),
  )
  const tells = ({ page, is }: Tab) => {
    text.replaceChildren(make('strong', {}, hostOf(page.address)), ` would like to ${is.asks}`)
  }
  tells(tab)
  return { is: 'asks', el, tells }
}

/** What came down, the last first: each is opened from here. */
export function filesUnder(files: readonly FileOut[], opens: (id: string) => void): HTMLElement {
  const lines = files.toReversed().map(({ id, name, size, here }) => {
    const is = here < 1 ? `${String(Math.floor(here * 100))} %` : size
    const line = make('button', { type: 'button', class: 'br-row', disabled: here < 1 }, glyph('file'))
    line.append(make('strong', {}, name), make('span', {}, is))
    line.addEventListener('click', () => opens(id))
    return line
  })
  return make('div', { class: 'br-files' }, ...lines)
}
