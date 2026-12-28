// The pages something is from, or that they asked for: each with its address, to be pressed. What she looked up at one is kept here as well,
// so that an address is never only said aloud.
import { adds, asks, hers, note, nowSays, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { make, Sheet } from '../src/next/self/things/thing.ts'
import { asksLong, type Page } from './live-ask.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { LivePhotos } from './live-photos.ts'
import { LivePlan } from './live-plan-card.ts'
import { LiveTrip } from './live-trip-card.ts'

export interface Kept extends Page {
  /** What it says of what they asked. */
  says: string
}
export const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./u, '')

export class LivePages extends Sheet<readonly Kept[]> {
  private all: readonly Kept[] = []
  private readonly list = make('ul', { class: 'live-pages-all' })
  constructor() {
    super(space, { id: 'pages', name: 'Pages I found', file: 'Pages.txt' }, 'live-pages', 620)
    this.el.append(make('div', { class: 'live-pages-in' }, make('h2', {}, 'Pages I found'), this.list))
  }
  get pages(): readonly Kept[] {
    return this.all
  }
  /** The newest first, each once. */
  takes(page: Kept): void {
    this.all = [page, ...this.all.filter(({ url }) => url !== page.url)].slice(0, 12)
    this.fills()
  }
  private fills(): void {
    const rows = this.all.map(({ name, url, says }) =>
      make(
        'li',
        {},
        make(
          'a',
          { href: url, target: '_blank', rel: 'noreferrer noopener' },
          name || hostOf(url),
          make('small', {}, hostOf(url)),
        ),
        says === '' ? null : make('p', {}, says),
      ),
    )
    this.list.replaceChildren(...rows)
    this.space.sized()
  }
  get inWords(): string {
    return `Pages you found: ${this.all.map(({ name, url, says }) => `${name || hostOf(url)} (${hostOf(url)})${says === '' ? '' : `: ${says}`}`).join('; ')}`
  }
  protected snapshot(): readonly Kept[] {
    return this.all
  }
  protected puts(is: readonly Kept[]): void {
    this.all = is
    this.fills()
  }
  protected override text(): string {
    return this.all.map(({ name, url, says }) => [name, url, says].filter(Boolean).join('\n')).join('\n\n')
  }
}
/** Kept with the others; it lies on the table, and what is open stays open. */
export function keepsPage(page: Kept): LivePages {
  const there = now().things.find((one) => one instanceof LivePages)
  const is = there ?? new LivePages()
  is.takes(page)
  if (!there) adds(is)
  is.keep('sophia', `Found ${page.name || hostOf(page.url)}`)
  return is
}

const wordsOf = (name: string): string[] => name.toLowerCase().match(/\p{L}{4,}/gu) ?? []
/** The page that tells of something, by what it is called and where it is; empty where none of them does. */
export function pageOf(name: string, place: string): string {
  const pages = now().things.find((one) => one instanceof LivePages)?.pages ?? []
  const tells = (words: readonly string[]) =>
    words.length === 0
      ? undefined
      : pages.find((page) => words.every((word) => `${page.name} ${page.says}`.toLowerCase().includes(word)))
  return (tells(wordsOf(place)) ?? tells(wordsOf(name)))?.url ?? ''
}
/** Where a browser lets nothing be opened but by a press, a word aloud isn't one. */
const isPressed = (): boolean => navigator.userActivation.isActive
export function offersPage(page: Page): void {
  const goes = (): void => {
    if (isPressed()) {
      window.open(page.url, '_blank', 'noopener,noreferrer')
      note(`You opened ${hostOf(page.url)}`)
      return rest()
    }
    offersPage(page)
    saysIt(
      `The browser opens a page only when they press it themselves: “Open ${hostOf(page.url)}” is there below. Say so in one short sentence.`,
      `Press “Open ${hostOf(page.url)}”: your browser opens a page only with a press.`,
    )
  }
  asks([
    { label: `Open ${hostOf(page.url)}`, run: goes },
    { label: 'Not now', quiet: true, run: rest },
  ])
}

/** Every address that is known already, by what it is the page of. */
export function pagesKnown(): Page[] {
  const some = now().things.flatMap((one): Page[] => {
    if (one instanceof LivePages) return one.pages.map(({ name, url }) => ({ name, url }))
    if (one instanceof LivePhotos)
      return one.whole.url === '' ? [] : [{ name: `${one.whole.name} on Google Maps`, url: one.whole.url }]
    if (!(one instanceof LivePlan)) return []
    const { found, blocks } = one.whole
    const spots = one instanceof LiveTrip ? (one.compared?.spots ?? []) : []
    return [
      ...found.places.map(({ name, source }) => ({ name, url: source })),
      ...blocks.map(({ name, source }) => ({ name, url: source })),
      ...spots.flatMap(({ name, source, newsSource }) => [
        { name, url: source },
        { name: `${name}, the news of now`, url: newsSource },
      ]),
    ]
  })
  return [...new Map(some.filter(({ url }) => URL.canParse(url)).map((one) => [one.url, one])).values()].slice(0, 40)
}
/** They want the page itself: it is found, and a press opens it. */
export function wantsPage(latest: string, memory: () => string): void {
  orSays(
    'find the page',
    () => wantsPage(latest, memory),
    async (a) => {
      hers('check', 'is finding the page')
      const asked = { lines: lines(), latest, memory: memory(), pages: pagesKnown() }
      const is = await waits(a, (signal) =>
        asksLong('site', asked, ({ page }) => page && nowSays(`is reading ${page}`), signal),
      )
      await untilQuiet(a)
      rest()
      if (!is.found) {
        note(`Didn’t find the page: ${is.name}`, 'no')
        return saysIt(
          `You did not find a page for that: ${is.name}. Say so honestly in one sentence.`,
          `I didn’t find a page for that.`,
        )
      }
      const card = keepsPage({ name: is.name, url: is.url, says: '' })
      note(`Found the page: ${hostOf(is.url)}`)
      if (now().open === null) opens(card.id)
      offersPage(is)
      const whose = is.isOfficial ? '' : ' It is not their own page, but somebody else’s about it: say that as well.'
      saysIt(
        `You found the page: ${is.name}, at ${hostOf(is.url)}. The link is in front of them, and a press opens it. Say so in one short sentence.${whose}`,
        `Here it is: ${is.name}, at ${hostOf(is.url)}.${is.isOfficial ? '' : ' It’s not their own page.'}`,
      )
    },
  )
}
