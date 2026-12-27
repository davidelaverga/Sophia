// A weekend, a trip or a day, planned for real: she asks only what she can't do without, looks up what there is, fills in the days, and
// changes them as she is told, under the same rules as a hand that drags. What the plan changes in the letter is offered, never just done.
import { adds, asks, hers, herTo, note, nowSays, opens, removes, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { clock } from '../src/next/self/things/weekend-plan.ts'
import {
  ask,
  asksLong,
  type Connection,
  type Found,
  type Missing,
  type Move,
  type PlanBlock,
  type Planned,
  type Tell,
  type Trip,
  type Wants,
} from './live-ask.ts'
import { aboutOf, asksOf, opens as openFor } from './live-brief.ts'
import { later } from './live-later.ts'
import { newsOf, shortly } from './live-news.ts'
import { tellsOf } from './live-carry.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { chosenSoFar } from './live-options.ts'
import { lines } from './live-lines.ts'
import { LivePlan } from './live-plan-card.ts'
import { changedBy, changesTrip, makesTrip, opensTrip, takesTrain, trainAsked } from './live-trip.ts'
import { LiveTrip } from './live-trip-card.ts'
import { LiveWeek } from './live-week-card.ts'
import { beginsWeek, cameFrom, inWork, putsInWeek, tellsWeek, weekOfTrip } from './live-week.ts'
import { by, doing, pause, stopper, type Going } from './self-act.ts'

let last: LivePlan | null = null
const all = (): LivePlan[] => now().things.filter((one) => one instanceof LivePlan)
/** The one that is open, or the one they were at last, as far as there is anything in it. */
export function planNow(): LivePlan | null {
  const some = all().filter((one) => one.versions.length > 0)
  const at = some.find((one) => one.id === now().open) ?? last
  last = at && some.includes(at) ? at : (some.at(-1) ?? null)
  return last
}

/* ── What she has to know first ── */
interface Job {
  plan: LivePlan | null
  trip: Trip | null
  found: Found | null
  asked: Missing[]
  /** What she has asked last, at most two things in one question. */
  last: readonly Missing[]
  isAt: 'asks' | 'finds' | 'plans'
}
let job: Job | null = null
/** What she has just asked for the plan, as it is told to whoever decides what is meant. */
export const planAsks = (): string | null => {
  const some = job?.isAt === 'asks' ? job.last : []
  return some.length > 0 ? aboutOf(some) : null
}
/** She is at it, or was stopped at it, and there is nothing of it yet. */
export const isPlanning = (): boolean => job !== null && job.isAt !== 'asks'
export const dropsPlanning = (): void => {
  if (job?.plan && job.plan.versions.length === 0) removes(job.plan.id)
  job = null
}

let many = 0
let memory: () => string = () => ''
export const remembersBy = (is: () => string): void => {
  memory = is
}
const stop = () =>
  stopper('the plan', 'What was found is kept.', [
    { label: 'Go on', run: goesOnPlanning },
    { label: 'Leave it', quiet: true, run: leaves },
  ])
export function leaves(): void {
  dropsPlanning()
  note('You left the plan')
  rest()
}

/** The week they have open, or were at last. */
export const weekNow = (): LiveWeek | null => {
  const is = planNow()
  if (is instanceof LiveWeek) return is
  // A day away that is part of it.
  return is instanceof LiveTrip ? weekOfTrip(is) : null
}
/** They want one: what is known of it is taken from the talk, and then it is asked, or done. */
export function wantsPlan(): void {
  begins(null, job?.asked ?? [])
}
/** With other days it is still the same plan, and the one before is kept as a version of it. */
function begins(plan: LivePlan | null, asked: readonly Missing[]): void {
  job = { plan, trip: null, found: null, asked: [...asked], last: [], isAt: 'asks' }
  orSays('plan it', () => begins(plan, asked), plansOn, leaves)
}
/** It goes on from where it broke off, with what was found until then. */
export function goesOnPlanning(): void {
  if (!job) return rest()
  orSays('plan it', goesOnPlanning, plansOn, leaves)
}
/** Told more while she is at it: it counts, and where it is another place or another time, she begins anew. */
export function hearsMore(latest: string): void {
  const mine = job
  if (!mine?.trip) return wantsPlan()
  if (mine.isAt === 'plans') {
    note('Does that as soon as the days are there')
    later(() => changesPlan(latest))
    return saysIt(
      'You will take that in as soon as the days are there. Say so in a few words.',
      'I’ll take that in too.',
    )
  }
  note('Takes that in as well')
  ask('trip', { lines: lines(), memory: memory(), asked: ['where', 'when', 'from'] })
    .then(({ trip }) => {
      if (job !== mine || mine.isAt !== 'finds' || !mine.trip) return
      const isSame = ['where', 'start', 'days'].every(
        (one) => Reflect.get(trip, one) === Reflect.get(mine.trip ?? {}, one),
      )
      mine.trip = trip
      if (isSame) return
      note('Begins anew: it is another place or another time')
      dropsPlanning()
      wantsPlan()
    })
    // What was said is in the talk, and the days are planned from that.
    .catch(() => undefined)
  saysIt('You heard it and will plan with that. Say so in a few words.', 'I’ll plan with that.')
}

const placeOf = ({ where, isPlace }: Trip) => (isPlace ? where : 'a place that fits')
/** What is known of it; null where something has to be asked first, and that is asked. */
async function knows(mine: Job, a: Going): Promise<Trip | null> {
  if (mine.trip) return mine.trip
  hers('think', 'is putting together what you told her')
  const asked = { lines: lines(), memory: memory(), asked: mine.asked }
  const chose = chosenSoFar()
  // Both are read from the same talk: what it is, and what they want of it.
  const [{ trip, missing }, wants] = await waits(a, (signal) =>
    Promise.all([ask('trip', asked, signal), ask('brief', { trip: {}, lines: lines(), chose: chose.says }, signal)]),
  )
  if (trip.kind === 'week') {
    job = null
    beginsWeek(trip)
    return null
  }
  const open = openIn(trip, missing, wants, mine.asked)
  if (open.length > 0) {
    needs(open, trip)
    return null
  }
  mine.trip = { ...trip, wants: { ...wants, home: wants.home || trip.from } }
  return mine.trip
}
/** What she has to know before she plans, two things at most; what they leave open after that is no longer asked. */
function openIn(trip: Trip, missing: readonly Missing[], wants: Wants, asked: readonly Missing[]): Missing[] {
  const isDay = isDayAway(trip)
  // For some days away it only counts what they like there; their hours are asked for a single day.
  const more = openFor(wants, asked).filter((one) => isDay || (one === 'what' && trip.wishes.length === 0))
  const open = [...missing, ...more].slice(0, 2)
  if (open.length > 0) return open
  // Where neither was said, though both were asked: it can't be made up.
  if (trip.where === '') return ['where']
  return trip.start === '' ? ['when'] : []
}
async function looksFor(mine: Job, trip: Trip, plan: LivePlan, a: Going): Promise<Found> {
  if (mine.found) return mine.found
  mine.isAt = 'finds'
  saysIt(
    `You are looking up what there is in ${placeOf(trip)} now: what is open, the way there and the weather. It takes about half a minute. Say so in one short sentence, and that they can go on talking or tell you what they like.`,
    'I’m looking up what there is. Tell me what you like meanwhile.',
  )
  hers('check', `is looking for ${placeOf(trip)}`, { acts: [stop()] })
  const is = await waits(a, (signal) => asksLong('found', { trip }, (tell) => finds(plan, tell), signal))
  mine.found = is
  const checked = is.places.filter(({ known }) => known).length
  note(`Looked up ${String(is.places.length)} places. The opening hours of ${String(checked)} are checked`)
  return is
}
async function plansOn(a: Going): Promise<void> {
  const mine = job
  if (!mine) return rest()
  const trip = await knows(mine, a)
  if (!trip) return
  if (isDayAway(trip)) return daysAway(mine, trip, a)
  await plansDays(mine, trip, a)
}
async function plansDays(mine: Job, trip: Trip, a: Going): Promise<void> {
  const plan = mine.plan && !(mine.plan instanceof LiveTrip) ? mine.plan : opensNew(trip)
  mine.plan = plan
  const isNew = plan.versions.length === 0
  opens(plan.id)
  const found = await looksFor(mine, trip, plan, a)
  mine.isAt = 'plans'
  hers('think', 'is planning the days', { acts: [stop()] })
  plan.trip = mine.trip ?? trip
  const asked = { trip: plan.trip, found, lines: lines() }
  const is = await waits(a, (signal) => ask('plan', asked, signal))
  await untilQuiet(a)
  plan.becomes(is)
  await arrives(plan, a)
  plan.keep('sophia', isNew ? 'The plan' : `Planned anew, for ${is.days.map(({ name }) => name).join(', ')}`)
  job = null
  note(`Planned “${is.title}”`)
  rest()
  const travel = simulated(is)
    ? ['Say that the travel times are only simulated. ', ' The travel times are only simulated.']
    : ['', '']
  const weather = is.found.weather.says === '' ? '' : ` Weather: ${is.found.weather.says}`
  await tellsOf(
    plan,
    isNew ? 'it was just made' : `it was planned anew, for ${is.days.map(({ name }) => name).join(', ')}`,
    `The plan is finished and they see it: “${is.title}”. The thought behind it: ${is.why}${weather}\nSay in two short sentences that it is there and what you like about it. ${travel[0] ?? ''}Do not read out the days.`,
    `Here it is. ${is.why}${travel[1] ?? ''}`,
  )
}
/** One day somewhere else, with a way there and back: that is looked up for real, and has its own look. */
const isDayAway = (is: Trip): boolean => is.days === 1 && !['none', 'plane', 'ferry'].includes(is.by ?? '')
async function daysAway(mine: Job, trip: Trip, a: Going): Promise<void> {
  const was = mine.plan instanceof LiveTrip && mine.plan.versions.length === 0 ? mine.plan : null
  const card = was ?? opensTrip(trip, daysFrom(trip))
  mine.plan = card
  // What they say meanwhile is a change of that day, as soon as it is there.
  mine.isAt = 'plans'
  await makesTrip(card, a, stop())
  job = null
  putsInWeek()
}
const simulated = ({ blocks }: Planned) => blocks.some(({ state }) => state === 'simulated')
function needs(missing: readonly Missing[], trip: Trip): void {
  if (!job) return
  job.asked.push(...missing)
  job.last = missing
  job.isAt = 'asks'
  const [what, question] = [aboutOf(missing), asksOf(missing, trip.by === 'train' ? 'train' : 'car')]
  note(`Asks ${what}`)
  rest()
  saysIt(
    `Before you plan it, you need to know this: ${what}. Say in a few words what you have understood so far, and then ask in one warm sentence: “${question}” Nothing is planned yet, so do not say that it is.`,
    question,
  )
}
function opensNew(trip: Trip): LivePlan {
  many += 1
  const plan = new LivePlan(space, `plan-${String(many)}`, trip, daysFrom(trip))
  adds(plan)
  return plan
}
function daysFrom(trip: Trip): Planned['days'] {
  const from = Date.parse(`${trip.start}T12:00:00Z`)
  return Array.from({ length: trip.days }, (_, i) => {
    const day = new Date(from + i * 86_400_000)
    const name = day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
    return { date: day.toISOString().slice(0, 10), name: `${name} ${String(day.getUTCDate())}` }
  })
}
/** What it is at on the web is seen by her name, and what it has found on the card. */
function finds(plan: LivePlan, { search, page, found }: Tell): void {
  if (search) nowSays(`is searching for “${search.split(' ').slice(0, 7).join(' ')}”`)
  if (page) nowSays(`is reading ${page}`)
  if (found) plan.findsOne(found)
}
/** What is new in it comes, a day after another. */
async function arrives(plan: LivePlan, a: Going): Promise<void> {
  const { days } = plan.whole
  for (const [day, { name }] of days.entries()) {
    const its = plan.blocks.filter((b) => b.day === day && !(plan.blockEl(b.id)?.hasAttribute('data-on') ?? true))
    if (its.length > 0) hers('write', `is planning ${name.split(' ')[0] ?? ''}`)
    for (const { id } of its.toSorted((x, y) => x.from - y.from)) {
      herTo(by(plan.blockEl(id), -16))
      await pause(150, a)
      plan.arrives(id)
      await pause(120, a)
    }
  }
}

/* ── Changed as it is said ── */
export function changesPlan(latest: string): void {
  const plan = planNow()
  if (!plan) return wantsPlan()
  if (plan instanceof LiveWeek) return tellsWeek(plan, latest)
  if (plan instanceof LiveTrip) return changesTrip(plan, latest)
  changesIn(plan, latest)
}
/** What changes within the days themselves. */
function changesIn(plan: LivePlan, latest: string): void {
  opens(plan.id)
  plan.show(plan.versions.length - 1)
  const before = plan.versions.length
  orSays(
    'change the plan',
    () => changesIn(plan, latest),
    async (a) => {
      hers('think', 'is looking at the plan')
      const asked = { plan: plan.whole, latest, lines: lines(), pressed: plan.pressed }
      const is = await waits(a, (signal) => ask('moves', asked, signal))
      try {
        await does(plan, is, latest, a)
      } finally {
        // Broken off on the way: it is as it was.
        if (plan.versions.length === before) plan.show(before - 1)
      }
    },
  )
}
async function does(plan: LivePlan, is: Move, latest: string, a: Going): Promise<void> {
  if (is.does === 'unclear' || is.does === 'nothing') return leavesIt(is)
  if (is.does === 'days') return begins(plan, ['from'])
  const one = plan.whole.blocks.find(({ id }) => id === is.id)
  if (!one || is.does === 'new') return thinksAnew(plan, latest, is.search, a)
  if (is.does === 'remove') return isSoOrAnew(plan, out(plan, one), latest, a)
  if (isWay(one)) {
    const train = trainNear(plan, one, whereTo(one, is))
    if (train && plan instanceof LiveTrip) return goesBy(plan, one, train, a)
    return isSoOrAnew(plan, goesAt(plan, one, whereTo(one, is)), latest, a)
  }
  return puts(plan, one.id, whereTo(one, is), { latest, isLoose: is.does === 'move' && !is.exact })
}
/** What no longer fits around it is planned anew. */
const isSoOrAnew = (plan: LivePlan, what: string | null, latest: string, a: Going): Promise<void> =>
  what === null ? thinksAnew(plan, latest, '', a) : isSo(plan, what)
function leavesIt(is: Move): void {
  rest()
  const asked = is.ask || 'Which part of the plan do you mean?'
  if (is.does === 'unclear') return saysIt(`It is not clear what in the plan they mean. Ask: “${asked}”`, asked)
  saysIt(
    'The plan is like that already, and nothing was changed. If they agreed to something, take it kindly in a few words. If they want something else, ask what.',
    'It’s like that already.',
  )
}
/** By train they go when one goes: the nearest that was looked up, and never at another time. */
function trainNear(plan: LivePlan, one: PlanBlock, to: To): Connection | null {
  const { ways } = plan.whole.found
  if (ways?.by !== 'train' || (one.kind !== 'there' && one.kind !== 'back')) return null
  const others = ways.trains[one.kind].filter(({ id }) => id !== one.train)
  const some = others.filter((it) => (to.from > one.from ? it.leaves > one.from : it.leaves < one.from))
  return some.toSorted((x, y) => Math.abs(x.leaves - to.from) - Math.abs(y.leaves - to.from))[0] ?? null
}
async function goesBy(plan: LiveTrip, way: PlanBlock, train: Connection, a: Going): Promise<void> {
  if (!takesTrain(plan, way, train)) return thinksAnew(plan, trainAsked(way, train), '', a)
  rest()
  const what = `${way.kind === 'there' ? 'The train there' : 'The train home'} goes at ${clock(train.leaves)} now, and arrives at ${clock(train.arrives)}.`
  await tellsOf(plan, what, `The day is changed: ${what} Say that in one short sentence.`, what)
}
interface To {
  day: number
  from: number
  len: number
}
const whereTo = (one: PlanBlock, { day, from, len }: Move): To => ({
  day: day ?? one.day,
  from: from ?? one.from,
  len: len ?? one.len,
})
const isWay = ({ kind }: PlanBlock) => kind === 'there' || kind === 'back'
const out = (plan: LivePlan, { id, name }: PlanBlock) => (plan.takesOut(id) === null ? null : `${name} is out.`)
/** A way goes when they say it does. */
const goesAt = (plan: LivePlan, { id, name }: PlanBlock, to: To) =>
  plan.goes(id, to) ? `${name}: ${clock(to.from)}, as you said.` : null
/** Under the same rules as by hand; where it can't be, she says why, and offers to find another way. */
async function puts(
  plan: LivePlan,
  id: string,
  to: To,
  { latest, isLoose }: { latest: string; isLoose: boolean },
): Promise<void> {
  herTo(by(plan.blockEl(id), -16))
  const put = plan.putsAt(id, isLoose ? { ...to, from: plan.near(id, to) } : to)
  if (!put.no) return isSo(plan, put.said)
  const why = `${put.says}. ${put.why}`
  note(why, 'no')
  asks([
    { label: 'Find another way', run: () => rearranges(latest, why) },
    { label: 'Leave it', quiet: true, run: rest },
  ])
  saysIt(
    `That can’t be: ${why} Nothing was changed. Say why in one short sentence, and ask whether you should find another way to do it.`,
    `${why} Shall I find another way?`,
  )
}
const rearranges = (latest: string, why: string): void => {
  const plan = planNow()
  if (!plan) return rest()
  orSays(
    'change the plan',
    () => rearranges(latest, why),
    (a) =>
      thinksAnew(
        plan,
        `${latest} (It can’t simply be moved there: ${why} Find the nearest way to what they want.)`,
        '',
        a,
      ),
  )
}
async function thinksAnew(plan: LivePlan, latest: string, search: string, a: Going): Promise<void> {
  hers(search ? 'check' : 'think', search ? `is looking for ${search}` : 'is changing the plan', {
    acts: [{ label: 'Stop', quiet: true, run: () => stopsChange(plan) }],
  })
  if (search)
    saysIt(`You are looking that up now: ${search}. Say so in a few words.`, `I’m looking for that: ${search}.`)
  const asked = { plan: plan.whole, latest, lines: lines(), search }
  const is = await waits(a, (signal) => asksLong('replan', asked, (tell) => finds(plan, tell), signal))
  await untilQuiet(a)
  const [was, before] = [plan.inWords, plan.whole]
  plan.becomes(is)
  await arrives(plan, a)
  if (plan.inWords === was) {
    rest()
    return saysIt(
      'You did not find a way to do that: the plan is as it was. Say so honestly in one sentence, and ask what matters most to them.',
      'I didn’t find a way to do that. The plan is as it was. What matters most to you?',
    )
  }
  // What she meant to do is not what counts, but what is another way in the plan now.
  return isSo(plan, shortly(newsOf(before, plan.whole)) || is.why)
}
function stopsChange(plan: LivePlan): void {
  doing(async () => {
    await Promise.resolve()
    plan.show(plan.versions.length - 1)
    note('You stopped the change', 'stop')
    hers('stopped', 'stopped: you asked her to', {
      short: 'The plan is as it was.',
      acts: [{ label: 'OK', quiet: true, run: rest }],
    })
  })
}
async function isSo(plan: LivePlan, what: string): Promise<void> {
  plan.keep('sophia', what)
  note(what)
  rest()
  await tellsOf(
    plan,
    what,
    `The plan is changed: ${what}\nSay in one short sentence what is different, and nothing that is not so.`,
    what,
  )
}
changedBy({ steps: changesIn })
export function undoesPlan(): void {
  const plan = planNow()
  if (!plan || plan.versions.length < 2) {
    return saysIt('There is nothing in the plan to take back. Say so in a few words.', 'There’s nothing to take back.')
  }
  opens(plan.id)
  const day = plan instanceof LiveWeek ? cameFrom(plan) : null
  if (day && day.versions.length > 1) day.undo()
  else plan.undo()
  note('The plan is as it was before the last change')
  rest()
  saysIt(
    `The last change to the plan is taken back. Say in a few words that it is as before.\n\nHow the plan stands now, only for you to know:\n${plan.inWords}`,
    'It’s as it was before.',
  )
}
/** What they want in the calendar is in it already: whether they mean another one, on their phone, is asked. */
export function standsThere(): void {
  const plan = planNow()
  if (!plan) return rest()
  opens(plan.id)
  rest()
  const its = plan instanceof LiveWeek ? inWork(plan).join(' and ') : ''
  if (its !== '')
    return saysIt(
      `You are still planning ${its}. As soon as that is done, it stands in the calendar here with its way and its hours, by itself. Say so in one short sentence.`,
      `I’m still planning ${its}. It goes into your calendar here as soon as it’s done.`,
    )
  asks([
    { label: 'Make a file for it', run: toCalendar },
    { label: 'No, this one', quiet: true, run: rest },
  ])
  saysIt(
    'What they mean stands in the calendar here already. Say so in a few words, and ask whether they want it in the calendar on their phone or computer as well: for that you can make a file.',
    'It’s in your calendar here. Shall I make a file for the calendar on your phone or computer as well?',
  )
}
/** As a file for another calendar, on their phone or computer. */
export function toCalendar(): void {
  const plan = planNow()
  if (!plan) return rest()
  opens(plan.id)
  plan.save()
  note('Made a calendar file of the plan')
  rest()
  const not = plan instanceof LiveWeek ? plan.missing.map((one) => plan.whyNot(one)).join(' ') : ''
  const honest = not === '' ? '' : ` Say too that this is not in it: ${not}`
  saysIt(
    `The plan was saved as a calendar file on their computer: once they open it, what stands here goes into their own calendar. Say that in one sentence.${honest}`,
    `It’s saved as a calendar file. Open it, and it goes into your calendar.${not === '' ? '' : ` Not in it: ${not}`}`,
  )
}
