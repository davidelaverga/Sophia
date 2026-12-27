// The colours of the cards on the board as it is seen from over the room (tasks-afar.ts): the model's own, a top and its side.
import type { Standing } from '../map-model.ts'

interface CardInk {
  top: string
  side: string
  /** The light at its foot, of what waits for this person or is under way. */
  glow?: string
}

export interface AfarInks {
  ink: string
  paper: string
  shade: string
  family: string
  cards: Record<Standing, CardInk>
}

export function inksFrom(el: Element): AfarInks {
  const is = getComputedStyle(el)
  const of = (name: string, or: string) => is.getPropertyValue(`--vn-color-map-${name}`).trim() || or
  const card = (name: string, top: string, side: string): CardInk => ({
    top: of(name, top),
    side: of(`${name}-side`, side),
  })
  return {
    ink: is.getPropertyValue('--text').trim() || '#1d1b24',
    paper: is.getPropertyValue('--paper').trim() || '#ffffff',
    shade: 'rgb(43 38 60 / 0.3)',
    family: getComputedStyle(document.body).fontFamily,
    cards: {
      yours: { ...card('yours', '#fff4e6', '#cf8f58'), glow: of('you', '#f0a052') },
      moving: { ...card('under-way', '#f3efff', '#8b78dc'), glow: of('sophia', '#6d5bd0') },
      waiting: card('waiting', '#eeecf0', '#aba7b5'),
      stopped: card('stopped', '#dfdde3', '#aaa6b3'),
      planned: card('base', '#fdfcfb', '#bab6c4'),
      done: card('built', '#ffffff', '#aeaabb'),
    },
  }
}
