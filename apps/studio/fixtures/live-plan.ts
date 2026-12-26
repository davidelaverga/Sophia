// A weekend, a trip or a day, planned for real: she asks only what she can't do without, looks up what there is, fills in the days, and
// changes them as she is told, under the same rules as a hand that drags. What the plan changes in the letter is offered, never just done.
import { adds, asks, hers, herTo, note, nowSays, opens, removes, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { clock } from '../src/next/self/things/weekend-plan.ts'
import {
  ask,
  asksLong,
  type Found,
  type Missing,
  type Move,
  type PlanBlock,
  type Planned,
  type Tell,
  type Trip,
} from './live-ask.ts'
import { later } from './live-later.ts'
import { changes, letterNow, orSays, paragraphsOf, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { LivePlan } from './live-plan-card.ts'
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
const QUESTION: Readonly<Record<Missing, readonly [string, string, string]>> = {
  where: [
    'where they want to go, or what kind of place',
    'Ask in one short, warm question where they would like to go, or whether you should choose.',
    'Where would you like to go? Or shall I choose?',
  ],
  when: [
    'when it should be',
    'Ask in one short question when it should be, and for how many days if that is open.',
    'When should it be?',
  ],
  from: [
    'where they start from, and how they want to travel',
    'Ask in one short question where they would start from, and whether by train or by car.',
    'Where would you start from, and by train or by car?',
  ],
}
interface Job {
  plan: LivePlan | null
  trip: Trip | null
  found: Found | null
  asked: Missing[]
  isAt: 'asks' | 'finds' | 'plans'
}
let job: Job | null = null
/** What she has just asked for the plan, as it is told to whoever decides what is meant. */
export const planAsks = (): string | null => {
  const what = job?.isAt === 'asks' ? job.asked.at(-1) : undefined
  return what ? QUESTION[what][0] : null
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

/** They want one: what is known of it is taken from the talk, and then it is asked, or done. */
export function wantsPlan(): void {
  begins(null, job?.asked ?? [])
}
/** With other days it is still the same plan, and the one before is kept as a version of it. */
function begins(plan: LivePlan | null, asked: readonly Missing[]): void {
  job = { plan, trip: null, found: null, asked: [...asked], isAt: 'asks' }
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
  hers('think', 'is putting together what you told her', { timed: true })
  const asked = { lines: lines(), memory: memory(), asked: mine.asked }
  const { trip, missing } = await waits(a, (signal) => ask('trip', asked, signal))
  // Where neither was said, though both were asked: it can't be made up.
  const open = missing ?? (trip.where === '' ? 'where' : trip.start === '' ? 'when' : null)
  if (open !== null) {
    needs(open)
    return null
  }
  mine.trip = trip
  return trip
}
async function looksFor(mine: Job, trip: Trip, plan: LivePlan, a: Going): Promise<Found> {
  if (mine.found) return mine.found
  mine.isAt = 'finds'
  saysIt(
    `You are looking up what there is in ${placeOf(trip)} now: what is open, the way there and the weather. It takes about half a minute. Say so in one short sentence, and that they can go on talking or tell you what they like.`,
    'I’m looking up what there is. Tell me what you like meanwhile.',
  )
  hers('check', `is looking for ${placeOf(trip)}`, { timed: true, acts: [stop()] })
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
  mine.plan ??= opensNew(trip)
  const { plan } = mine
  const isNew = plan.versions.length === 0
  opens(plan.id)
  const found = await looksFor(mine, trip, plan, a)
  mine.isAt = 'plans'
  hers('think', 'is planning the days', { timed: true, acts: [stop()] })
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
const simulated = ({ blocks }: Planned) => blocks.some(({ state }) => state === 'simulated')
function needs(missing: Missing): void {
  if (!job) return
  job.asked.push(missing)
  job.isAt = 'asks'
  const [what, aloud, written] = QUESTION[missing]
  note(`Asks ${what}`)
  rest()
  saysIt(`For the plan you need to know ${what}. ${aloud}`, written)
}
function opensNew(trip: Trip): LivePlan {
  many += 1
  const from = Date.parse(`${trip.start}T12:00:00Z`)
  const days = Array.from({ length: trip.days }, (_, i) => {
    const day = new Date(from + i * 86_400_000)
    const name = day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
    return { date: day.toISOString().slice(0, 10), name: `${name} ${String(day.getUTCDate())}` }
  })
  const plan = new LivePlan(space, `plan-${String(many)}`, trip, days)
  adds(plan)
  return plan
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
    if (its.length > 0) hers('write', `is planning ${name.split(' ')[0] ?? ''}`, { timed: true })
    for (const { id } of its.toSorted((x, y) => x.from - y.from)) {
      herTo(by(plan.blockEl(id), -16))
      await pause(150, a)
      plan.arrives(id)
      await pause(120, a)
    }
  }
}

/* ── Told, and what it means for the letter ── */
/** Said, with the one question of whether the letter should follow, where it says something else now. */
async function tellsOf(plan: LivePlan, what: string, aloud: string, written: string): Promise<void> {
  const carried = await carries(plan, what)
  // What she has to say comes first: a long plan may not fit whole.
  const stands = `How the plan stands now, only for you to know:\n${plan.inWords}`
  if (!carried) return saysIt(`${aloud}\n\n${stands}`, written)
  offers(carried.how)
  saysIt(`${aloud} Then ask them this: “${carried.ask}”\n\n${stands}`, `${written} ${carried.ask}`)
}
async function carries(plan: LivePlan, what: string): Promise<{ how: string; ask: string } | null> {
  const letter = letterNow()
  if (!letter || letter.versions.length === 0) return null
  const words = paragraphsOf(letter)
    .map(({ parts }) => parts.map(({ t }) => t).join(' '))
    .join('\n')
  const is = await ask('carry', { letter: words, plan: plan.whole, what }).catch(() => null)
  return is?.needs ? is : null
}
function offers(how: string): void {
  asks([
    { label: 'Yes, change the letter', run: () => changes(how, null) },
    {
      label: 'Leave the letter',
      quiet: true,
      run: () => {
        note('The letter stays as it is: you said so')
        rest()
      },
    },
  ])
}
/** They changed it by hand: whether the letter still goes with it is looked at, and only then is anything said. */
export function movedByHand(plan: LivePlan, what: string): void {
  void carries(plan, what).then((is) => {
    if (!is) return
    later(() => {
      if (now().choices.length > 0) return
      offers(is.how)
      saysIt(`They have changed the plan by hand: ${what}. Ask them this: “${is.ask}”`, is.ask)
    })
  })
}

/* ── Changed as it is said ── */
export function changesPlan(latest: string): void {
  const plan = planNow()
  if (!plan) return wantsPlan()
  opens(plan.id)
  plan.show(plan.versions.length - 1)
  const before = plan.versions.length
  orSays(
    'change the plan',
    () => changesPlan(latest),
    async (a) => {
      hers('think', 'is looking at the plan', { timed: true })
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
  const what = is.does === 'remove' ? out(plan, one) : isWay(one) ? goesAt(plan, one, whereTo(one, is)) : null
  if (what !== null) return isSo(plan, what)
  // What no longer fits around it is planned anew.
  if (is.does === 'remove' || isWay(one)) return thinksAnew(plan, latest, '', a)
  return puts(plan, one.id, whereTo(one, is), { latest, isLoose: is.does === 'move' && !is.exact })
}
function leavesIt(is: Move): void {
  rest()
  const asked = is.ask || 'Which part of the plan do you mean?'
  if (is.does === 'unclear') return saysIt(`It is not clear what in the plan they mean. Ask: “${asked}”`, asked)
  saysIt(
    'The plan is like that already, and nothing was changed. If they agreed to something, take it kindly in a few words. If they want something else, ask what.',
    'It’s like that already.',
  )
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
    timed: true,
    acts: [{ label: 'Stop', quiet: true, run: () => stopsChange(plan) }],
  })
  if (search)
    saysIt(`You are looking that up now: ${search}. Say so in a few words.`, `I’m looking for that: ${search}.`)
  const asked = { plan: plan.whole, latest, lines: lines(), search }
  const is = await waits(a, (signal) => asksLong('replan', asked, (tell) => finds(plan, tell), signal))
  await untilQuiet(a)
  const was = plan.inWords
  plan.becomes(is)
  await arrives(plan, a)
  if (plan.inWords === was) {
    rest()
    return saysIt(
      'You did not find a way to do that: the plan is as it was. Say so honestly in one sentence, and ask what matters most to them.',
      'I didn’t find a way to do that. The plan is as it was. What matters most to you?',
    )
  }
  return isSo(plan, is.why)
}
function stopsChange(plan: LivePlan): void {
  doing(async () => {
    await Promise.resolve()
    plan.show(plan.versions.length - 1)
    note('You stopped the change', 'stop')
    hers('stopped', 'stopped: you asked her to', {
      why: 'The plan is as it was.',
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
export function undoesPlan(): void {
  const plan = planNow()
  if (!plan || plan.versions.length < 2) {
    return saysIt('There is nothing in the plan to take back. Say so in a few words.', 'There’s nothing to take back.')
  }
  opens(plan.id)
  plan.undo()
  note('The plan is as it was before the last change')
  rest()
  saysIt(
    `The last change to the plan is taken back. Say in a few words that it is as before.\n\nHow the plan stands now, only for you to know:\n${plan.inWords}`,
    'It’s as it was before.',
  )
}
/** As a file for their own calendar. */
export function toCalendar(): void {
  const plan = planNow()
  if (!plan) return rest()
  opens(plan.id)
  plan.save()
  note('Made a calendar file of the plan')
  rest()
  saysIt(
    'The plan was saved as a calendar file on their computer: once they open it, all of it goes into their own calendar. Say that in one sentence.',
    'It’s saved as a calendar file. Open it, and all of it goes into your calendar.',
  )
}
