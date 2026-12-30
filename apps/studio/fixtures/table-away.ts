// How one gets there, in the evening at the table (table-story.ts): three ways beside each other on the same ground; the one that is taken by the hour, with
// the sky there; and the week as her calendar has it, once it may be read, which moves the train. Simulated (table-places.ts).
import { adds, asks, comeUp, glad, hers, herTo, note, opens, opensWith, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now, set } from '../src/next/self/store.ts'
import { Options } from '../src/next/self/things/options.ts'
import { Trip } from '../src/next/self/things/trip.ts'
import { check, nudge, pause, points, tale, tells, writes, type Going } from './self-act.ts'
import type { WayId } from './land/ground.ts'
import { Land } from './land/land.ts'
import { WEEK } from './table-content.ts'
import { makesWeek, weekNow } from './table-made.ts'
import * as places from './table-places.ts'
import { follows, quietly, untilIs } from './table-talk.ts'

/* ── Some ways beside each other ── */
const lands = {
  train: new Land('train', 'By train: along the river'),
  car: new Land('car', 'By car: over the pass'),
  bus: new Land('bus', 'By bus: round the hills'),
}
const there = new Land('train', 'The way to Inés, cut out of wood')
export const optionsNow = (): Options | null => {
  const is = thingOf('how')
  return is instanceof Options ? is : null
}
export const tripNow = (): Trip | null => {
  const is = thingOf('trip')
  return is instanceof Trip ? is : null
}
/** By which of them one goes. */
export const goes: { by: WayId; leaves: number } = { by: 'train', leaves: places.FIRST_TRAIN }
const isWay = (id: string): id is WayId => id in lands
function makesOptions(): Options {
  const is = optionsNow()
  if (is) return is
  const options = new Options(space, {
    id: 'how',
    name: 'Three ways there',
    file: 'Three ways there.txt',
    is: {
      title: 'To Inés, on Friday the 15th',
      asks: places.ASKS,
      options: places.WAYS_THERE.map((one) => ({ ...one, ...places.UNSAID })),
      from: places.SIMULATED,
      taken: null,
    },
    figure: ({ id }) => (isWay(id) ? lands[id] : null),
    takes: (id) => {
      if (isWay(id)) follows('y15', (a) => goesBy(id, a))()
    },
    over: (id) => {
      if (isWay(id) && optionsNow()) goesOut(id, makesOptions())
    },
  })
  adds(options)
  return options
}
/** Its ground comes up, and then its way is laid into it. */
async function laysOut(which: WayId, options: Options, a: Going): Promise<void> {
  const land = lands[which]
  land.up.at(0).to(1)
  land.laid.at(0)
  options.comes(which)
  await pause(420, a)
  land.laid.to(1)
}
/** How long each is on its way, beside the others: as their hours are, so that one sees which is there first. */
const LASTS: Readonly<Record<WayId, number>> = { train: 4.6, car: 4.7, bus: 9 }
const beside = (at: { x: number; y: number } | null) => at && { x: at.x, y: at.y - 20 }
const goesOut = (id: WayId, options: Options) =>
  lands[id].leaves(LASTS[id], () => nudge(options.one(id)?.querySelector('dl > :nth-child(2)')))
function setsOut(options: Options): void {
  for (const { id } of places.WAYS_THERE) goesOut(id, options)
}
export async function goesThere(a: Going): Promise<void> {
  if (tripNow()) {
    opens('trip')
    tripNow()?.comes('sky')
    return writes(COLD, a)
  }
  const isNew = optionsNow() === null
  const options = makesOptions()
  opens('how')
  if (isNew) {
    hers('check', 'is looking at the ways there', { at: () => lands.car.at('laid') })
    for (const { id } of places.WAYS_THERE) await laysOut(id, options, a)
    await pause(500, a)
  }
  setsOut(options)
  const to = (id: WayId) => () => herTo(() => beside(lands[id].at('here')))
  await tells('z22', a, {
    train: to('train'),
    snow: () => {
      lands.car.snows.to(1)
      herTo(() => lands.car.at('pass'))
      nudge(options.one('car')?.querySelector('dl > :last-child'))
    },
    midnight: () => {
      lands.bus.dark.to(1)
      to('bus')()
    },
  })
  if (isNew) options.keep('sophia', 'Train, car and bus')
  note('Compared three ways to get to Inés')
  const taken = { is: false }
  asks(
    places.WAYS_THERE.map(({ id, name }) => ({
      label: name,
      equal: true,
      run: follows('y15', async (b) => {
        taken.is = true
        await goesBy(id, b)
        await looksAtWeek(b)
      }),
    })),
  )
  if (!now().talks) return
  // Nobody chose: the talk goes on with the one she would take.
  await untilIs(() => taken.is, a, 4600)
  await goesBy('train', a)
}

