// Their own week, filled while they tell it: each thing goes in as it is said (live/week.mjs, live-week-rules.ts), an outing is looked up
// meanwhile, and she says only what really stands there now, what does not yet, and asks one thing at a time.
import { adds, asks, hers, herTo, note, opens, removes, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now, type Act } from '../src/next/self/store.ts'
import {
  ask,
  whyOf,
  type Compared,
  type Entry,
  type Planned,
  type Room,
  type Trip,
  type WeekState,
  type Missing,
  type Wants,
  type WeekTold,
} from './live-ask.ts'
import { aboutOf, asksOf, opens as openFor } from './live-brief.ts'
import { tellsOf } from './live-carry.ts'
import { withLegs } from './live-legs.ts'
import type { OneTrip } from './live-one-trip.ts'
import { inMinutes, legsIn } from './live-one-view.ts'
import { later } from './live-later.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { waySaid } from './live-news.ts'
import { after } from './live-plan-card.ts'
import { asksHome, changedBy, changesTrip, offersTrip, opensTrip } from './live-trip.ts'
import { endsOf } from './live-route-card.ts'
import { LiveTrip } from './live-trip-card.ts'
import { chooses, factsOf, type Choice } from './live-trip-rules.ts'
import { anew, dayAt, finds, hears, isBeingPlanned, type Run } from './live-trip-there.ts'
import { opensWeek, LiveWeek } from './live-week-card.ts'
import { dateOf, daysAround, weekAt, weekOfDay } from './live-week-days.ts'
import { isGoogles } from './live-google-rules.ts'
import { bare, clock, entryOf, moved } from './live-week-rules.ts'
import { by, doing, pause, type Going } from './self-act.ts'

let many = 0
/** What was said and is not in it yet. */
let told: string[] = []
let isAt = false
/** She is putting things in: what they say meanwhile goes in as well. */
export const isFilling = (): boolean => isAt
let asking = 'what is already fixed in their week, and what should find room in it'
/** What she has asked last, as it is told to whoever decides what is meant. */
export const weekAsks = (): string => asking
/** She has asked for something in particular: what they say now is for the week, however it sounds. */
let isAsked = false
export const awaitsWeek = (): boolean => isAsked
/** There is an outing whose way or place is still open: a place they look for is for that. */
export const isOpenOuting = (plan: LiveWeek | null): boolean =>
  plan?.state.entries.some(({ kind, planned }) => kind === 'outing' && !planned) ?? false
/** Each thing is asked once; after that it only stands above the week. */
const asked = new WeakMap<LiveWeek, Set<string>>()
interface Looks {
  key: string
  stop: AbortController
  isOver: boolean
  card?: LiveTrip
  /** Said while the day was being planned already: done as soon as it is there. */
  more: string[]
}
/** What is being looked up, for which day and from where. */
const lookups = new Map<string, Looks>()
/** The days away that are looked up and planned just now, by name. */
export const inWork = (plan: LiveWeek): string[] =>
  plan.state.entries.filter(({ id }) => lookups.get(`${plan.id} ${id}`)?.isOver === false).map(({ name }) => name)

/** Its days are seen at once, and what was already told goes in. */
export function beginsWeek(trip: Trip): void {
  many += 1
  const plan = opensWeek(space, `week-${String(many)}`, daysAround(dateOf(), trip.start, trip.days))
  adds(plan)
  opens(plan.id)
  plan.keep('sophia', 'The empty week')
  const last = lines()
    .filter(({ who }) => who === 'you')
    .at(-1)
  tellsWeek(plan, last?.text ?? '')
}
export function tellsWeek(plan: LiveWeek, latest: string): void {
  told.push(latest)
  if (isAt) return
  opens(plan.id)
  fills(plan)
}
const fills = (plan: LiveWeek): void => {
  orSays(
    'put it into the week',
    () => fills(plan),
    async (a) => {
      isAt = true
      try {
        await takesIn(plan, a)
      } finally {
        isAt = false
      }
    },
    () => {
      told = []
      rest()
    },
  )
}
/** As long as they go on telling, it goes on; only then does she say anything. */
async function takesIn(plan: LiveWeek, a: Going): Promise<void> {
  plan.show(plan.versions.length - 1)
  const [before, wasEmpty] = [plan.said, plan.state.entries.length === 0]
  const wasOpen = new Set(plan.missing.map((one) => plan.whyNot(one)))
  const refused: Refusal[] = []
  let said = ''
  let [question, isHeard, trip] = ['', false, '']
  while (told.length > 0) {
    hers('write', 'is putting it into your week')
    const some = told.length
    const is = await waits(a, (signal) => ask('week', askedOf(plan), signal))
    said = told.slice(0, some).join(' ')
    told = told.slice(some)
    question = is.ask
    isHeard ||= is.entries.length > 0
    trip = takes(plan, is, refused) || is.trip || trip
    await arrives(plan, a)
    await untilQuiet(a)
  }
  takesTripsIn(plan)
  await arrives(plan, a)
  const news = plan.since(before)
  const gone = [...before.keys()].flatMap((id) =>
    plan.said.has(id) || id.startsWith('g') ? [] : [`Not in the week any more: ${before.get(id) ?? ''}`],
  )
  const isNew = news.length > 0 || gone.length > 0
  const what = [...news, ...gone].join(' ')
  if (isNew) {
    plan.keep('sophia', wasEmpty ? 'What you told me' : what)
    note(`In the week: ${what}`)
  } else plan.holds()
  await hearsOutings(plan, a)
  rest()
  const lookingUp = goesLooking(plan)
  if (isOfTrip(plan, trip, { said, isNew, isLooking: lookingUp.length > 0 })) return
  const noted = plan.missing.map((one) => plan.whyNot(one)).filter((why) => !wasOpen.has(why))
  await says(plan, { what, isNew, isHeard, noted, question, refused, looks: lookingUp, took: tookOf(plan, news) })
}
/** Whether what they said is taken care of there: it is about the day away by itself. */
function isOfTrip(plan: LiveWeek, id: string, is: { said: string; isNew: boolean; isLooking: boolean }): boolean {
  const [e, looks] = [plan.entry(id), lookups.get(`${plan.id} ${id}`)]
  if (e?.planned && looks?.isOver === false) {
    // It goes to that day first, and whatever else they said of it comes right after.
    looks.more.push(is.said)
    return false
  }
  return e !== undefined && !is.isLooking && goesToTrip(plan, id, is.said, is.isNew)
}
/** Their week as it stands, with what they said since. */
const askedOf = (plan: LiveWeek): Record<string, unknown> => ({
  days: plan.whole.days,
  week: plan.week,
  entries: plan.state.entries.map(toldOf),
  parts: plan.whole.blocks
    .map(
      (b) =>
        `${b.id}: day ${String(b.day)}, ${b.allDay ? 'all day' : `${clock(b.from)} to ${clock(b.from + b.len)}${after(b)}`} ${b.name}`,
    )
    .join('\n'),
  open: plan.laidOut.open.map((one) => `${one.entry}: ${plan.whyNot(one)}${offered(one)}`).join('\n'),
  lines: lines(),
  latest: told.join(' '),
  pressed: plan.pressed,
})
/** What is Google's is told as such; where it can be opened is nobody else's. Of a planned day the hours are the trip's own. */
function toldOf({ google, planned, ...e }: Entry): Record<string, unknown> {
  if (planned) return { ...e, isPlanned: true }
  return google === undefined ? e : { ...e, isGoogles: true }
}
const offered = ({ offer }: Room): string =>
  offer ? ` Proposed: day ${String(offer.day)} at ${clock(offer.from)}, ${String(offer.len)} hours.` : ''
