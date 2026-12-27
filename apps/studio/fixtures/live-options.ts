// Some of a kind next to each other, to choose from: places to stop on the way, restaurants, hotels, products (live/options.mjs). Each has its
// picture, answers the same few questions on the same line as the others, and says what sets it apart. One is taken with a press or by voice,
// and what becomes of it then is up to what it was looked for.
import { adds, hers, note, nowSays, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { make, Sheet } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'
import { asksLong, type Option, type Options, type Tell } from './live-ask.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { keepsPage } from './live-pages.ts'
import { placeCard } from './live-photos.ts'
import { link } from './live-plan-card.ts'
import { loadsPlaces } from './live-trip-map.ts'

type Chosen = (option: Option, card: LiveOptions) => void
interface Is {
  options: Options
  /** The one they took. */
  chosen: string | null
}
const NOTHING: Options = { title: '', seeks: '', kind: 'other', for: 'none', rows: [], options: [] }
/** So wide that each can be read, and all of them still stand next to each other. */
const WIDE: Readonly<Record<number, number>> = { 1: 420, 2: 720, 3: 960 }
const FOUR = 1120
const plain = (name: string): string =>
  name
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

export class LiveOptions extends Sheet<Is> {
  private is: Is = { options: NOTHING, chosen: null }
  private readonly heading = make('h2')
  private readonly sub = make('p', { class: 'self-sub' })
  private readonly all = make('ol', { class: 'live-options-all' })
  private readonly takes: Chosen
  /** Google’s own small card of each place: made once, for each time it is made it is asked for. */
  private readonly google = new Map<string, HTMLElement>()

  constructor(on: Space, id: string, is: Options, takes: Chosen) {
    super(on, { id, name: is.title, file: 'Options.txt' }, 'live-options', WIDE[is.options.length] ?? FOUR)
    this.takes = takes
    this.el.append(make('div', { class: 'live-options-in' }, this.heading, this.sub, this.all))
    this.becomes({ options: is, chosen: null })
  }
  get options(): Options {
    return this.is.options
  }
  get chosen(): Option | null {
    return this.is.options.options.find(({ id }) => id === this.is.chosen) ?? null
  }
  one(id: string | null): Option | null {
    return this.is.options.options.find((o) => o.id === id) ?? null
  }
  /** Pressed or said: it is that one. */
  takesIt(o: Option): void {
    this.takes(o, this)
  }
  chooses(id: string): void {
    this.becomes({ ...this.is, chosen: id })
  }
  private becomes(is: Is): void {
    this.is = is
    const { title, options } = is.options
    this.name = title
    this.el.setAttribute('aria-label', title)
    this.heading.textContent = title
    this.sub.textContent =
      this.chosen === null
        ? 'Press the one you want, or tell me. Only what a page says stands here.'
        : `You took ${this.chosen.name}. Another one is a press away.`
    this.all.style.setProperty('--many', String(options.length))
    this.all.style.setProperty('--rows', String(is.options.rows.length))
    this.all.style.setProperty('--span', String(is.options.rows.length + 6))
    this.all.toggleAttribute('data-four', options.length > 3)
    // What each line is about stands once at its left, where there is room for it.
    const names = is.options.rows.map((row) => make('span', {}, row))
    const labels = make('li', { class: 'live-options-rows', 'aria-hidden': 'true' }, ...names)
    this.all.replaceChildren(labels, ...options.map((o, i) => this.optionIn(o, i)))
    this.space.sized()
  }
  private optionIn(o: Option, i: number): HTMLElement {
    const { rows } = this.is.options
    const isIt = o.id === this.is.chosen
    const press = make(
      'button',
      { type: 'button', 'aria-pressed': isIt ? 'true' : 'false' },
      isIt ? 'This one it is' : this.is.options.for === 'stop' ? 'Stop here' : 'Take this one',
    )
    press.addEventListener('click', () => this.takesIt(o))
    const facts = rows.map((row, n) => {
      const says = o.facts[n] ?? ''
      return make(
        'div',
        { 'data-none': says === '' },
        make('dt', {}, row),
        make('dd', {}, says === '' ? 'not found' : says),
      )
    })
    return make(
      'li',
      { 'data-o': o.id, 'data-on': isIt },
      make('h3', {}, make('span', {}, String(i + 1)), o.name),
      this.pictureOf(o),
      make('p', { class: 'live-options-best' }, o.best),
      press,
      make('dl', {}, ...facts),
      make('p', {}, o.what),
      make('small', {}, o.source === '' ? '' : link(o.source)),
    )
  }
  /** Google’s own, where it is a place it knows; otherwise the one its page gives, and its name where there is none. */
  private pictureOf(o: Option): HTMLElement {
    const el = make('div', { class: 'live-options-picture' })
    const known = this.google.get(o.id)
    if (known) {
      el.append(known)
      return el
    }
    this.ownPicture(el, o)
    if (o.place !== '') void this.putsGoogle(el, o)
    return el
  }
  private ownPicture(el: HTMLElement, { picture, name, source }: Option): void {
    const none = make('b', { 'aria-hidden': true }, name.charAt(0).toUpperCase())
    if (picture === '') {
      el.replaceChildren(none)
      return
    }
    const img = make('img', { src: picture, alt: name, referrerpolicy: 'no-referrer', decoding: 'async' })
    const from = make('small', {}, 'Picture: ', link(source))
    img.addEventListener('error', () => el.replaceChildren(none))
    el.replaceChildren(img, from)
  }
  private async putsGoogle(el: HTMLElement, o: Option): Promise<void> {
    if (!(await loadsPlaces()) || !el.isConnected) return
    const { el: card, ok } = placeCard(o.place, true)
    // It draws itself only where it is seen: until it has, the other picture stands over it.
    card.dataset['waits'] = ''
    el.append(card)
    if (!(await ok)) return card.remove()
    delete card.dataset['waits']
    this.google.set(o.id, card)
    el.replaceChildren(card)
    this.space.sized()
  }
  /** Each with its number, for whoever has to know which one is meant. */
  get choices(): { id: string; says: string }[] {
    return this.is.options.options.map((o, i) => ({
      id: o.id,
      says: `${String(i + 1)}. ${o.name}: ${o.what}${o.id === this.is.chosen ? ' (taken already)' : ''}`,
    }))
  }
  get inWords(): string {
    const { title, rows, options } = this.is.options
    const each = options.map((o, i) => {
      const facts = rows.flatMap((row, n) => (o.facts[n] ? [`${row}: ${o.facts[n] ?? ''}`] : []))
      return [`${String(i + 1)}. ${o.name}. ${o.what}`, facts.join('; '), o.best].filter(Boolean).join(' ')
    })
    const taken = this.chosen === null ? 'None of them is chosen yet.' : `They took ${this.chosen.name}.`
    return `Next to each other to choose from, “${title}”:\n${each.join('\n')}\n${taken}`
  }

  protected snapshot(): Is {
    return this.is
  }
  protected puts(is: Is): void {
    this.becomes(is)
  }
  protected override text(): string {
    return this.inWords
  }
}

const cards = (): LiveOptions[] => now().things.filter((one) => one instanceof LiveOptions)
/** Those that are open, or were found last. */
export const optionsNow = (): LiveOptions | null =>
  cards().find(({ id }) => id === now().open) ?? cards().at(-1) ?? null
const isCalled = (name: string, { name: is }: Option): boolean => {
  const [a, b] = [plain(name), plain(is)]
  return a !== '' && b !== '' && (a === b || a.includes(b) || b.includes(a))
}
/** One that was found, by its name. */
export const optionCalled = (name: string): Option | null =>
  cards()
    .flatMap(({ options }) => options.options)
    .findLast((o) => isCalled(name, o)) ?? null
/** Two that were found for the same: taking the one leaves the other. */
export const isInstead = (one: string, other: string): boolean =>
  cards().some(({ options: { options } }) => [one, other].every((name) => options.some((o) => isCalled(name, o))))

let many = 0
/** Seen next to each other as soon as they are there; false where nothing was found. */
export function showsOptions(is: Options, takes: Chosen): LiveOptions | null {
  if (is.options.length === 0) return null
  many += 1
  const card = new LiveOptions(space, `options-${String(many)}`, is, takes)
  for (const { name, source, what } of is.options) if (source !== '') keepsPage({ name, url: source, says: what })
  adds(card)
  opens(card.id)
  card.keep('sophia', `${String(is.options.length)} to choose from`)
  note(`Found ${is.options.map(({ name }) => name).join(', ')}`)
  return card
}
/** What she says of them: what sets each apart, and no more than one can listen to. */
export function tellsOptions(card: LiveOptions, question: string): void {
  const { options } = card.options
  const each = options.map(
    (o) => `${o.name}: ${[o.best || o.what, ...o.facts.filter(Boolean).slice(0, 3)].join(', ')}.`,
  )
  saysIt(
    `${options.length === 1 ? 'You found only this one, and they see it' : `You found these ${String(options.length)}, and they see them next to each other`}: ${each.join(' ')} Say in two short sentences what sets them apart, not everything that stands there, and ask: “${question}”`,
    `${options.map(({ name, best, what }) => `${name}: ${(best || what).replace(/[.\s]+$/, '')}.`).join(' ')} ${question}`,
  )
}
export const tellsSearch = ({ search, page, found }: Tell): void => {
  if (search) nowSays(`is searching for “${search.split(' ').slice(0, 7).join(' ')}”`)
  if (page) nowSays(`is reading ${page}`)
  if (found) nowSays(`has found ${found}`)
}

/** What they chose until now, each as it is told to whoever writes down what they want of a day. */
export const chosenSoFar = (): string =>
  cards()
    .flatMap(({ options: { title }, chosen }) =>
      chosen ? [`${title}: ${[chosen.name, chosen.town].filter(Boolean).join(', ')}`] : [],
    )
    .join('\n')

/* ── What they take ── */
let intoPlan: (says: string) => boolean = () => false
/** Told how something they chose comes into their plan (live-self.ts). */
export const optionsGo = (into: typeof intoPlan): void => {
  intoPlan = into
}
/** Taken for itself, or for the plan that lies there. */
function takesOne({ id, name, town, source }: Option, card: LiveOptions): void {
  const was = card.chosen
  card.chooses(id)
  card.keep('you', `You took ${name}`)
  note(`You took ${name}`)
  const { seeks, title } = card.options
  const instead = was && was.name !== name ? ` instead of ${was.name}` : ''
  const where = town === '' ? '' : `, ${town}`
  if (card.options.for === 'trip' && intoPlan(`We take ${name}${where} for “${seeks || title}”${instead}: put it in.`))
    return
  rest()
  saysIt(
    `They took ${name}${instead}. That is noted, and nothing was booked or bought${source === '' ? '' : '; its page is a press away'}. Say so in one short sentence.`,
    `${name} it is. I’ve noted it; nothing is booked or bought.`,
  )
}
/** By voice: the one they mean, or it is asked. */
export function takesOption(id: string | null): void {
  const card = optionsNow()
  const o = card?.one(id) ?? null
  if (card && o) return card.takesIt(o)
  rest()
  const names = (card?.options.options ?? []).map(({ name }) => name)
  saysIt(
    names.length === 0
      ? 'There is nothing to choose from yet. Say so in one short sentence, and offer to look for some.'
      : `It is not clear which of them they take: ${names.join(', ')}. Ask in one short question which one.`,
    names.length === 0
      ? 'There’s nothing to choose from yet. Shall I look for some?'
      : `Which one: ${names.join(', ')}?`,
  )
}

/* ── Looked for ── */
export function wantsOptions(latest: string, memory: () => string): void {
  orSays(
    'find some to compare',
    () => wantsOptions(latest, memory),
    async (a) => {
      hers('check', 'is finding some to compare')
      saysIt(
        'You are looking for some on the web now, to put them next to each other. It takes about half a minute. Say so in a few words.',
        'I’m looking for some, and put them next to each other.',
      )
      const is = await waits(a, (signal) =>
        asksLong('options', { lines: lines(), latest, memory: memory() }, tellsSearch, signal),
      )
      await untilQuiet(a)
      rest()
      const card = showsOptions(is, takesOne)
      if (card) return tellsOptions(card, 'Which one do you like?')
      note('Found nothing to compare', 'no')
      saysIt(
        `You found nothing for that which a page tells of: ${is.seeks}. Say so honestly in one sentence, and ask what else would do.`,
        'I found nothing for that which I can vouch for. What else would do?',
      )
    },
  )
}