/* ── The one that is taken ── */
/** By it, over its middle: what is written there is read as she speaks of it. */
const over = (el: Element | null | undefined) => () => {
  const r = el?.getBoundingClientRect()
  return r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top - 13 } : null
}
function makesTrip(): Trip {
  const is = tripNow()
  if (is) return is
  const trip = new Trip(space, {
    id: 'trip',
    name: 'The way to Inés',
    file: 'The way to Inés.txt',
    ...places.trainAt(goes.leaves),
    figure: there,
    names: [
      { name: 'Home', at: () => there.placeOf('home') },
      { name: 'Inés', at: () => there.placeOf('there') },
    ],
    sky: places.SKY,
    from: 'Cut out of wood by Sophia, and not a map. Simulated: no timetable or forecast was looked up.',
    onHour: (k) => {
      there.on.to(k)
      // It is getting dark on the way.
      there.dark.to(Math.min(1, Math.max(0, k * 1.5 - 0.2)))
    },
  })
  adds(trip)
  return trip
}
const stopsBy = (by: WayId) => (by === 'train' ? places.trainAt(goes.leaves) : places.roadBy(by))
export async function goesBy(by: WayId, a: Going): Promise<void> {
  makesOptions().takes(by)
  goes.by = by
  there.way = by
  there.snows.to(by === 'car' ? 1 : 0)
  const isNew = tripNow() === null
  const trip = makesTrip()
  trip.becomes(stopsBy(by))
  set({ heirs: { trip: 'how' }, choices: [] })
  there.laid.at(isNew ? 1 : 0).to(1)
  opens('trip')
  if (by !== 'train') {
    trip.comes('sky')
    trip.keep('sophia', by === 'car' ? 'By car, over the pass' : 'By bus')
    await pause(700, a)
    await along(trip, 4200, a)
    if (by === 'car') hers('rest', 'would leave a little earlier: there’s snow')
    note(`Went over the way by ${by}`)
    return
  }
  await pause(700, a)
  await Promise.all([
    along(trip, 5200, a),
    tells('z23', a, {
      home: () => herTo(over(trip.piece('stops').firstElementChild)),
      below: () => {
        trip.comes('sky')
        herTo(over(trip.piece('sky').querySelector('li:nth-child(3)')))
      },
    }),
  ])
  trip.comes('sky')
  if (isNew) trip.keep('sophia', 'By train, at 17:42')
  note('Went over the way to Inés, by the hour')
}
/** From the first hour to the last: what one goes by goes along, and evening comes. */
async function along(trip: Trip, ms: number, a: Going): Promise<void> {
  const began = performance.now()
  for (let k = 0; k < 1; k = Math.min(1, (performance.now() - began) / ms)) {
    trip.isAt(k * k * (3 - 2 * k))
    await pause(32, a)
  }
  trip.isAt(1)
}

/* ── What is asked of the way there ── */
const BY = /\bby (?:the )?(train|car|bus)\b/u
const LATER = /\b(?:later|next|another) train\b/u
const SKY_THERE = /\b(?:weather|forecast|how cold|(?:will|does|is) it (?:snow|rain|cold))/u
const COLD = 'It’s two below there that evening, and clear from nine.'
/** Another one of them, a later train, or the sky there: said of the way whether it is open or not; null where it is none of that. */
export function wayAsked(text: string): ((a: Going) => Promise<void>) | null {
  const by = BY.exec(text)?.[1]
  if (by && isWay(by)) return (a) => goesBy(by, a)
  if (LATER.test(text)) return later
  if (!SKY_THERE.test(text)) return null
  return async (a) => {
    makesOptions().takes(goes.by)
    makesTrip().becomes(stopsBy(goes.by))
    opens('trip')
    tripNow()?.comes('sky')
    await writes(COLD, a)
  }
}
async function later(a: Going): Promise<void> {
  const isIt = goes.by === 'train' && goes.leaves === places.NEXT_TRAIN
  goes.by = 'train'
  goes.leaves = places.NEXT_TRAIN
  makesOptions().takes('train')
  const trip = makesTrip()
  trip.becomes(places.trainAt(goes.leaves))
  opens('trip')
  if (isIt) return writes('You’re on it already, at 18:42. I didn’t look up any after that.', a)
  weekNow()?.sets('train', { from: goes.leaves })
  weekNow()?.keep('sophia', 'The next train')
  await writes('Yes, at 18:42. You’d be there at ten past nine.', a)
  trip.keep('sophia', 'The next train, at 18:42')
  note('Moved the train to 18:42, because you asked')
}