/** What she had to guess of it is said. */
const tookOf = (plan: LiveWeek, news: readonly string[]): string =>
  plan.state.entries
    .filter(({ id, took }) => took !== '' && news.includes(plan.said.get(id) ?? ''))
    .map(({ took }) => took)
    .join(', ')

/* ── What was told, taken in ── */
interface Refusal {
  why: string
  run: () => void
}
const SAME = ['kind', 'from', 'earliest', 'latest', 'len', 'times'] as const
const isSame = (a: Entry, b: Entry): boolean =>
  SAME.every((one) => a[one] === b[one]) && a.days.join() === b.days.join()
const named = (where: string): string => where.toLowerCase().replaceAll(/\b(?:the|in|region|area|of)\b|[^\p{L}]/gu, '')
const isSamePlace = (a: string, b: string): boolean => named(b) === '' || named(a) === named(b)
/** What was looked up for an outing holds as long as it is the same one. */
function merged(old: Entry | undefined, is: Entry): Entry {
  if (!old || old.kind !== 'outing' || is.kind !== 'outing' || !old.planned) return is
  if (!isSamePlace(old.where, is.where)) return is
  // Its hours are those of the trip, and only the trip changes them.
  const { days, home, by: goes, anyway } = is
  return {
    ...old,
    days: days.length > 0 ? days.slice(0, 1) : old.days,
    home: home || old.home,
    by: goes === 'none' || goes === 'unknown' ? old.by : goes,
    anyway,
  }
}
/** Another hour than it has: that is for the trip itself, whoever wrote it down here. */
const isElsewhen = (old: Entry | undefined, is: Entry): boolean =>
  old?.planned !== undefined &&
  is.from !== null &&
  !old.planned.some(({ from }) => Math.abs(from - (is.from ?? 0)) < 0.1)
const without = <T>(all: Readonly<Record<string, T>>, isOut: (id: string) => boolean): Record<string, T> =>
  Object.fromEntries(Object.entries(all).filter(([id]) => !isOut(id)))
