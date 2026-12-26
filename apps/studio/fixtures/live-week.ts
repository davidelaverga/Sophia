// Their own week, filled while they tell it: each thing goes in as it is said (live/week.mjs, live-week-rules.ts), an outing is looked up
// meanwhile, and she says only what really stands there now, what does not yet, and asks one thing at a time.
import { adds, asks, hers, herTo, note, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import type { Act } from '../src/next/self/store.ts'
import {
  ask,
  asksLong,
  whyOf,
  type Entry,
  type Outing,
  type Room,
  type Trip,
  type WeekState,
  type WeekTold,
} from './live-ask.ts'
import { tellsOf } from './live-carry.ts'
import { later } from './live-later.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { opensWeek, type LiveWeek } from './live-week-card.ts'
import { clock, entryOf, moved } from './live-week-rules.ts'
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
  plan?.state.entries.some(({ kind, what }) => kind === 'outing' && what === undefined) ?? false
/** Each thing is asked once; after that it only stands above the week. */
const asked = new WeakMap<LiveWeek, Set<string>>()
/** What is being looked up, for which day and from where. */
const lookups = new Map<string, { key: string; stop: AbortController }>()

const dayOf = (start: string, i: number) => {
  const day = new Date(Date.parse(`${start}T12:00:00Z`) + i * 86_400_000)
  const name = day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
  return { date: day.toISOString().slice(0, 10), name: `${name} ${String(day.getUTCDate())}` }
}
const daysFrom = (start: string, days: number) => Array.from({ length: days }, (_, i) => dayOf(start, i))

/** Its days are seen at once, and what was already told goes in. */
export function beginsWeek(trip: Trip): void {
  many += 1
  const plan = opensWeek(space, `week-${String(many)}`, daysFrom(trip.start, trip.days))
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
  const wasOpen = new Set(plan.laidOut.open.map((one) => plan.whyNot(one)))
  const refused: Refusal[] = []
  let [question, isHeard] = ['', false]
  while (told.length > 0) {
    hers('write', 'is putting it into your week', { timed: true })
    const [some, stands] = [told.length, plan.whole.blocks]
    const is = await waits(a, (signal) =>
      ask(
        'week',
        {
          days: plan.whole.days,
          entries: plan.state.entries,
          parts: stands
            .map((b) => `${b.id}: day ${String(b.day)}, ${clock(b.from)} to ${clock(b.from + b.len)} ${b.name}`)
            .join('\n'),
          open: plan.laidOut.open.map((one) => `${one.entry}: ${plan.whyNot(one)}${offered(one)}`).join('\n'),
          lines: lines(),
          latest: told.join(' '),
          pressed: plan.pressed,
        },
        signal,
      ),
    )
    told = told.slice(some)
    question = is.ask
    isHeard ||= is.entries.length > 0
    takes(plan, is, refused)
    await arrives(plan, a)
    await untilQuiet(a)
  }
  const now = plan.since(before)
  const gone = [...before.keys()].flatMap((id) =>
    plan.said.has(id) ? [] : [`Not in the week any more: ${before.get(id) ?? ''}`],
  )
  const isNew = now.length > 0 || gone.length > 0
  const what = [...now, ...gone].join(' ')
  if (isNew) {
    plan.keep('sophia', wasEmpty ? 'What you told me' : what)
    note(`In the week: ${what}`)
  }
  rest()
  const lookingUp = goesLooking(plan)
  const noted = plan.laidOut.open.map((one) => plan.whyNot(one)).filter((why) => !wasOpen.has(why))
  await says(plan, { what, isNew, isHeard, noted, question, refused, looks: lookingUp, took: tookOf(plan, now) })
}
const offered = ({ offer }: Room): string =>
  offer ? ` Proposed: day ${String(offer.day)} at ${clock(offer.from)}, ${String(offer.len)} hours.` : ''
/** What she had to guess of it is said. */
const tookOf = (plan: LiveWeek, now: readonly string[]): string =>
  plan.state.entries
    .filter(({ id, took }) => took !== '' && now.includes(plan.said.get(id) ?? ''))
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
  if (!old || old.kind !== 'outing' || is.kind !== 'outing' || old.what === undefined) return is
  const isThere = isSamePlace(old.where, is.where) && old.home === is.home && old.by === is.by
  return isThere ? { ...old, ...is, len: is.lenSaid ? is.len : old.len } : is
}
const without = <T>(all: Readonly<Record<string, T>>, isOut: (id: string) => boolean): Record<string, T> =>
  Object.fromEntries(Object.entries(all).filter(([id]) => !isOut(id)))