/* ── The week, as her calendar has it ── */
const link = { is: false }
export const isLinked = (): boolean => link.is
/** What the week rests on is said on it, and what can be done where that is missing. */
export function saysSource(): void {
  if (link.is) return
  makesWeek().restsOn({
    name: 'Google Calendar isn’t connected.',
    says: 'This is only what you told me.',
    acts: [{ label: 'Connect it', run: follows('y7', connects) }],
  })
}
export async function connects(a: Going): Promise<void> {
  const week = makesWeek()
  opens('week')
  week.restsOn({ name: 'Google Calendar.', says: 'Asking Google…' })
  hers('check', 'is asking Google', { at: () => week.el.getBoundingClientRect() })
  await pause(1500, a)
  if (tale.noStart) {
    tale.noStart = false
    note('Google didn’t let her read the calendar', 'no')
    week.restsOn({
      name: 'Google didn’t let me in.',
      says: 'The week is as it was.',
      acts: [{ label: 'Try again', run: follows('y7', connects) }],
    })
    hers('stuck', 'couldn’t read your calendar', {
      short: 'The week is as it was.',
      why: 'Google refused the sign-in.',
      acts: [
        { label: 'Try again', run: follows('y7', connects) },
        quietly('Go on without it', () => follows('y7', () => Promise.resolve())()),
      ],
    })
    return
  }
  link.is = true
  week.restsOn({ name: 'Google Calendar.', says: 'Read only, these nine days. Simulated.', isThere: true })
  await grows(a)
  if (goes.by === 'train' && tripNow()) await movesTrain(a)
  else week.keep('sophia', 'With your calendar')
}
/** Its days come between those there are, and what is in them one after another. */
async function grows(a: Going): Promise<void> {
  const week = makesWeek()
  const { days, hours, blocks } = places.CALENDAR
  const mine = week.blocks.map((one) => {
    const tint = tintOf(one.id)
    return { ...one, day: places.DAY_OF[one.day] ?? one.day, ...(tint && { tint }) }
  })
  week.grows({ days, hours, blocks: [...mine, ...blocks] }, places.DAY_OF)
  await pause(500, a)
  for (const { id } of blocks) {
    week.arrives(id)
    await pause(130, a)
  }
  note('Read your calendar: nine days, and nothing was written in it')
}
const tintOf = (id: string) => WEEK.blocks.find((one) => one.id === id)?.tint
/** What she sees there goes on into what was made: one can’t be in two places. */
async function movesTrain(a: Going): Promise<void> {
  const week = weekNow()
  if (!week) return
  await pause(500, a)
  await tells('z24', a, {
    dentist: () => {
      points(week.blockEl('dentist'), 4)
      nudge(week.blockEl('dentist'))
    },
    next: () => {
      goes.leaves = places.NEXT_TRAIN
      week.sets('train', { from: places.NEXT_TRAIN })
      points(week.blockEl('train'), 4)
    },
  }).finally(() => {
    goes.leaves = places.NEXT_TRAIN
    week.sets('train', { from: places.NEXT_TRAIN })
  })
  check(a)
  week.keep('sophia', 'The next train, after the dentist')
  const trip = tripNow()
  trip?.becomes(places.trainAt(goes.leaves))
  trip?.keep('sophia', 'The next train, at 18:42')
  comeUp(['trip'])
  glad()
  note('Moved the train to 18:42: you have the dentist until 17:30')
}
/** After the way the week is looked at beside it, and what it rests on is said there: what is done with that is hers who has the calendar. */
export async function looksAtWeek(a: Going): Promise<void> {
  if (!weekNow() || !tripNow() || isLinked()) return
  saysSource()
  await pause(900, a)
  opens('trip')
  opensWith('week')
  // In a talk it is waited for, and then the talk goes on as it is.
  if (!now().talks) return
  hers('listen', 'is listening')
  await untilIs(isLinked, a, 9000)
}