/** What they told is in the week; and which trip of theirs it is about, where an hour of that is meant. */
function takes(plan: LiveWeek, is: WeekTold, refused: Refusal[]): string {
  let state: WeekState = plan.state
  let trip = is.entries.find((e) => isElsewhen(plan.entry(e.id), e))?.id ?? ''
  const news = new Map(is.entries.map((e) => [e.id, e]))
  // Another hour for all of it: where single ones had been put no longer counts.
  const changed = new Set(state.entries.filter((e) => !isSame(e, news.get(e.id) ?? e)).map(({ id }) => id))
  const isOver = (id: string) => changed.has(entryOf(id)) || is.gone.includes(entryOf(id))
  const kept = state.entries.filter(({ id }) => !is.gone.includes(id))
  state = {
    entries: [
      ...kept.map((e) => merged(e, news.get(e.id) ?? e)),
      ...is.entries.filter(({ id }) => !kept.some((e) => e.id === id)),
    ],
    put: without(state.put, isOver),
    out: state.out.filter((id) => !isOver(id)),
  }
  state = takesOut(state, is.outs)
  plan.fills(state)
  const other = is.start === '' ? null : weekAt(plan.whole.days, is.start, 7)
  if (other) plan.turnsTo(other)
  for (const { id, ...to } of is.puts) {
    const e = plan.entry(id)
    if (!e) continue
    if (plan.ofTrip(id, to)) {
      trip = e.id
      continue
    }
    if (id.endsWith('-new')) {
      const free = Array.from({ length: 9 }, (_, i) => `${e.id}-n${String(i)}`).find((one) => !(one in plan.state.put))
      if (free) plan.fills({ ...plan.state, put: { ...plan.state.put, [free]: to } })
      continue
    }
    const put = moved(plan.state, plan.laidOut, id, to)
    if ('week' in put) plan.fills(put.week)
    else
      refused.push({
        why: `${plan.nameOf(id)} can’t go to ${plan.dayOf(to.day)} at ${clock(to.from)}: ${put.with ? `${plan.nameOf(put.with.id)} is there from ${clock(put.with.from)} to ${clock(put.with.from + put.with.len)}` : 'the day isn’t long enough'}.`,
        run: () => {
          const anyway = moved(plan.state, plan.laidOut, id, to, true)
          if ('week' in anyway) changesTo(plan, anyway.week)
        },
      })
  }
  return trip
}
function takesOut(state: WeekState, ids: readonly string[]): WeekState {
  const outs = ids.map((id) => id.split('~')[0] ?? id)
  const whole = new Set(
    outs.filter((id) => state.entries.some((e) => e.id === entryOf(id) && e.kind === 'outing')).map(entryOf),
  )
  const out = [...new Set([...state.out, ...outs.filter((id) => !whole.has(entryOf(id)))])]
  const isLeft = (e: Entry) =>
    !whole.has(e.id) &&
    out.filter((id) => entryOf(id) === e.id).length < (e.kind === 'set' ? Math.max(1, e.days.length) : e.times)
  const entries = state.entries.filter(isLeft)
  const isThere = (id: string) => entries.some((e) => e.id === entryOf(id))
  return { entries, put: without(state.put, (id) => !isThere(id) || out.includes(id)), out: out.filter(isThere) }
}
/** What is new in it comes, one after another. */
async function arrives(plan: LiveWeek, a: Going): Promise<void> {
  const its = plan.blocks.filter(({ id }) => !(plan.blockEl(id)?.hasAttribute('data-on') ?? true))
  plan.reveals(its.map(({ id }) => id))
  for (const { id } of its.toSorted((x, y) => x.day - y.day || x.from - y.from)) {
    if (plan.isInSight(id)) herTo(by(plan.blockEl(id), -16))
    plan.arrives(id)
    await pause(90, a)
  }
}
/** Pressed: it is done as it was offered. */
function changesTo(plan: LiveWeek, state: WeekState): void {
  doing(async (a) => {
    const before = plan.said
    plan.fills(state)
    await arrives(plan, a)
    const what = plan.since(before).join(' ')
    plan.keep('sophia', what)
    note(`In the week: ${what}`)
    rest()
    // A day away that goes to another day is looked up for that one.
    const looks = goesLooking(plan)
    await says(plan, { what, isNew: true, isHeard: true, noted: [], question: '', refused: [], looks, took: '' })
  })
}

/* ── What she says of it, and the one thing she asks ── */
interface Tells {
  what: string
  isNew: boolean
  /** Something of what they said was written down, whether it changes the week or not. */
  isHeard: boolean
  /** Heard, and not in it yet. */
  noted: readonly string[]
  question: string
  refused: readonly Refusal[]
  looks: readonly string[]
  took: string
}
interface Question {
  key: string
  asks: string
  /** As it is told to whoever decides what the answer means. */
  about: string
  acts?: readonly Act[]
  /** It is asked now, and not again. */
  isAsked?: () => void
}
/** A day away and something else at the same time: both stand there until they say which should move. */
function bothQuestion(plan: LiveWeek, e: Entry, is: Room): Question {
  const other = is.with ? plan.nameOf(is.with.id) : 'the other'
  const entries = plan.state.entries.map((one) => (one === e ? { ...e, anyway: true } : one))
  return {
    key: `${is.entry} ${is.why} ${other}`,
    about: `which of the two should move, ${e.name} or ${other}, or whether both stay`,
    asks: `${plan.whyNot(is)} Which of the two should move?`,
    acts: [{ label: 'Leave both', run: () => changesTo(plan, { ...plan.state, entries }) }],
  }
}
function openQuestion(plan: LiveWeek, is: Room): Question | null {
  const e = plan.entry(is.entry)
  if (!e) return null
  const key = `${is.entry} ${is.why}`
  const leave: Act = { label: 'Leave it open', quiet: true, run: rest }
  if (is.why === 'hour')
    return {
      key,
      about: `when ${e.name} is`,
      asks: `What time is ${e.name}${is.day === undefined ? '' : ` on ${plan.dayOf(is.day)}`}?`,
    }
  if (is.why === 'clash' && is.with && is.at) {
    const anyway = {
      ...plan.state,
      entries: plan.state.entries.map((one) => (one === e ? { ...e, anyway: true } : one)),
    }
    return {
      key,
      about: `whether ${e.name} should be at the same time as ${plan.nameOf(is.with.id)}, or when else`,
      asks: `${plan.whyNot(is)} Shall I put it there all the same, or when would it be better?`,
      acts: [{ label: 'Put it there', run: () => changesTo(plan, anyway) }, leave],
    }
  }
  if (is.why === 'both') return bothQuestion(plan, e, is)
  if (is.why === 'named') {
    const isTold = { ...plan.state, entries: plan.state.entries.map((one) => (one === e ? { ...e, told: true } : one)) }
    return {
      key,
      about: `when ${e.name} should be, or whether she should find a time`,
      asks: `When would you like ${inside(e.name)}, or shall I find a time?`,
      acts: [
        { label: 'Find a time', run: () => changesTo(plan, isTold) },
        { label: 'Later', quiet: true, run: rest },
      ],
    }
  }
  const { offer } = is
  if (!offer) return { key, about: `when ${e.name} could be`, asks: `${plan.whyNot(is)} When could it be instead?` }
  const free = `${e.id}-n${String(Object.keys(plan.state.put).length)}`
  const { isTight, ...to } = offer
  const next = `${plan.dayOf(offer.day)} at ${clock(offer.from)}`
  return {
    key: `${key} ${next}`,
    about: `whether ${e.name} may be on ${next}`,
    asks: `${plan.whyNot(is)} ${isTight ? `On ${next} it would only just fit, right before or after something else.` : `There is room on ${next}.`} Shall I put it there?`,
    acts: [
      { label: `Yes, ${next}`, run: () => changesTo(plan, { ...plan.state, put: { ...plan.state.put, [free]: to } }) },
      leave,
    ],
  }
}
/** As it is called within a sentence: «the dinner», and still «New Year’s Eve party». */
const inside = (name: string): string =>
  /^\p{Lu}\S*\s+(?:\S+\s+)*?\p{Lu}/u.test(name) ? name : `${name.charAt(0).toLowerCase()}${name.slice(1)}`
/** For a day away: what has to be known before it is looked up and planned, at most two things at a time. */
function tripQuestion(plan: LiveWeek): Question | null {
  for (const e of plan.state.entries) {
    if (e.kind !== 'outing' || e.planned || isLooking(plan, e)) continue
    const open = openOf(plan, e)
    if (open.length === 0) continue
    const question = asksOf(open, briefs.get(briefKey(plan, e))?.by)
    return {
      key: `${e.id} trip ${open.join(' ')}`,
      about: `for ${e.name}: ${aboutOf(open)}`,
      asks: `For ${inside(e.name)}: ${question.charAt(0).toLowerCase()}${question.slice(1)}`,
      isAsked: () => {
        askedFor.set(briefKey(plan, e), [...(askedFor.get(briefKey(plan, e)) ?? []), ...open])
      },
    }
  }
  return null
}
function nextQuestion(plan: LiveWeek, { question, refused }: Tells): Question | null {
  const was = asked.get(plan) ?? new Set<string>()
  asked.set(plan, was)
  const [no] = refused
  const all: (Question | null)[] = [
    question === '' ? null : { key: question, asks: question, about: question },
    no
      ? {
          key: no.why,
          asks: `${no.why} Shall I put it there all the same?`,
          about: 'whether it should go there all the same',
          acts: [
            { label: 'Put it there', run: no.run },
            { label: 'Leave it', quiet: true, run: rest },
          ],
        }
      : null,
    ...plan.laidOut.open.filter(({ why }) => why !== 'named').map((is) => openQuestion(plan, is)),
    tripQuestion(plan),
    ...plan.laidOut.open.filter(({ why }) => why === 'named').map((is) => openQuestion(plan, is)),
    { key: 'more', asks: 'What else belongs in your week?', about: 'what else belongs in their week' },
  ]
  const is = all.find((one) => one !== null && !was.has(one.key)) ?? null
  if (is) was.add(is.key)
  is?.isAsked?.()
  return is
}
let offers: () => boolean = () => false
/** Told whether their own calendar can be connected, and then there is a button for it (live-google.ts). */
export const emptyBy = (is: typeof offers): void => {
  offers = is
}
/** There is nothing of it yet: which week it is, and what is fixed in it. */
function saysEmpty(plan: LiveWeek): void {
  asking = 'what is already fixed in their week, and what should find room in it'
  const { week } = plan
  const [from, to, was] = [plan.names[week.from] ?? '', plan.names[week.to] ?? '', asked.get(plan)]
  if (was?.has('empty'))
    return saysIt(
      'Their week is still empty, and they see it. Ask in one short question what is already fixed in it, such as work or appointments.',
      'What is already fixed in it?',
    )
  was?.add('empty')
  // What stands in their own calendar needs nobody to tell it.
  const isOffered = offers()
  saysIt(
    `Their calendar is open beside them, from ${from} to ${to}, and nothing is in it yet. Say which days it shows, in a few words, and ask what is already fixed, such as work or appointments.${isOffered ? ' There is a button now to connect their Google Calendar: say in a few words that they can press it instead, and you see what stands there.' : ''}`,
    `Here’s your week, ${from} to ${to}. What is already fixed?${isOffered ? ' Or press the button, and I’ll see it in your Google Calendar.' : ''}`,
  )
}
/** Only what is so: what is new in it, or that it was only noted, or that nothing is different. */
function newsOf({ isNew, isHeard, what, noted }: Tells): string {
  if (isNew)
    return `This is new in their week, and they see it: ${what} Say in a few words what is different, without its days and hours, for they are looking at them, and nothing that is not there. Never say that the week is complete.`
  if (noted.length > 0)
    return 'You have noted it, and it is not in the week yet. Say that you have noted it, in a few words.'
  if (isHeard)
    return 'You have noted it; the times in the week are as they were. Say that you have noted it, in a few words.'
  return 'Nothing in the week was changed, so do not say that you changed anything. If they asked something, answer it from how their week stands. Otherwise take what they said kindly, in a few words.'
}
/** What else she has to say of it. */
const besides = ({ noted, took, looks }: Tells): string =>
  [
    noted.length > 0 && `Not in it yet: ${noted.join(' ')}`,
    took !== '' && `You understood “${took}”: say so, so that they can put it right.`,
    looks.length > 0 &&
      `You are looking up ${looks.join(' and ')} on the web now; that takes about half a minute. Say so.`,
  ]
    .filter(Boolean)
    .join(' ')
async function says(plan: LiveWeek, is: Tells): Promise<void> {
  const next = nextQuestion(plan, is)
  asking = next?.about ?? 'what else belongs in their week'
  isAsked = next !== null && next.key !== 'more'
  if (plan.state.entries.length === 0) return saysEmpty(plan)
  if (next?.acts) asks(next.acts)
  const then = next ? `Then ask only this: “${next.asks}”` : 'Ask nothing more.'
  const written = [is.isNew ? 'It’s in your week.' : 'Alright.', next?.asks].filter(Boolean).join(' ')
  await tellsOf(plan, is.what, [newsOf(is), besides(is), then].filter(Boolean).join(' '), written)
}

/* ── A day away in it, looked up while they go on (live-trip.ts) ── */
const trips = new WeakMap<LiveTrip, { week: LiveWeek; entry: string }>()
export const weekOfTrip = (card: LiveTrip): LiveWeek | null => trips.get(card)?.week ?? null
const dayOf = (plan: LiveWeek, e: Entry): number =>
  (e.planned ? undefined : plan.laidOut.parts.find((p) => p.entry === e.id && p.is === 'outing')?.day) ?? e.days[0] ?? 0
const homeOf = (plan: LiveWeek, e: Entry): string => e.home || (briefs.get(briefKey(plan, e))?.home ?? '')
/** On that day, from there, by that: with another of these it is looked up anew. */
const keyOf = (plan: LiveWeek, e: Entry): string =>
  [homeOf(plan, e), e.by, plan.whole.days[dayOf(plan, e)]?.date ?? ''].join(' ')
/** What else is on that day leaves so much of it. */
function between(plan: LiveWeek, e: Entry, day: number): NonNullable<Trip['between']> {
  const its = plan.laidOut.parts.filter((p) => p.day === day && p.entry !== e.id)
  const [ends, begins] = [
    its.filter(({ from, len }) => from + len <= 11).map(({ from, len }) => from + len),
    its.filter(({ from }) => from >= 14).map(({ from }) => from),
  ]
  return {
    from: ends.length > 0 ? Math.max(...ends) : null,
    to: begins.length > 0 ? Math.min(...begins) - 0.5 : null,
  }
}
function tripOf(plan: LiveWeek, e: Entry): Trip {
  const day = dayOf(plan, e)
  const wants = briefs.get(briefKey(plan, e))
  return {
    kind: 'trip',
    name: e.name,
    where: wants?.where || e.where || e.name,
    isPlace: wants?.isFixed ?? false,
    start: plan.whole.days[day]?.date ?? '',
    days: 1,
    from: homeOf(plan, e),
    ...(wants && { wants }),
    by: e.by,
    party: '',
    wishes: [],
    between: between(plan, e, day),
  }
}
/* ── What they want of a day away, before it is looked up ── */
const briefs = new Map<string, Wants>()
/** What was asked for each already. */
const askedFor = new Map<string, readonly Missing[]>()
const briefKey = (plan: LiveWeek, e: Entry): string => `${plan.id} ${e.id}`
const isLooking = (plan: LiveWeek, e: Entry): boolean => lookups.get(briefKey(plan, e))?.isOver === false
/** What would change the plan and isn't known yet. */
function openOf(plan: LiveWeek, e: Entry): Missing[] {
  const [wants, was] = [briefs.get(briefKey(plan, e)), askedFor.get(briefKey(plan, e)) ?? []]
  const all: Missing[] = [
    ...(e.home === '' && !wants?.home ? (['from'] as const) : []),
    ...(e.where === '' && !wants?.where ? (['where'] as const) : []),
  ]
  return [...all.filter((one) => !was.includes(one)), ...(wants ? openFor(wants, was) : [])].slice(0, 2)
}
/** Each that isn't planned yet is written down from the talk as it stands now; that takes a second. */
async function hearsOutings(plan: LiveWeek, a: Going): Promise<void> {
  const its = plan.state.entries.filter((e) => e.kind === 'outing' && !e.planned && !isLooking(plan, e))
  if (its.length === 0) return
  hers('think', 'is making sure she understood')
  await Promise.all(
    its.map(async (e) => {
      const key = briefKey(plan, e)
      briefs.set(key, await hears(tripOf(plan, e), briefs.get(key) ?? null, (is) => waits(a, is)))
    }),
  )
}
export function goesLooking(plan: LiveWeek): string[] {
  // From nowhere in particular nothing can be found that is near.
  const its = plan.state.entries.filter((e) => {
    const was = lookups.get(`${plan.id} ${e.id}`)
    // Another place than the one it was found for has nothing known of it.
    const isNew = was?.key !== keyOf(plan, e) || (was.isOver && !e.planned)
    return e.kind === 'outing' && homeOf(plan, e) !== '' && isNew && openOf(plan, e).length === 0
  })
  for (const e of its) {
    lookups.get(`${plan.id} ${e.id}`)?.stop.abort()
    void looksFor(plan, e)
  }
  return its.map(({ name, where }) => `${name}${where === '' ? '' : ` in ${where}`}`)
}
/** Said more of while it is looked up: it is planned with that, and only where the place is still open does it begin anew. */
function looksWith(plan: LiveWeek, e: Entry, latest: string): void {
  const looks = lookups.get(`${plan.id} ${e.id}`)
  if (!looks?.card || looks.isOver || isStillOpen(looks.card, e)) {
    looks?.stop.abort()
    void looksFor(plan, e)
    // What they want of it is read from the talk once more before it is planned (live-trip.ts); after that it is a change of the plan.
  } else if (isBeingPlanned(looks.card)) looks.more.push(latest)
  note(`Plans ${e.name} with that`)
}
/** Nobody knows yet where it goes, or it goes somewhere else now. */
const isStillOpen = ({ compared, trip }: LiveTrip, { where }: Entry): boolean =>
  !compared && !(trip.wants?.isFixed === true && isSamePlace(trip.where, where))
const saysWith = (e: Entry): void =>
  saysIt(
    `You heard it, and ${e.name} is being planned with that now; it takes about half a minute. Say in one short sentence what you have understood of it.`,
    'I heard it, and I’m planning the day with that.',
  )

async function looksFor(plan: LiveWeek, e: Entry): Promise<void> {
  const [mine, stop] = [`${plan.id} ${e.id}`, new AbortController()]
  const looks: Looks = { key: keyOf(plan, e), stop, isOver: false, more: [] }
  lookups.set(mine, looks)
  note(`Is looking up ${e.name}`)
  const trip = tripOf(plan, e)
  const old = plan.trips.get(e.id)
  const card = old?.date === trip.start ? old : opensTrip(trip, plan.whole.days.slice(dayOf(plan, e)).slice(0, 1))
  card.trip = trip
  looks.card = card
  try {
    const { but } = await makesDay(plan, e, { card, old, run: (is) => is(stop.signal) })
    looks.isOver = true
    trips.set(card, { week: plan, entry: e.id })
    plan.trips.set(e.id, card)
    if (old && card !== old) removes(old.id)
    card.keep('sophia', 'The day')
    card.follows = () => follows(card)
    later(() => isFound(plan, e.id, card, but))
    if (looks.more.length > 0) later(() => changesTrip(card, looks.more.join(' ')))
  } catch (error) {
    if (card !== old) removes(card.id)
    // Another day or another start: it is looked up anew.
    if (stop.signal.aborted) return
    // What is planned stays on the day it is planned for.
    if (old && e.planned) takesTrip(plan, e.id, old)
    isNotFound(e, mine, whyOf(error))
  }
}
function isNotFound(e: Entry, mine: string, why: string): void {
  lookups.delete(mine)
  note(`Couldn’t look up ${e.name}: ${why}`, 'no')
  later(() =>
    saysIt(
      `You could not look up ${e.name}. ${why} It stays in the week as it was. Say so in one sentence.`,
      `I couldn’t look up ${e.name}. ${why}`,
    ),
  )
}
const quiet = (): void => undefined
/** The same places on another day, or by other means, where they are known; else they are looked for. And then the day in one of them. */
async function makesDay(
  plan: LiveWeek,
  e: Entry,
  { card, old, run }: { card: LiveTrip; old: LiveTrip | undefined; run: Run },
): Promise<Choice> {
  const before = e.planned ? old?.compared : null
  const compared = before
    ? await anew(
        card,
        {
          ...before,
          wants: { ...before.wants, home: homeOf(plan, e), by: byOf(e, before), ...hoursIn(plan, e, before) },
        },
        run,
      )
    : await finds(card, run, quiet)
  const same = before && compared.spots.find(({ id, way }) => id === old?.chosen?.id && way !== null)
  const choice = same ? { spot: same, isWhole: true, but: '' } : chooses(compared)
  card.takesPlaces(compared, choice.spot)
  if (!choice.spot) throw new Error('No place was found for it')
  card.becomes(await dayAt(card, compared, choice.spot, { run, came: quiet, one: goesAlong(plan, e, old?.kept) }))
  card.allArrive()
  return choice
}
/** What they said of their hours holds on another day as well; what else is on that day may leave them less. */
const hoursIn = (plan: LiveWeek, e: Entry, { wants }: Compared): Pick<Wants, 'leave' | 'backBy'> => {
  const { from, to } = between(plan, e, dayOf(plan, e))
  const leave = from === null ? wants.leave : Math.max(from, wants.leave ?? 0)
  return { leave, backBy: to === null ? wants.backBy : Math.min(to, wants.backBy ?? to) }
}
const byOf = (e: Entry, { wants }: Compared): 'car' | 'train' => (e.by === 'car' || e.by === 'train' ? e.by : wants.by)
/** To another day the trip goes as it is; one with a program is planned round what else is on that day. */
function goesAlong(plan: LiveWeek, e: Entry, one: OneTrip | null | undefined): OneTrip | null {
  if (one?.size !== 'day') return one ?? null
  const { from, to } = between(plan, e, dayOf(plan, e))
  const [leaves, home] = [inMinutes(from ?? 0), inMinutes(to ?? 99)]
  return {
    ...one,
    ...(leaves > (one.leave?.at ?? 0) && { leave: { at: leaves, isExact: false } }),
    ...(home < (one.homeBy ?? inMinutes(99)) && { homeBy: home, homeFrom: null }),
  }
}
/** What one does there and when, as the day has it: it is planned in one place, and told in both. */
const stepsOf = ({ blocks }: Planned): string =>
  withLegs(blocks)
    .filter(({ kind }) => kind === 'thing')
    .map(({ from, name }) => `${clock(from)} ${name}`)
    .join(', ')
/** They said when they have to be there, or when it begins. */
const isTheirHour = ({ compared }: LiveTrip): boolean =>
  compared !== null && (compared.wants.arriveBy !== null || compared.wants.things.some((t) => t.from !== null))
