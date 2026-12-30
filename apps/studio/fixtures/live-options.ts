// Some of a kind next to each other, to choose from: places to stop on the way, restaurants, hotels, products (live/options.mjs). Each has its
// picture, answers the same few questions on the same line as the others, and says what sets it apart. One is taken with a press or by voice,
// and what becomes of it then is up to what it was looked for.
import { adds, asks, hers, note, nowSays, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now, set } from '../src/next/self/store.ts'
import type { Figure } from '../src/next/self/things/figure.ts'
import { firstOf, Options as Sheets } from '../src/next/self/things/options.ts'
import type { OptionsIs } from '../src/next/self/things/record.ts'
import { make } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'
import { asksLong, type Option, type Options, type Tell } from './live-ask.ts'
import { isIn, type Before } from './live-one-asked.ts'
import { whenOf, type OneTrip, type Taken } from './live-one-trip.ts'
import { later } from './live-later.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { plainly } from './live-draft-says.ts'
import { lines } from './live-lines.ts'
import { keepsPage } from './live-pages.ts'
import { placeCard } from './live-photos.ts'
import { loadsPlaces } from './live-trip-map.ts'

/** What becomes of the one they take; with the words they said for it, where it wasn’t pressed. */
type Chosen = (option: Option, card: LiveOptions, latest: string) => void
const plain = (name: string): string =>
  name
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
/** Where it is, as a map finds it. */
const whereOf = ({ venue, town }: Option): string => [venue, town].filter(Boolean).join(', ')
const orNull = (is: string): string | null => (is === '' ? null : is)
/** What is said of it by its name: an answer is that, and of some to choose from what sets it apart; and where it takes place. */
const saidOf = (o: Option, isAnswer: boolean): string | null =>
  orNull(
    [(isAnswer ? '' : o.best) || o.what, o.venue === '' ? '' : `At ${whereOf(o)}.`]
      .filter(Boolean)
      .map((one, i, all) => (i < all.length - 1 ? `${one.replace(/\.$/u, '')}.` : one))
      .join(' '),
  )
/** As the sheet has it, and as a service would keep it (next/self/things/record.ts). */
const asRecord = ({ title, rows, options, isAnswer = false }: Options): OptionsIs => ({
  title,
  asks: rows,
  options: options.map((o) => ({
    id: o.id,
    // An answer has its name over it already.
    name: isAnswer && plain(o.name) === plain(title) ? '' : o.name,
    says: rows.map((_, i) => orNull(o.facts[i] ?? '')),
    best: saidOf(o, isAnswer),
    but: orNull(o.but),
    picture: orNull(o.picture),
    source: o.source === '' ? null : { name: o.name, url: o.source, at: null },
  })),
  from: null,
  taken: null,
})
/** What only answers a question is no choice, but where it can go into their days. */
const isToTake = ({ isAnswer, for: goes }: Options): boolean => !isAnswer || goes === 'trip'
function howOf({ isAnswer, for: goes }: Options, isTaken: boolean): string | null {
  if (isAnswer) return goes === 'trip' && !isTaken ? 'Press it to put it in your days.' : null
  if (isTaken) return 'Press another one to change it.'
  return goes === 'stop' ? 'Press the one to stop at, or tell me.' : 'Press the one you want, or tell me.'
}
/** A place without a picture of its own is seen on Google’s own small card of it; made once, for each time it is made it is asked for. */
function googleOf(is: Options): (one: { id: string }) => Figure | null {
  if (is.kind !== 'place' && is.kind !== 'event') return () => null
  const made = new Map<string, Figure>()
  return ({ id }) => {
    const o = is.options.find((one) => one.id === id)
    if (!o || o.picture !== '' || o.place === '') return null
    const figure = made.get(id) ?? { el: make('div', { class: 'live-google' }, firstOf(o.name)) }
    if (!made.has(id)) void putsGoogle(figure.el, o.place)
    made.set(id, figure)
    return figure
  }
}
async function putsGoogle(el: HTMLElement, place: string): Promise<void> {
  if (!(await loadsPlaces())) return
  const { el: card, ok } = placeCard(place, true)
  // It draws itself only where it is seen.
  card.dataset['waits'] = ''
  el.append(card)
  if (!(await ok)) return card.remove()
  delete card.dataset['waits']
  el.replaceChildren(card)
  space.sized()
}

