// How a piece of the browser is built on the page, outside React: it is moved at every frame, and its pages are their own.
type Is = string | number | boolean | null | undefined
export function make<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  attributes: Readonly<Record<string, Is>> = {},
  ...within: readonly (Node | string | null)[]
): HTMLElementTagNameMap[Tag] {
  const el = document.createElement(tag)
  for (const [name, is] of Object.entries(attributes)) {
    if (is === true) el.setAttribute(name, '')
    else if (is !== false && is !== null && is !== undefined) el.setAttribute(name, String(is))
  }
  el.append(...within.filter((one) => one !== null))
  return el
}
const PATHS = {
  back: 'M12 4.8 6.8 10l5.2 5.2',
  on: 'M8 4.8 13.2 10 8 15.2',
  close: 'm6 6 8 8m0-8-8 8',
  all: 'M4 4.6h5v4.8H4zM11 4.6h5v4.8h-5zM4 11.6h5v4.8H4zM11 11.6h5v4.8h-5z',
  sides: 'M3.6 4.8h12.8v10.4H3.6zM10 4.8v10.4',
  wide: 'M11.600 4.800h3.600v3.600M8.400 15.200H4.800v-3.600M15 5l-4 4M5 15l4-4',
  again: 'M15.200 8.200A5.600 5.600 0 1 0 15.600 11.400M15.400 4.600v3.800h-3.800',
  less: 'M4.800 10h10.400',
  up: 'm5 12 5-5 5 5',
  under: 'm5 8 5 5 5-5',
  find: 'M9 4.400a4.600 4.600 0 1 0 0 9.200 4.600 4.600 0 0 0 0-9.200ZM12.400 12.400l3.200 3.200',
  keep: 'M6 4.400h8v11.200l-4-3-4 3z',
  down: 'M10 4.400v7.800M6.600 9l3.400 3.400L13.400 9M5 15.400h10',
  link: 'M8.600 11.400a2.800 2.800 0 0 0 4 0l2-2a2.800 2.800 0 0 0-4-4l-.800.800M11.400 8.600a2.800 2.800 0 0 0-4 0l-2 2a2.800 2.800 0 0 0 4 4l.800-.800',
  lock: 'M6.200 9h7.600v6.200H6.200zM7.800 9V7a2.200 2.200 0 0 1 4.400 0v2',
  file: 'M6 4.400h5.200L14 7.200v8.400H6zM11 4.600v2.800h2.800',
  globe:
    'M10 3.2a6.8 6.8 0 1 0 0 13.6 6.8 6.8 0 0 0 0-13.6ZM3.4 10h13.2M10 3.2c2.1 1.9 3.1 4.2 3.1 6.800s-1 4.9-3.1 6.800c-2.1-1.9-3.1-4.2-3.1-6.800s1-4.9 3.1-6.800Z',
  new: 'M10 4.800v10.400M4.8 10h10.4',
} as const
export type Glyph = keyof typeof PATHS
export function glyph(name: Glyph): HTMLElement {
  const el = make('span', { class: 'br-glyph', 'aria-hidden': 'true' })
  el.innerHTML = `<svg viewBox="0 0 20 20" width="20" height="20"><path d="${PATHS[name]}"/></svg>`
  return el
}
export function press(says: string, what: Glyph, does: () => void): HTMLButtonElement {
  const button = make('button', { type: 'button', class: 'br-press', 'aria-label': says, title: says }, glyph(what))
  button.addEventListener('click', does)
  return button
}
export const isStill = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches
