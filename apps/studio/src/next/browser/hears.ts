// What is asked aloud of the pages is done here, and it is said what was done: what was asleep, what stays open and why, and how to have it back (said.ts, rest.ts).
import type { Known } from './driver.ts'
import { saysAll, type Stayed } from './rest.ts'
import { saidOf, type Said } from './said.ts'

export interface Heard {
  /** Whose tab it is, for her to go to before it is done; null where it is of no one page. */
  at: string | null
  does: () => string
}
/** One that stays as it is, and why. */
export interface Stays {
  title: string
  why: string
}
export interface Hears {
  stayed: () => readonly Stayed[]
  readonly here: string | null
  isOf: (id: string) => Known
  shows: (id: string) => void
  stands: (ids: readonly string[]) => void
  sees: (view: 'one' | 'all') => void
  /** Each of those that stayed as they were, and why. */
  sleeps: (ids: readonly string[]) => readonly Stays[]
  shutsAll: (ids: readonly string[]) => readonly Stays[]
  back: () => number
  finds: (text: string) => void
  zooms: (by: number) => void
  steps: (by: number) => void
  begins: () => void
  orders: (is: 'keep' | 'save' | 'again') => void
}
const left = ([one]: readonly Stays[], as: string): string => (one ? ` I left ${one.title} ${as}: ${one.why}.` : '')
const NUMBERS = [
  'No',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
]
/** As it is said aloud. */
const many = (n: number): string => `${NUMBERS[n] ?? String(n)} ${n === 1 ? 'page' : 'pages'}`
const DOES: Readonly<Record<Said['does'], (browser: Hears, said: Said) => string>> = {
  goes: (browser, { ids: [id = ''] }) => {
    const { asleep } = browser.isOf(id)
    browser.shows(id)
    return asleep ? 'It was asleep. Here it is.' : 'Here it is.'
  },
  side: (browser, { ids }) => {
    browser.stands(ids)
    return 'Side by side.'
  },
  sleeps: (browser, { ids }) => {
    const stayed = browser.sleeps(ids)
    const n = ids.length - stayed.length
    return `${n === 0 ? 'None of them can sleep now.' : `${many(n)} asleep.`}${left(stayed, 'awake')}`
  },
  shuts: (browser, { ids }) => {
    const stayed = browser.shutsAll(ids)
    const n = ids.length - stayed.length
    const again = n > 1 ? ' I can bring them back.' : ''
    return `${n === 0 ? 'I closed none.' : `Closed ${many(n).toLowerCase()}.`}${left(stayed, 'open')}${again}`
  },
  back: (browser) => {
    const n = browser.back()
    return n === 0 ? 'There’s nothing to bring back.' : n === 1 ? 'It’s back.' : `They’re back, all ${String(n)}.`
  },
  says: (browser) => saysAll(browser.stayed()),
  all: (browser) => {
    browser.sees('all')
    return saysAll(browser.stayed())
  },
  finds: (browser, { text }) => {
    browser.finds(text)
    const { found } = browser.isOf(browser.here ?? '')
    if (!found) return ''
    return found.of === 0
      ? 'It isn’t on this page.'
      : `It’s here ${found.of === 1 ? 'once' : `${String(found.of)} times`}.`
  },
  zooms: (browser, { by }) => {
    browser.zooms(by)
    return ''
  },
  steps: (browser, { by }) => {
    browser.steps(by)
    return ''
  },
  keeps: (browser) => {
    browser.orders('keep')
    return 'Kept. It’s there when you open a new page.'
  },
  saves: (browser) => {
    browser.orders('save')
    return 'It’s coming down.'
  },
  again: (browser) => {
    browser.orders('again')
    return ''
  },
  begins: (browser) => {
    browser.begins()
    return ''
  },
}
/** Whether that was about the pages, and what it does. */
export function hearsIt(browser: Hears, text: string): Heard | null {
  const said = saidOf(text, { all: browser.stayed(), here: browser.here })
  if (!said) return null
  return { at: said.does === 'goes' ? (said.ids[0] ?? null) : null, does: () => DOES[said.does](browser, said) }
}