export class LiveOptions extends Sheets {
  readonly options: Options
  private readonly goes: Chosen

  constructor(on: Space, id: string, is: Options, goes: Chosen) {
    const its: { card: LiveOptions | null } = { card: null }
    super(on, {
      id,
      name: is.title,
      file: 'Options.txt',
      is: asRecord(is),
      figure: googleOf(is),
      how: ({ taken }) => howOf(is, taken !== null),
      ...(isToTake(is) && { takes: (o: string) => its.card?.pressed(o) }),
    })
    its.card = this
    this.options = is
    this.goes = goes
    this.comes()
  }
  get chosen(): Option | null {
    return this.options.options.find(({ id }) => id === this.is.taken) ?? null
  }
  /** Its number is the first or the second of its card; among all that lie there it is told by both. */
  idOf({ id }: Option): string {
    return `${this.id}/${id}`
  }
  private pressed(id: string): void {
    const o = this.options.options.find((one) => one.id === id)
    if (o && o !== this.chosen) this.takesIt(o)
  }
  /** Pressed or said: it is that one. */
  takesIt(o: Option, latest = ''): void {
    set({ choices: [] })
    this.goes(o, this, latest)
  }
  chooses(id: string | null): void {
    this.takes(id)
  }
  /** Each with its number, for whoever has to know which one is meant. */
  get choices(): { id: string; says: string; isTaken: boolean }[] {
    const { isAnswer, for: goes } = this.options
    if (isAnswer && goes !== 'trip') return []
    return this.options.options.map((o, i) => ({
      id: this.idOf(o),
      says: `${String(i + 1)}. ${o.name}: ${o.what}${o.id === this.is.taken ? ' (taken already)' : ''}`,
      isTaken: o.id === this.is.taken,
    }))
  }
  /** What stands there, name by name, so that a question about one of them is answered from here and not looked up once more. */
  get inShort(): string {
    const { rows, options, isAnswer } = this.options
    const each = options.map((o) => {
      const facts = rows.flatMap((row, n) => (o.facts[n] ? [`${row}: ${o.facts[n] ?? ''}`] : []))
      return `${o.name}: ${[isAnswer ? o.what : o.best, ...facts].filter(Boolean).join('; ')}`
    })
    return `${isAnswer ? '' : `${options.map(({ name }) => name).join(', ')}. `}${each.join(' | ')}`
  }
  get inWords(): string {
    const { title, rows, options } = this.options
    const { isAnswer } = this.options
    const each = options.map((o, i) => {
      const facts = rows.flatMap((row, n) => (o.facts[n] ? [`${row}: ${o.facts[n] ?? ''}`] : []))
      const but = o.but === '' ? '' : `Not as they wanted: ${o.but}.`
      const at = o.venue === '' ? '' : `It takes place at ${whereOf(o)}.`
      const called = isAnswer ? o.name : `${String(i + 1)}. ${o.name}`
      return [`${called}. ${o.what}`, at, facts.join('; '), o.best, but].filter(Boolean).join(' ')
    })
    if (isAnswer)
      return `Looked up, and open to look at:\n${each.join('\n')}${this.chosen ? '\nThey took it into their days.' : ''}`
    const taken = this.chosen === null ? 'None of them is chosen yet.' : `They took ${this.chosen.name}.`
    return `Next to each other to choose from, “${title}”:\n${each.join('\n')}\n${taken}`
  }
}

const cards = (): LiveOptions[] => now().things.filter((one) => one instanceof LiveOptions)
/** Those one can choose from: the ones that are open, or were found last. What only answers a question is none of them. */
export function optionsNow(): LiveOptions | null {
  const all = cards().filter(({ choices }) => choices.length > 0)
  return all.find(({ id }) => id === now().open) ?? all.at(-1) ?? null
}
const isCalled = (name: string, { name: is }: Option): boolean => {
  const [a, b] = [plain(name), plain(is)]
  return a !== '' && b !== '' && (a === b || a.includes(b) || b.includes(a))
}
/** One that was found, by its name. */
export const optionCalled = (name: string): Option | null =>
  cards()
    .flatMap(({ options }) => options.options)
    .findLast((o) => isCalled(name, o)) ?? null
let many = 0
/** Seen next to each other as soon as they are there; false where nothing was found. */
export function showsOptions(is: Options, takes: Chosen): LiveOptions | null {
  if (is.options.length === 0) return null
  many += 1
  const card = new LiveOptions(space, `options-${String(many)}`, is, takes)
  for (const { name, source, what } of is.options) if (source !== '') keepsPage({ name, url: source, says: what })
  adds(card)
  opens(card.id)
  card.keep('sophia', is.isAnswer ? 'Looked up for you' : `${String(is.options.length)} to choose from`)
  note(`Found ${is.options.map(({ name }) => name).join(', ')}`)
  return card
}
/** As one says it: what stands behind a colon or in brackets is no part of that. */
const calledIn = (name: string): string => /^(.{3,}?)(?::\s| \(| [–|] )/u.exec(name)?.[1] ?? name
const COUNT = ['', '', 'two', 'three', 'four', 'five', 'six']
/** In writing it isn’t said once more: all of it stands beside her words. */
function writtenOf(options: readonly Option[], question: string): string {
  const [one] = options
  if (one && options.length === 1) return `I found one: ${one.name}. ${question}`
  const none = options.every(({ but }) => but !== '')
    ? ' None has all you asked for, and each says what is missing.'
    : ''
  return `I found ${COUNT[options.length] ?? String(options.length)}.${none} ${question}`
}
/** What she says of them: what sets each apart, and no more than one can listen to. By their names they can be answered too. */
export function tellsOptions(card: LiveOptions, question: string): void {
  const { options } = card.options
  if (options.length > 1)
    asks(options.map((o) => ({ label: calledIn(o.name), equal: true, run: () => card.takesIt(o) })))
  const each = options.map(
    (o) =>
      `${o.name}: ${[o.best || o.what, ...o.facts.filter(Boolean).slice(0, 3)].join(', ')}.${o.but === '' ? '' : ` Not as they wanted: ${o.but}.`}`,
  )
  const isMissed = options.some(({ but }) => but !== '')
  const { wider, further } = card.options
  const bare = options.filter(({ picture, place }) => picture === '' && place === '').map(({ name }) => name)
  const unseen =
    bare.length === 0 || card.options.kind === 'product' || card.options.kind === 'other'
      ? ''
      : ` You found no pictures of ${bare.length === options.length ? 'them' : bare.join(' and ')}, neither at Google nor on its own page: say so in a few words.`
  const only = wider
    ? 'You looked twice, the second time further around, and found only this one, and they see it'
    : 'You found only this one, and they see it'
  saysIt(
    `${options.length === 1 ? `${only}${(further ?? 0) > 0 ? '; others lie further off the way than they want' : ''}` : `You found these ${String(options.length)}, and they see them next to each other`}: ${each.join(' ')} Say in two short sentences what sets them apart, not everything that stands there${isMissed ? '; where one is not as they wanted, say that honestly and in few words' : ''}, and ask: “${question}”${unseen}`,
    writtenOf(options, question),
  )
}
/** An answer that was looked up, to be seen while she says it. */
export const showsAnswer = (is: Options): LiveOptions | null => showsOptions(is, takesOne)
export const tellsSearch = ({ search, page, found, wider }: Tell): void => {
  if (wider) nowSays('is looking once more, further around')
  if (search) nowSays(`is searching for “${plainly(search)}”`)
  if (page) nowSays(`is reading ${page}`)
  if (found) nowSays(`has found ${found}`)
}

/** What they chose until now, each as it is told to whoever writes down what they want of a day; or only what isn't written down there yet. */
const written = new WeakSet<Option>()
const chosenNow = (isNew: boolean): { option: Option; card: LiveOptions }[] =>
  cards().flatMap((card) =>
    card.chosen && !(isNew && written.has(card.chosen)) ? [{ option: card.chosen, card }] : [],
  )
export function chosenSoFar(isNew = false): { says: string; isWritten: () => void } {
  const all = chosenNow(isNew)
  const says = all.map(({ option, card: { options } }) => {
    const { name, facts } = option
    const its = options.rows.flatMap((row, i) => (facts[i] ? [`${row}: ${facts[i] ?? ''}`] : []))
    return `${options.title} (they asked for: ${options.seeks}): ${[name, whereOf(option)].filter(Boolean).join(', ')}; ${its.join('; ')}`
  })
  return {
    says: says.join('\n'),
    isWritten: () => {
      for (const { option } of all) written.add(option)
    },
  }
}

/* ── Those a trip can take ── */
export interface Choosable extends Before {
  option: Option
  card: LiveOptions
}
const HOUR = 60
const inMinutes = (hours: number): number => Math.round(hours * HOUR)
const maybe = (hours: number | null | undefined): number | null =>
  hours === null || hours === undefined ? null : inMinutes(hours)
const span = (from: number | null, until: number | null) => (from === null ? null : { from, until })
/** As a trip has it: with its hours where it is something that begins, and with how far it is where it is a stop. */
const takenAs = ({ name, venue, town, source, after, begins, ends, fits, ...is }: Option): Taken => ({
  name,
  place: venue,
  town,
  source,
  after: maybe(after),
  adds: maybe(is.adds),
  own: span(maybe(begins), maybe(ends)),
  fits: fits ? span(inMinutes(fits.from), maybe(fits.until)) : null,
})
const hoursSaid = ({ from, until }: NonNullable<Taken['own']>): string =>
  `from ${whenOf(from)}${until === null ? '' : ` to ${whenOf(until)}`}`
/** What is known of it, for whoever has to understand what they say of it. */
function saysOf({ is: { own, fits } }: Pick<Before, 'is'>, { what, facts }: Option, { rows, seeks }: Options): string {
  return [
    what.replace(/\.$/u, ''),
    ...rows.flatMap((row, i) => (facts[i] ? [`${row}: ${facts[i] ?? ''}`] : [])),
    own ? `it goes on ${hoursSaid(own)}` : '',
    fits ? `what of it fits “${seeks}”: ${hoursSaid(fits)}` : '',
  ]
    .filter(Boolean)
    .join('; ')
}
/** Found lately, for a stop or for something to go to; the newest last. */
const LATELY = 3
export const choosable = (): Choosable[] =>
  cards()
    .filter(({ options: { for: goes } }) => goes === 'stop' || goes === 'trip')
    .slice(-LATELY)
    .flatMap((card) => card.options.options.map((option) => ({ card, option })))
    .map(({ card, option }, i) => {
      const { options, chosen, id: of } = card
      const is = takenAs(option)
      const as = options.seeks || options.title
      const says = saysOf({ is }, option, options)
      const isStop = options.for === 'stop'
      const way = options.way ?? 'there'
      return { id: `o${String(i + 1)}`, of, is, isStop, way, as, says, isTaken: chosen === option, card, option }
    })
/** What stands in the trip is the one they took, here as well; and what is out of it again is not taken any more. */
export function showsTaken(was: OneTrip, one: OneTrip): void {
  for (const it of choosable()) {
    if (isIn(one, it) && !it.isTaken) it.card.chooses(it.option.id)
    else if (it.isTaken && isIn(was, it) && !isIn(one, it) && it.card.chosen === it.option) it.card.chooses(null)
  }
}

/* ── What they take ── */
let intoTrip: Goes = () => false
let intoPlan: (says: string) => boolean = () => false
type Goes = (option: Option, latest: string) => boolean
/** Told how something they chose comes into the trip that lies there (live-trip.ts), or into another plan of theirs (live-self.ts). */
export const optionsGo = (into: { trip?: Goes; plan?: typeof intoPlan }): void => {
  intoTrip = into.trip ?? intoTrip
  intoPlan = into.plan ?? intoPlan
}
/** Taken for itself, or for the plan that lies there. */
function takesOne(o: Option, card: LiveOptions, latest: string): void {
  const { id, name, source } = o
  const was = card.chosen
  if (card.options.for === 'trip' && intoTrip(o, latest)) return
  card.chooses(id)
  card.keep('you', `You took ${name}`)
  note(`You took ${name}`)
  const { seeks, title } = card.options
  const instead = was && was.name !== name ? ` instead of ${was.name}` : ''
  const where = o.venue === '' ? (o.town === '' ? '' : `, ${o.town}`) : ` (an event, it takes place at ${whereOf(o)})`
  if (
    card.options.for === 'trip' &&
    intoPlan(`We take ${name}${where} for “${seeks || title}”${instead}: put it in, and call it by this name.`)
  )
    return
  rest()
  saysIt(
    `They took ${name}${instead}. That is noted, and nothing was booked or bought${source === '' ? '' : '; its page is a press away'}. Say so in one short sentence.`,
    `${name} it is. I’ve noted it; nothing is booked or bought.`,
  )
}
/** By voice: the one they mean, or it is asked. */
export function takesOption(id: string | null, latest = ''): void {
  const is = cards()
    .flatMap((card) => card.options.options.map((o) => ({ card, o })))
    .find(({ card, o }) => card.idOf(o) === id)
  if (is) return is.card.takesIt(is.o, latest)
  rest()
  const names = (optionsNow()?.options.options ?? []).map(({ name }) => name)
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
let onTheWay: (latest: string, seeks: string) => void = () => undefined
/** Told how a stop on a drive is looked for (live-route.ts): by where they are at that hour, and by what they said of a detour. */
export const stopsGo = (by: typeof onTheWay): void => {
  onTheWay = by
}
/** Something would decide which ones are right, and they haven't said it: asked at most once before any are found. */
let isAsked = false
function asksFirst(latest: string, memory: () => string, { ask: question = '', answers = [] }: Options): void {
  isAsked = true
  rest()
  if (answers.length > 0)
    asks(answers.map((label) => ({ label, equal: true, run: () => wantsOptions(`${latest} ${label}`, memory) })))
  saysIt(
    `Before you look for some you need to know one thing, and nothing was looked up yet. Ask only this, in one short sentence: “${question}”`,
    question,
  )
}
/** Asked for once more, and found already: nothing is looked for a second time. */
function showsAgain(card: LiveOptions): void {
  isAsked = false
  rest()
  opens(card.id)
  note(`Found already: ${card.name}`)
  tellsOptions(card, 'Which one do you like?')
}
/** Said once, it is looked for once, also where more than one part of her heard it as something to find. */
let sought = { latest: '', isStop: false }
export const isSought = (latest: string): boolean => latest !== '' && latest === sought.latest
export function seeksBy(latest: string, isStop: boolean): void {
  if (isStop || !isSought(latest)) sought = { latest, isStop }
}
export function wantsOptions(latest: string, memory: () => string): void {
  seeksBy(latest, false)
  orSays(
    'find some to compare',
    () => wantsOptions(latest, memory),
    async (a) => {
      hers('check', 'is finding some to compare')
      const asked = { lines: lines(), latest, memory: memory(), asked: isAsked, open: optionsNow() !== null }
      const is = await waits(a, (signal) =>
        asksLong(
          'options',
          asked,
          (tell) => {
            if (tell.begins)
              saysIt(
                'You are looking for some on the web now, to put them next to each other. It takes about half a minute. Say so in a few words.',
                'I’m looking for some, and put them next to each other.',
              )
            tellsSearch(tell)
          },
          signal,
        ),
      )
      if (is.for === 'stop') return isSought(latest) && sought.isStop ? rest() : later(() => onTheWay(latest, is.seeks))
      await untilQuiet(a)
      const there = is.isThere ? optionsNow() : null
      if (there) return showsAgain(there)
      if (is.ask) return asksFirst(latest, memory, is)
      isAsked = false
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
/** The same ones as before the page was left (live-kept.ts). */
export function optionsAgain(is: Options, chosen: string | null): LiveOptions {
  many += 1
  const card = new LiveOptions(space, `options-${String(many)}`, is, takesOne)
  card.chooses(chosen)
  adds(card)
  card.keep('sophia', 'As you left it')
  return card
}