function takes(plan: LiveWeek, is: WeekTold, refused: Refusal[]): void {
  let state: WeekState = plan.state
  const news = new Map(is.entries.map((e) => [e.id, e]))
  // Another hour for all of it: where single ones had been put no longer counts.
  const anew = new Set(state.entries.filter((e) => !isSame(e, news.get(e.id) ?? e)).map(({ id }) => id))
  const isOver = (id: string) => anew.has(entryOf(id)) || is.gone.includes(entryOf(id))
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
  plan.fills(state, is.start === '' ? undefined : daysFrom(is.start, plan.whole.days.length))
  for (const { id, ...to } of is.puts) {
    const e = plan.entry(id)
    if (!e) continue
    if (id.endsWith('-new')) {
      const free = Array.from({ length: 9 }, (_, i) => `${e.id}-n${String(i)}`).find((one) => !(one in plan.state.put))
      if (free) plan.fills({ ...plan.state, put: { ...plan.state.put, [free]: to } })
      continue
    }
    const put = moved(plan.state, plan.laidOut, id, to)
    if ('week' in put) plan.fills(put.week)
    else
      refused.push({
        why: `${plan.nameOf(id)} can’t go to ${(plan.names[to.day] ?? '').split(' ')[0] ?? ''} at ${clock(to.from)}: ${put.with ? `${plan.nameOf(put.with.id)} is there from ${clock(put.with.from)} to ${clock(put.with.from + put.with.len)}` : 'the day isn’t long enough'}.`,
        run: () => {
          const anyway = moved(plan.state, plan.laidOut, id, to, true)
          if ('week' in anyway) changesTo(plan, anyway.week)
        },
      })
  }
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
  for (const { id } of its.toSorted((x, y) => x.day - y.day || x.from - y.from)) {
    herTo(by(plan.blockEl(id), -16))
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
    await says(plan, { what, isNew: true, isHeard: true, noted: [], question: '', refused: [], looks: [], took: '' })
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
}
function openQuestion(plan: LiveWeek, is: Room): Question | null {
  const e = plan.entry(is.entry)
  if (!e) return null
  const key = `${is.entry} ${is.why}`
  const day = (i: number | undefined) => (plan.names[i ?? -1] ?? '').split(' ')[0] ?? ''
  const leave: Act = { label: 'Leave it open', quiet: true, run: rest }
  if (is.why === 'hour')
    return {
      key,
      about: `when ${e.name} is`,
      asks: `What time is ${e.name}${is.day === undefined ? '' : ` on ${day(is.day)}`}?`,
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
  if (is.why === 'named') {
    const isTold = { ...plan.state, entries: plan.state.entries.map((one) => (one === e ? { ...e, told: true } : one)) }
    return {
      key,
      about: `when ${e.name} should be, or whether she should find a time`,
      asks: `When would you like ${e.name.charAt(0).toLowerCase()}${e.name.slice(1)}, or shall I find a time?`,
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
  const next = `${day(offer.day)} at ${clock(offer.from)}`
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
function homeQuestion(plan: LiveWeek): Question | null {
  const e = plan.state.entries.find(({ kind, home, what }) => kind === 'outing' && home === '' && what === undefined)
  return e
    ? {
        key: `${e.id} home ${e.by} ${e.where}`,
        about: `where they set off from for ${e.name}, how they travel, and where to`,
        asks: `For ${e.name}: where do you set off from, by car or by train${e.where === '' ? ', and where would you like to go' : ''}?`,
      }
    : null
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
    homeQuestion(plan),
    ...plan.laidOut.open.filter(({ why }) => why === 'named').map((is) => openQuestion(plan, is)),
    { key: 'more', asks: 'What else belongs in your week?', about: 'what else belongs in their week' },
  ]
  const is = all.find((one) => one !== null && !was.has(one.key)) ?? null
  if (is) was.add(is.key)
  return is
}
/** There is nothing of it yet: which week it is, and what is fixed in it. */
function saysEmpty(plan: LiveWeek): void {
  asking = 'what is already fixed in their week, and what should find room in it'
  const [from, to, was] = [plan.names[0] ?? '', plan.names.at(-1) ?? '', asked.get(plan)]
  if (was?.has('empty'))
    return saysIt(
      'Their week is still empty, and they see it. Ask in one short question what is already fixed in it, such as work or appointments.',
      'What is already fixed in it?',
    )
  was?.add('empty')
  saysIt(
    `Their calendar is open beside them, from ${from} to ${to}, and nothing is in it yet. Say which days it shows, in a few words, and ask what is already fixed, such as work or appointments.`,
    `Here’s your week, ${from} to ${to}. What is already fixed?`,
  )
}
/** Only what is so: what is new in it, or that it was only noted, or that nothing is different. */
function newsOf({ isNew, isHeard, what, noted }: Tells): string {
  if (isNew)
    return `This is new in their week, and they see it: ${what} Say in one or two short sentences what is different, and nothing that is not there. Never say that the week is complete.`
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
  const written = [is.isNew ? is.what : 'Alright.', next?.asks].filter(Boolean).join(' ')
  await tellsOf(plan, is.what, [newsOf(is), besides(is), then].filter(Boolean).join(' '), written)
}

/* ── An outing, looked up while they go on ── */
/** An outing on that day from there; how they called the region is no other outing. */
const keyOf = (plan: LiveWeek, e: Entry): string =>
  [e.home, e.by, plan.laidOut.parts.find((p) => p.entry === e.id)?.day ?? e.days[0] ?? 0].join(' ')
function goesLooking(plan: LiveWeek): string[] {
  // From nowhere in particular nothing can be found that is near.
  const its = plan.state.entries.filter(
    (e) =>
      e.kind === 'outing' &&
      e.what === undefined &&
      e.home !== '' &&
      lookups.get(`${plan.id} ${e.id}`)?.key !== keyOf(plan, e),
  )
  for (const e of its) {
    lookups.get(`${plan.id} ${e.id}`)?.stop.abort()
    void looksFor(plan, e)
  }
  return its.map(({ name, where }) => `${name}${where === '' ? '' : ` in ${where}`}`)
}
async function looksFor(plan: LiveWeek, e: Entry): Promise<void> {
  const [mine, stop] = [`${plan.id} ${e.id}`, new AbortController()]
  lookups.set(mine, { key: keyOf(plan, e), stop })
  note(`Is looking up ${e.name} on the web`)
  const day = plan.laidOut.parts.find((p) => p.entry === e.id)?.day ?? e.days[0] ?? 0
  const date = plan.whole.days[day]
  try {
    const is = await asksLong(
      'outing',
      { entry: e, date: `${date?.name ?? ''} (${date?.date ?? ''})`, wishes: '', lines: lines() },
      () => undefined,
      stop.signal,
    )
    later(() => isFound(plan, e, is))
  } catch (error) {
    // Another day or another start: it is looked up anew.
    if (stop.signal.aborted) return
    lookups.delete(mine)
    const why = whyOf(error)
    note(`Couldn’t look up ${e.name}: ${why}`, 'no')
    later(() =>
      saysIt(
        `You could not look up ${e.name}. ${why} It stays in the week as it is. Say so in one sentence.`,
        `I couldn’t look up ${e.name}. ${why}`,
      ),
    )
  }
}
function isFound(plan: LiveWeek, was: Entry, is: Outing): void {
  const e = plan.entry(was.id)
  // Meanwhile it may be out, or be another one.
  if (!e || e.what !== undefined || e.home !== was.home) return
  doing(async (a) => {
    const before = plan.said
    const found: Entry = {
      ...e,
      name: is.name,
      what: is.what,
      len: e.lenSaid ? e.len : is.len,
      drive: is.drive,
      source: is.sources.place,
      weather: { says: is.weather, isForecast: is.isForecast, source: is.sources.weather },
    }
    plan.show(plan.versions.length - 1)
    plan.fills({ ...plan.state, entries: plan.state.entries.map((one) => (one.id === e.id ? found : one)) })
    await arrives(plan, a)
    const what = plan.since(before).join(' ')
    plan.keep('sophia', what)
    note(`Looked up ${is.name}`)
    rest()
    const isIn = plan.laidOut.parts.some((p) => p.entry === e.id)
    const way = is.drive === null ? 'How long the way takes was not found.' : `The way: ${is.way}.`
    await tellsOf(
      plan,
      what,
      `You looked it up, and ${isIn ? 'it is in their week now' : 'it has no room in their week yet'}: ${what} ${is.what} ${way} ${is.weather === '' ? '' : `Weather: ${is.weather}.`} It is only your suggestion. Say in two short sentences what it is and how long the way takes, and ask whether they like it.`,
      `${is.what} ${way} ${what} Do you like it?`,
    )
    asking = `whether they like ${is.name}`
  })
}