/** The day away as their week has it: every part of the trip, as it stands there. */
function fromTrip(e: Entry, card: LiveTrip): Entry {
  const { whole, chosen, compared } = card
  // Who goes for one thing calls it by that, and not by the town.
  const name = compared?.wants.size === 'only' ? e.name : whole.found.place || e.name
  return {
    ...e,
    name,
    planned: legsIn(whole, name),
    what: chosen?.what ?? '',
    steps: stepsOf(whole),
    source: chosen?.source ?? '',
    by: compared?.wants.by ?? e.by,
    isTheirs: isTheirHour(card),
    // Where it was thought to begin before it was planned no longer counts.
    from: null,
    weather: whole.found.weather,
  }
}
const wordsIn = (name: string): string[] => name.toLowerCase().match(/\p{L}{4,}/gu) ?? []
/** Told for that day by itself, and part of the day away by now: it stands there once, with the way it goes along with. */
function isPartOf(one: Entry, { id, planned = [] }: Entry, day: number | undefined): boolean {
  if (one.id === id || one.kind !== 'set' || isGoogles(one) || one.days.length !== 1 || one.days[0] !== day)
    return false
  const { from, len, name } = one
  if (from === null) return false
  return planned.some(
    (leg) =>
      leg.is === 'outing' &&
      leg.from < from + len &&
      from < leg.from + leg.len &&
      wordsIn(leg.name).some((word) => wordsIn(name).includes(word)),
  )
}
function takesTrip(plan: LiveWeek, id: string, card: LiveTrip): string {
  const before = plan.said
  const { entries, put } = plan.state
  const day = dayIn(plan, card)
  const found = entries.map((one) =>
    one.id === id ? { ...fromTrip(one, card), days: day < 0 ? one.days : [day] } : one,
  )
  const own = found.find((one) => one.id === id)
  const on = found.filter((one) => !own || !isPartOf(one, own, day))
  // Where it was put before it was planned no longer counts.
  plan.fills({ ...plan.state, entries: on, put: without(put, (one) => entryOf(one) === id) })
  plan.allArrive()
  card.isIn(true)
  const e = plan.entry(id)
  // By this it is known already: the same day, start and means are not looked up again.
  const mine = lookups.get(`${plan.id} ${id}`)
  if (e && mine) mine.key = keyOf(plan, e)
  return plan.since(before).join(' ')
}
/** A day away that was planned by itself goes into their week as it is, and is not looked up again. */
function takesTripsIn(plan: LiveWeek): boolean {
  const its = now()
    .things.filter((one) => one instanceof LiveTrip)
    .filter((card) => !trips.has(card) && card.versions.length > 0 && dayIn(plan, card) >= 0)
  for (const card of its) {
    const day = dayIn(plan, card)
    const { entries } = plan.state
    const same = entries.find((e) => e.kind === 'outing' && !e.planned && (e.days[0] ?? day) === day)
    const e = { ...(same ?? outingOf(entries, card)), home: endsOf(card).home, days: [day] }
    lookups.get(`${plan.id} ${e.id}`)?.stop.abort()
    lookups.set(`${plan.id} ${e.id}`, { key: '', stop: new AbortController(), isOver: true, more: [] })
    trips.set(card, { week: plan, entry: e.id })
    plan.trips.set(e.id, card)
    card.follows = () => follows(card)
    plan.fills({ ...plan.state, entries: [...entries.filter(({ id }) => id !== e.id), e] })
    takesTrip(plan, e.id, card)
  }
  return its.length > 0
}
const dayIn = (plan: LiveWeek, card: LiveTrip): number => plan.whole.days.findIndex(({ date }) => date === card.date)
/** Nobody told it for the week: it stands in it because it is planned. */
const outingOf = (entries: readonly Entry[], { name, compared }: LiveTrip): Entry => ({
  id: `e${String(Math.max(0, ...entries.map(({ id }) => Number(id.slice(1)) || 0)) + 1)}`,
  name,
  kind: 'outing',
  look: 'out',
  days: [],
  from: null,
  len: 5,
  lenSaid: false,
  times: 1,
  earliest: null,
  latest: null,
  where: '',
  home: '',
  by: compared?.wants.by ?? 'car',
  told: true,
  anyway: false,
  took: '',
})
/** Their calendar with nothing of theirs told yet, to look into the one they have at Google. */
export function weekOfNow(): LiveWeek {
  const last = now().things.findLast((one) => one instanceof LiveWeek)
  if (last instanceof LiveWeek) return last
  many += 1
  const plan = opensWeek(space, `week-${String(many)}`, daysAround(dateOf(), dateOf(), 7))
  adds(plan)
  return plan
}
/** Their calendar, asked for when there is only a day away: that day is what stands in it. */
export function weekWith(card: LiveTrip): LiveWeek {
  many += 1
  const plan = opensWeek(space, `week-${String(many)}`, weekOfDay(dateOf(), card.date))
  adds(plan)
  takesTripsIn(plan)
  plan.allArrive()
  plan.keep('sophia', `The week with ${card.name}`)
  return plan
}
/** Looked at once more before it is said to be there: that day, and each part of the trip at the hour it has now. */
function standsAs(week: LiveWeek, e: Entry, { whole, date }: LiveTrip): boolean {
  const day = week.whole.days.findIndex((one) => one.date === date)
  return legsIn(whole, e.name).every((leg) => {
    const its = week.laidOut.parts.filter((p) => bare(p.id) === `${e.id}-${leg.id}`)
    const [first] = its
    if (first === undefined) return false
    const begins = (first.day - day) * 24 + first.from
    // What is long makes room for something else in it, and is in more than one piece then.
    return its.length > 1 || Math.abs(begins - leg.from) + Math.abs(first.len - leg.len) < 0.01
  })
}
/** That day stands in their week, or in a new one where there is none of those days: which week it is, and how it stands there. */
export function entersWeek(card: LiveTrip): { week: LiveWeek; says: string } | null {
  if (!weekOfTrip(card)) putsInWeek()
  const week = weekOfTrip(card) ?? weekWith(card)
  const id = trips.get(card)?.entry
  const e = id === undefined ? undefined : week.entry(id)
  if (!e || !standsAs(week, e, card)) return null
  const both = week.doubled.filter(({ entry }) => entry === e.id).map((is) => week.whyNot(is))
  return { week, says: [week.said.get(e.id) ?? e.name, ...both].join(' ') }
}
/** Planned by itself while their week is there: it stands in both. */
export function putsInWeek(): void {
  const plan = now().things.findLast((one) => one instanceof LiveWeek && one.versions.length > 0)
  if (!(plan instanceof LiveWeek)) return
  plan.show(plan.versions.length - 1)
  const before = plan.said
  if (!takesTripsIn(plan)) return
  plan.allArrive()
  const what = plan.since(before).join(' ')
  plan.keep('sophia', what)
  note(`In the week: ${what}`)
}
/** The day was changed: their week goes along. */
function follows(card: LiveTrip): void {
  const is = trips.get(card)
  if (!is || !is.week.entry(is.entry) || card.whole.blocks.length === 0) return
  is.week.show(is.week.versions.length - 1)
  const was = is.week.entry(is.entry)?.steps
  const what = takesTrip(is.week, is.entry, card)
  const { name, steps } = is.week.entry(is.entry) ?? {}
  // A later lunch moves nothing in the week, and stands in it all the same.
  const within = was === steps || steps === undefined ? '' : `${name ?? 'The day'}: ${steps}.`
  if (what === '' && within === '') return
  is.week.keep('sophia', [what, within].filter(Boolean).join(' '))
  followed.set(is.week.versions.at(-1) ?? {}, card)
}
/** Which versions of a week came from a day in it. */
const followed = new WeakMap<object, LiveTrip>()
/** What changed last in their week was that day: taken back there, it is so in both. */
export const cameFrom = (week: LiveWeek): LiveTrip | null => {
  const last = week.versions.at(-1)
  return (last && followed.get(last)) ?? null
}
function isFound(plan: LiveWeek, id: string, card: LiveTrip, but: string): void {
  // Meanwhile it may be out.
  if (!plan.entry(id)) return
  doing(async (a) => {
    plan.show(plan.versions.length - 1)
    const what = takesTrip(plan, id, card)
    await arrives(plan, a)
    plan.keep('sophia', what)
    note(`Planned ${card.name}`)
    rest()
    offersTrip(card)
    const where = card.chosen?.name ?? 'it'
    asking = `whether they like ${where}, and want to see that day`
    const [aloud, written] =
      card.compared?.wants.size === 'only' ? onlyWords(plan, id, card) : foundWords(plan, id, card, { what, but })
    await tellsOf(plan, what, aloud, written)
  })
}
/** What they go for and the way to it: what doesn't go together is asked first, and else how they get home. */
function onlyWords(plan: LiveWeek, id: string, card: LiveTrip): readonly [string, string] {
  const { whole } = card
  const both = plan.doubled.filter(({ entry }) => entry === id).map((is) => plan.whyNot(is))
  const not = [whole.but ?? '', ...both].filter(Boolean).join(' ')
  const [aloud, written] =
    not === ''
      ? asksHome(card)
      : [` This doesn’t go together: ${not} Say so, and ask what should give way.`, ` ${not} What should give way?`]
  if (not === '' && aloud !== '') asking = 'whether they go home that night, or stay there'
  const way = waySaid(whole)
  return [
    `You worked out the way, and it stands in their week now, with nothing else planned: ${whole.title}. ${way || 'You did not find out how long the way takes: say so.'} Say in one or two short sentences when they leave, any stop, and when they are there: only these hours.${aloud}`,
    `It’s in your week. ${way}${written}`,
  ]
}
function foundWords(
  plan: LiveWeek,
  id: string,
  { chosen, compared }: LiveTrip,
  { what, but }: { what: string; but: string },
): readonly [string, string] {
  const isIn = plan.laidOut.parts.some((p) => p.entry === id)
  const facts = chosen && compared ? `${chosen.name}: ${factsOf(chosen, compared.wants.needs).join(', ')}.` : ''
  const honest = but === '' ? '' : ', and honestly what it doesn’t have'
  return [
    `You looked it up and planned that day, and ${isIn ? 'it is in their week now' : 'it has no room in their week yet'}: ${what} ${facts} ${chosen?.what ?? ''} ${but} It is only your suggestion. Say in two short sentences where it goes, how long the way takes and what the weather or the snow is like${honest}, and ask whether they want to see the day.`,
    `${facts} ${but} ${what} Do you want to see the day?`,
  ]
}
/** Their words are about the day away by itself. */
function goesToTrip(plan: LiveWeek, id: string, latest: string, isNew: boolean): boolean {
  const e = plan.entry(id)
  if (!e || homeOf(plan, e) === '') return false
  const card = plan.trips.get(e.id)
  if (card) changesTrip(card, latest)
  else looksWith(plan, e, latest)
  // Something else is new in the week as well: that is told first.
  if (!card && !isNew) saysWith(e)
  return card !== undefined || !isNew
}
changedBy({
  elsewhere: (card, latest) => {
    const week = weekOfTrip(card)
    if (week) tellsWeek(week, latest)
    return week !== null
  },
  // Where a week is there with that day in it, a day away goes into it by itself.
  isInWeek: (card) =>
    weekOfTrip(card) !== null ||
    now().things.some((one) => one instanceof LiveWeek && one.versions.length > 0 && dayIn(one, card) >= 0),
})
/** The same week as before the page was left, with the trips that are days of it (live-kept.ts). */
export function weekAgain(is: Planned): LiveWeek {
  many += 1
  const week = is.own?.week ?? { from: 0, to: is.days.length - 1 }
  const plan = opensWeek(space, `week-${String(many)}`, { days: is.days, week })
  adds(plan)
  plan.becomes(is)
  for (const card of now().things.filter((one) => one instanceof LiveTrip)) {
    const e = plan.state.entries.find(({ kind, days }) => kind === 'outing' && days[0] === dayIn(plan, card))
    if (!e || trips.has(card)) continue
    trips.set(card, { week: plan, entry: e.id })
    plan.trips.set(e.id, card)
    card.follows = () => follows(card)
  }
  plan.allArrive()
  plan.keep('sophia', 'As you left it')
  return plan
}
