// Real photos of what they want to see (live/see.mjs): Google's own card of the place, with the photos and the website it has, and photos
// from Wikimedia Commons, each with who took it and how it may be shown. Nothing here is painted, and where none is found, that is said.
import { adds, hers, note, opens, removes, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { make, Sheet } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'
import { hasGoogle, offersGoogleHere } from './live-connected.ts'
import { ask, type Photo, type Seeing } from './live-ask.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { loadsPlaces } from './live-trip-map.ts'

const NOTHING: Seeing = { name: '', town: '', wish: '', place: '', url: '', photos: [], others: [] }
const out = (href: string, says: string): HTMLElement =>
  make('a', { href, target: '_blank', rel: 'noreferrer noopener' }, says)

/** Google's own card of a place: its photos with who took them, its page and its hours, as Google shows them. */
const SHOWN: readonly (readonly [string, Readonly<Record<string, string | boolean>>])[] = [
  ['gmp-place-media', { 'lightbox-preferred': true }],
  ['gmp-place-address', {}],
  ['gmp-place-rating', {}],
  ['gmp-place-website', {}],
  ['gmp-place-opening-hours', {}],
  ['gmp-place-attribution', { 'light-scheme-color': 'gray', 'dark-scheme-color': 'white' }],
]
/** As small as it has to be next to others. */
const SMALL: typeof SHOWN = [
  ['gmp-place-media', {}],
  ['gmp-place-rating', {}],
  ['gmp-place-price', {}],
  ['gmp-place-attribution', { 'light-scheme-color': 'gray', 'dark-scheme-color': 'white' }],
]
const LOADS = 9000
export function placeCard(id: string, isSmall = false): { el: HTMLElement; ok: Promise<boolean> } {
  const el = document.createElement(isSmall ? 'gmp-place-details-compact' : 'gmp-place-details')
  if (isSmall) el.setAttribute('orientation', 'vertical')
  const request = document.createElement('gmp-place-details-place-request')
  request.setAttribute('place', id)
  const shows = document.createElement('gmp-place-content-config')
  for (const [name, has] of isSmall ? SMALL : SHOWN) {
    const one = document.createElement(name)
    for (const [is, value] of Object.entries(has)) one.setAttribute(is, value === true ? '' : String(value))
    shows.append(one)
  }
  el.append(request, shows)
  const ok = new Promise<boolean>((done) => {
    el.addEventListener('gmp-load', () => done(true))
    for (const no of ['gmp-error', 'gmp-requesterror']) el.addEventListener(no, () => done(false))
    setTimeout(() => done(false), LOADS)
  })
  return { el, ok }
}

export class LivePhotos extends Sheet<Seeing> {
  private is: Seeing = NOTHING
  private readonly heading = make('h2')
  private readonly sub = make('p', { class: 'self-sub' })
  private readonly google = make('div', { class: 'live-photos-google', hidden: true })
  private readonly all = make('div', { class: 'live-photos-all' })
  private readonly foot = make('p', { class: 'live-photos-foot' })
  private of = ''
  /** Google's card of it stands there. */
  hasGoogle = false
  /** Those of the archive that show the very thing. */
  its: readonly Photo[] = []

  constructor(on: Space, id: string) {
    super(on, { id, name: 'Photos', file: 'Photos.txt' }, 'live-photos', 920)
    const both = make('div', { class: 'live-photos-both' }, this.google, this.all)
    this.el.append(make('div', { class: 'live-photos-in' }, this.heading, this.sub, both, this.foot))
  }
  get whole(): Seeing {
    return this.is
  }
  /** Whether there is anything to see: known only once Google's card has answered as well. */
  async becomes(is: Seeing): Promise<boolean> {
    this.is = is
    const several = [is, ...is.others].map(({ name }) => name)
    this.name = `Photos of ${several.join(' and ')}`
    this.el.setAttribute('aria-label', this.name)
    this.heading.textContent = several.join(' and ')
    this.sub.textContent = is.town
    this.all.replaceChildren()
    this.foot.replaceChildren(
      ...(is.others.length === 0 && is.photos.some(({ shows }) => shows === 'it')
        ? ['Photos from ', out('https://commons.wikimedia.org/', 'Wikimedia Commons'), '. ']
        : []),
      ...(is.url === '' ? [] : [out(is.url, 'See the place on Google Maps')]),
    )
    this.space.sized()
    await this.putsGoogle([is, ...is.others])
    // What is only around it is not what they asked to see.
    this.its = is.photos.filter(({ shows }) => shows === 'it')
    this.all.replaceChildren(...this.its.map((photo) => this.photoIn(photo)))
    const isAny = this.hasGoogle || this.its.length > 0
    if (!isAny) this.foot.prepend('No photo of it was found that may be shown here. ')
    if (!this.hasGoogle) this.foot.append(...offersGoogleHere())
    this.space.sized()
    return isAny
  }
  private photoIn({ src, wide, tall, says, by, licence, licenceUrl, page }: Photo): HTMLElement {
    const img = make('img', {
      src,
      alt: says,
      width: wide,
      height: tall,
      referrerpolicy: 'no-referrer',
      decoding: 'async',
    })
    const figure = make(
      'figure',
      {},
      out(page, ''),
      make(
        'figcaption',
        {},
        `${says}. `,
        make('small', {}, `Photo: ${by}, `, licenceUrl === '' ? licence : out(licenceUrl, licence)),
      ),
    )
    figure.querySelector('a')?.append(img)
    // One that doesn't come is not shown as a hole.
    img.addEventListener('error', () => {
      figure.remove()
      this.space.sized()
    })
    img.addEventListener('load', () => this.space.sized())
    return figure
  }
  /** Google’s card of each, next to each other where they are several. */
  private async putsGoogle(all: readonly Pick<Seeing, 'name' | 'place'>[]): Promise<void> {
    const of = all.map(({ place }) => place).join(' ')
    if (of === this.of) return
    this.of = of
    this.hasGoogle = false
    this.google.hidden = true
    this.google.replaceChildren()
    const known = all.filter(({ place }) => place !== '')
    if (known.length === 0 || !(await loadsPlaces()) || this.of !== of) return
    const many = all.length > 1
    this.google.toggleAttribute('data-many', many)
    const cards = known.map(({ name, place }) => {
      const { el, ok } = placeCard(place, many)
      const box = make('div', {}, ...(many ? [make('h3', {}, name)] : []), el)
      this.google.append(box)
      return { box, ok }
    })
    // It draws itself only where it is seen.
    this.google.hidden = false
    this.space.sized()
    const there = await Promise.all(
      cards.map(async ({ box, ok }) => {
        const is = await ok
        if (!is) box.remove()
        return is
      }),
    )
    if (this.of !== of) return
    this.hasGoogle = there.includes(true)
    this.google.hidden = !this.hasGoogle
  }
  get inWords(): string {
    const { name, town, others, url } = this.is
    const its = this.its.map(({ says, by }) => `${says}, by ${by}`)
    const names = [[name, town].filter(Boolean).join(', '), ...others.map((one) => one.name)]
    return [
      `Real photos of ${names.join(' and ')}:`,
      this.hasGoogle && 'Google’s own card of the place with its photos, which you have not seen, and its website',
      ...its,
      url !== '' && `On Google Maps: ${url}`,
    ]
      .filter(Boolean)
      .join('\n')
  }

  protected snapshot(): Seeing {
    return this.is
  }
  protected puts(is: Seeing): void {
    void this.becomes(is)
  }
  protected override text(): string {
    return this.inWords
  }
}

let many = 0
const all = (): LivePhotos[] => now().things.filter((one) => one instanceof LivePhotos)
/** What they want to see, as it really is. Where a painting could be meant as well, that is offered in a few words. */
export function wantsPhotos(latest: string, memory: () => string, isClose = false): void {
  orSays(
    'find photos of it',
    () => wantsPhotos(latest, memory, isClose),
    async (a) => {
      hers('check', 'is looking for real photos')
      const is = await waits(a, (signal) => ask('photos', { lines: lines(), latest, memory: memory() }, signal))
      const there = all().find(({ whole }) => whole.name === is.name && whole.town === is.town)
      const card = there ?? new LivePhotos(space, `photos-${String((many += 1))}`)
      if (!there) adds(card)
      const before = now().open
      opens(card.id)
      const hasAny = await waits(a, () => card.becomes(is))
      await untilQuiet(a)
      rest()
      if (!hasAny) return foundNone(card, is, before)
      card.keep('sophia', 'The photos')
      note(`Found real photos of ${is.name}`)
      tellsPhotos(card, is, isClose)
    },
  )
}
function tellsPhotos(card: LivePhotos, is: Seeing, isClose: boolean): void {
  const { its } = card
  const names = [is, ...is.others].map(({ name }) => name).join(' and ')
  const what = [
    card.hasGoogle &&
      'Google’s own card of it is there with its photos and its website, but you have not seen those photos: do not describe them',
    its.length > 0 && `these photos show it: ${its.map(({ says }) => says).join('; ')}`,
  ].filter(Boolean)
  const also = isClose ? ' Add in a few words that you can also paint one, if they meant that.' : ''
  saysIt(
    `Real photos of ${names} are open in front of them, with who took them. What there is: ${what.join('. ')}. Say in one or two short sentences what they see, and nothing about the photos that is not written here.${also}`,
    `Here’s how ${names} really ${is.others.length > 0 ? 'look' : 'looks'}.${isClose ? ' I can also paint one, if you meant that.' : ''}`,
  )
}
/** None is none: nothing is painted in its place. */
function foundNone(card: LivePhotos, is: Seeing, before: string | null): void {
  note(`Found no photo of ${is.name}`, 'no')
  const why = hasGoogle() ? '' : ' Google isn’t connected, and its pictures of places come with it.'
  const link = is.url === '' ? '' : ' The place on Google Maps is a press away on the card.'
  if (is.url === '') {
    removes(card.id)
    if (before !== null) opens(before)
  }
  saysIt(
    `You found no real photo of ${is.name || 'it'} that you may show.${why}${link} Say so honestly in one sentence. Do not offer a painting instead, unless they ask.`,
    `I found no real photo of ${is.name || 'it'} that I can show.${why}${link}`,
  )
}
/** The same ones as before the page was left (live-kept.ts). */
export function photosAgain(is: Seeing): LivePhotos {
  many += 1
  const card = new LivePhotos(space, `photos-${String(many)}`)
  adds(card)
  void card.becomes(is)
  card.keep('sophia', 'As you left it')
  return card
}
