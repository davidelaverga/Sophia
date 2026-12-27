// Real photos of what they want to see (live/see.mjs): Google's own card of the place, with the photos and the website it has, and photos
// from Wikimedia Commons, each with who took it and how it may be shown. Nothing here is painted, and where none is found, that is said.
import { adds, hers, note, opens, removes, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { make, Sheet } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'
import { ask, type Photo, type Seeing } from './live-ask.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { loadsPlaces } from './live-trip-map.ts'

const NOTHING: Seeing = { name: '', town: '', wish: '', place: '', url: '', photos: [] }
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
    this.name = `Photos of ${is.name}`
    this.el.setAttribute('aria-label', this.name)
    this.heading.textContent = is.name
    this.sub.textContent = is.town
    this.all.replaceChildren(...is.photos.map((photo) => this.photoIn(photo)))
    this.foot.replaceChildren(
      ...(is.photos.length > 0
        ? ['Photos from ', out('https://commons.wikimedia.org/', 'Wikimedia Commons'), '. ']
        : []),
      ...(is.url === '' ? [] : [out(is.url, 'See the place on Google Maps')]),
    )
    this.space.sized()
    await this.putsGoogle(is.place)
    const isAny = this.hasGoogle || is.photos.length > 0
    if (!isAny) this.foot.prepend('No photo of it was found that may be shown here. ')
    this.space.sized()
    return isAny
  }
  private photoIn({ src, wide, tall, says, by, licence, licenceUrl, page, shows }: Photo): HTMLElement {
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
      { 'data-shows': shows },
      out(page, ''),
      make(
        'figcaption',
        {},
        `${says}${shows === 'around' ? ' (nearby)' : ''}. `,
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
  private async putsGoogle(place: string): Promise<void> {
    if (place === this.of) return
    this.of = place
    this.hasGoogle = false
    this.google.hidden = true
    this.google.replaceChildren()
    if (place === '' || !(await loadsPlaces()) || this.of !== place) return
    const { el, ok } = placeCard(place)
    this.google.append(el)
    // It draws itself only where it is seen.
    this.google.hidden = false
    this.space.sized()
    const isThere = await ok
    if (this.of !== place) return
    this.hasGoogle = isThere
    this.google.hidden = !isThere
    if (!isThere) this.google.replaceChildren()
  }
  get inWords(): string {
    const { name, town, photos, url } = this.is
    const its = photos.map(({ says, shows, by }) => `${says}${shows === 'around' ? ' (nearby)' : ''}, by ${by}`)
    return [
      `Real photos of ${[name, town].filter(Boolean).join(', ')}:`,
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
  const its = is.photos.filter(({ shows }) => shows === 'it')
  const around = is.photos.length - its.length
  const what = [
    card.hasGoogle &&
      'Google’s own card of it is there with its photos and its website, but you have not seen those photos: do not describe them',
    its.length > 0 && `these photos show it: ${its.map(({ says }) => says).join('; ')}`,
    around > 0 && `${String(around)} ${around === 1 ? 'shows' : 'show'} only what is around it`,
  ].filter(Boolean)
  const also = isClose ? ' Add in a few words that you can also paint one, if they meant that.' : ''
  saysIt(
    `Real photos of ${is.name} are open in front of them, with who took them. What there is: ${what.join('. ')}. Say in one or two short sentences what they see, and nothing about the photos that is not written here.${also}`,
    `Here’s how ${is.name} really looks.${its.length === 0 && !card.hasGoogle ? ' These show only what is around it.' : ''}${isClose ? ' I can also paint one, if you meant that.' : ''}`,
  )
}
/** None is none: nothing is painted in its place. */
function foundNone(card: LivePhotos, is: Seeing, before: string | null): void {
  note(`Found no photo of ${is.name}`, 'no')
  const link = is.url === '' ? '' : ' The place on Google Maps is a press away on the card.'
  if (is.url === '') {
    removes(card.id)
    if (before !== null) opens(before)
  }
  saysIt(
    `You found no real photo of ${is.name || 'it'} that you may show.${link} Say so honestly in one sentence. Do not offer a painting instead, unless they ask.`,
    `I found no real photo of ${is.name || 'it'} that I can show.${link}`,
  )
}
