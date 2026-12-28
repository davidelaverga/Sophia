// Their real Google Calendar. Google asks for the sign-in in a window of its own, opened only by a press; what it gives in return is kept in
// this page's memory and nowhere else, goes to Google alone, and is gone with the page. They press once, for looking and for writing; from
// then on, as long as Google lets it, a spoken yes is enough. Nothing is written without a yes to exactly that list, their own days are only
// read when they ask for them, and what is changed or taken out is only what was put there from here.
import { asks, hers, note, opens, rest } from '../src/next/self/acts.ts'
import { now, type Act } from '../src/next/self/store.ts'
import { make } from '../src/next/self/things/thing.ts'
import { ask, type Entry, type Planned } from './live-ask.ts'
import {
  dateOf,
  entriesFrom,
  eventId,
  eventSaid,
  eventsOf,
  FIELDS,
  isGoogles,
  isMovedThere,
  outOf,
  standsAsPut,
  type GEvent,
  type GInsert,
} from './live-google-rules.ts'
import { saysIt } from './live-letter.ts'
import { LivePlan } from './live-plan-card.ts'
import { LiveWeek } from './live-week-card.ts'
import { clock, entryOf } from './live-week-rules.ts'
import { isFilling, weekOfNow } from './live-week.ts'

const SCRIPT = 'https://accounts.google.com/gsi/client'
const EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
/** To see and to change the appointments in calendars of their own, and nothing else of Google's. */
const SCOPE = 'https://www.googleapis.com/auth/calendar.events.owned'
interface Answer {
  access_token?: string
  expires_in?: number | string
  scope?: string
  error?: string
}
interface OAuth {
  initTokenClient: (is: {
    client_id: string
    scope: string
    callback: (answer: Answer) => void
    error_callback: (error: { type?: string }) => void
  }) => { requestAccessToken: () => void }
}
const oauth = (): OAuth | null => {
  const is: unknown = Reflect.get(window, 'google')
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as Google describes its own script
  return (is as { accounts?: { oauth2?: OAuth } } | undefined)?.accounts?.oauth2 ?? null
}

/* ── Whether there is a sign-in here at all ── */
let client = ''
/** What Google gave, for so long: about an hour. */
let given: { token: string; until: number } | null = null
const tokenNow = (): string | null => (given !== null && given.until > Date.now() ? given.token : null)
export const canConnect = (): boolean => client !== '' && oauth() !== null
export const isConnected = (): boolean => tokenNow() !== null
/** They have just pressed something. A spoken yes is no press: with that alone the browser keeps Google's window shut. */
const isPressed = (): boolean => navigator.userActivation.isActive
/** Google's own script is there before anybody presses: a window may only open right after a press. */
export async function readiesGoogle(): Promise<void> {
  const { client: id } = await ask('google', {}).catch(() => ({ client: '' }))
  if (id === '') return
  await new Promise<void>((done) => {
    const script = make('script', { src: SCRIPT, async: true })
    script.addEventListener('load', () => done())
    script.addEventListener('error', () => done())
    document.head.append(script)
  })
  client = id
  window.setInterval(() => {
    dresses()
    asksAgain()
  }, 400)
}

/* ── The sign-in ── */
/** Google said no, or they did, and why. */
class NotGoogles extends Error {}
function whyIs(error: unknown): string {
  if (error instanceof NotGoogles) return error.message
  if (error instanceof DOMException && error.name === 'TimeoutError') return 'Google took too long.'
  return navigator.onLine ? 'Google didn’t answer.' : 'You’re offline.'
}
const WHY: Readonly<Record<string, string>> = {
  popup_closed: 'The window was closed before Google was done.',
  popup_failed_to_open: 'The browser didn’t let Google’s window open.',
  access_denied: 'It wasn’t allowed in Google’s window.',
}
/** Without what Google gave before, only ever called by a press, for Google opens its window then. */
function signsIn(): Promise<string> {
  const has = tokenNow()
  if (has !== null) return Promise.resolve(has)
  const google = oauth()
  if (!google) return Promise.reject(new NotGoogles('Google’s sign-in didn’t load.'))
  return new Promise((done, no) => {
    const fails = (type: string) => no(new NotGoogles(WHY[type] ?? `Google said: ${type}.`))
    google
      .initTokenClient({
        client_id: client,
        scope: SCOPE,
        callback: ({ access_token: token, expires_in: seconds, scope = '', error }) => {
          if (error !== undefined || token === undefined) return fails(error ?? 'nothing')
          // They can leave a tick out in that window.
          if (!scope.split(' ').includes(SCOPE)) return fails('access_denied')
          given = { token, until: Date.now() + (Number(seconds) || 0) * 1000 - 60_000 }
          return done(token)
        },
        error_callback: ({ type = 'unknown' }) => fails(type),
      })
      .requestAccessToken()
  })
}
const PATIENCE = 15_000
async function goes(method: string, token: string, path: string, body?: object): Promise<Response> {
  const r = await (window.sophiaLiveFetch ?? fetch)(`${EVENTS}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(PATIENCE),
  })
  if (r.status === 401) given = null
  return r
}

/* ── What stands there ── */
interface Read {
  events: Map<string, GEvent>
  entries: readonly Entry[]
  dates: Set<string>
  at: number
}
const read = new WeakMap<LiveWeek, Read>()
/** Put there from here: it stands in the week already. */
const ours = new Set<string>()
const midnight = (date: string, more = 0): string => {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number)
  return new Date(y, m - 1, d + more).toISOString()
}
async function eventsIn(token: string, first: string, last: string): Promise<GEvent[]> {
  const all: GEvent[] = []
  let page = ''
  // Some hundreds in a few days are enough for any calendar.
  for (let i = 0; i < 4; i += 1) {
    const asked = new URLSearchParams({
      timeMin: midnight(first),
      timeMax: midnight(last, 1),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '250',
      fields: FIELDS,
      ...(page !== '' && { pageToken: page }),
    })
    const r = await goes('GET', token, `?${String(asked)}`)
    if (!r.ok)
      throw new NotGoogles(r.status === 401 ? 'The sign-in is over.' : `Google answered with ${String(r.status)}.`)
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as Google describes it, and only these fields were asked for
    const is = (await r.json()) as { items?: GEvent[]; nextPageToken?: string }
    all.push(...(is.items ?? []))
    page = is.nextPageToken ?? ''
    if (page === '') break
  }
  return all
}
/** The days that are seen now, or all that were read before, once more. */
async function pulls(week: LiveWeek, isAnew: boolean): Promise<number | null> {
  const token = tokenNow()
  if (token === null) return null
  const was = read.get(week) ?? { events: new Map<string, GEvent>(), dates: new Set<string>() }
  const dates = [...new Set([...(isAnew ? was.dates : []), ...week.datesSeen])].toSorted()
  const [first, last] = [dates[0], dates.at(-1)]
  const isKnown = !isAnew && dates.every((date) => was.dates.has(date))
  if (first === undefined || last === undefined || isKnown) return null
  const events = await eventsIn(token, first, last)
  const all = new Map([...(isAnew ? [] : was.events), ...events.map((one) => [one.id, one] as const)])
  const entries = entriesFrom([...all.values()], week.whole.days, (id) => ours.has(id))
  read.set(week, { events: all, entries, dates: new Set([...was.dates, ...dates]), at: Date.now() })
  stillThere(new Set(dates), all)
  stands(week, entries)
  return entries.length
}
/** Before everything else, for that is what the rest goes around. */
function stands(week: LiveWeek, entries: readonly Entry[]): void {
  const { state } = week
  week.fills({ ...state, entries: [...entries, ...state.entries.filter((e) => !isGoogles(e))] })
  week.allArrive()
  week.holds()
}
/** What was put there from here, and was taken out or moved in Google itself since. */
function stillThere(dates: ReadonlySet<string>, all: ReadonlyMap<string, GEvent>): void {
  for (const [id, { is }] of there) {
    if (!dates.has(dateOf(is))) continue
    const its = all.get(id)
    if (!its || its.status === 'cancelled') there.delete(id)
    else there.set(id, { is, isOther: isMovedThere(is, its) })
  }
}
const reading = new WeakSet<LiveWeek>()
/** They look at other days: what stands there on those is read as well. */
function goesAlong(week: LiveWeek): void {
  const was = read.get(week)
  if (!was || reading.has(week) || isFilling()) return
  // An earlier one was taken back to, from before it was read.
  const its = week.state.entries.filter(isGoogles).map(({ id }) => id)
  if (its.join() !== was.entries.map(({ id }) => id).join()) stands(week, was.entries)
  if (!isConnected()) return
  reading.add(week)
  pulls(week, false)
    .catch((error: unknown) => note(`Couldn’t read those days in Google Calendar: ${whyIs(error)}`, 'no'))
    .finally(() => reading.delete(week))
}

/** They said yes, and only a press opens Google's window: that is said, and what there is to press stays. */
function needsPress(again: () => void): void {
  note('Google’s window opens only for a press')
  rest()
  again()
  saysIt(
    'They said yes, but Google opens its window only when the button is pressed by hand, this once; after that their yes is enough for about an hour. Nothing has happened in their Google Calendar yet. The button is there: ask them in one or two short sentences to press it, and ask nothing else.',
    'Please press the button once: Google opens its window only for a press. After that, your yes is enough.',
  )
}
/** Pressed: Google asks them, and then their own appointments stand in the week. */
export function connects(): void {
  if (!isConnected() && !isPressed()) return needsPress(offersGoogle)
  hers('wait', 'is waiting for Google’s window')
  signsIn()
    .then(async () => {
      const week = weekOfNow()
      hers('check', 'is looking into your Google Calendar')
      const before = week.said
      const many = await pulls(week, true)
      const moved = week.since(before)
      const not = week.laidOut.open.map((one) => week.whyNot(one))
      opens(week.id)
      week.keep('sophia', 'Your Google Calendar')
      note(`Read your Google Calendar: ${String(many ?? 0)} appointments on these days`)
      rest()
      const none = many === null || many === 0
      const besides = [
        moved.length > 0 && `Something of theirs had to make room for it: ${moved.join(' ')} Say that.`,
        not.length > 0 && `Not settled: ${not.join(' ')} Say that, and ask about the first of these.`,
      ]
      saysIt(
        none
          ? 'Their Google Calendar is connected, and nothing stands in it on the days they see. Say so in one short sentence, and ask what they would like to plan.'
          : `Their Google Calendar is connected, and what stands in it on these days is in the week before them now: ${googlesIn(week)} Those are theirs, and you never change them. Say in one or two short sentences that you see them, and name one or two. ${besides.filter(Boolean).join(' ') || 'Then ask what they would like to plan around them.'}`,
        none
          ? 'It’s connected. Nothing stands there on these days.'
          : 'It’s connected: your appointments are in the week now.',
      )
    })
    .catch((error: unknown) => isNotDone(error, offersGoogle))
}
const googlesIn = (week: LiveWeek): string =>
  week.state.entries.flatMap((e) => (isGoogles(e) ? [week.said.get(e.id) ?? e.name] : [])).join(' ')
/** It went wrong, and what there was to press is there again. */
function isNotDone(error: unknown, again: () => void): void {
  const why = whyIs(error)
  note(`Google Calendar: ${why}`, 'no')
  rest()
  again()
  saysIt(
    `That did not work with Google Calendar: ${why} Nothing was changed there. The button is there again. Say so in one short sentence, and that they can press it.`,
    `That didn’t work: ${why} The button is still there.`,
  )
}
/** Asked for by voice: a window may only open by a press, so there is one to press. */
export function offersGoogle(): boolean {
  if (!canConnect()) return false
  asks([
    { label: 'Connect Google Calendar', run: connects },
    { label: 'Not now', quiet: true, run: rest },
  ])
  return true
}
export function wantsGoogle(): void {
  rest()
  if (isConnected()) return connects()
  if (offersGoogle())
    return saysIt(
      'They want their Google Calendar here. For that they press the button that is there now, once: Google opens a window of its own and asks them there. You see their appointments then, and you put something there only after their yes. Say so in one or two short sentences.',
      'Press “Connect Google Calendar” once: Google asks you in its own window. I only put something there after your yes.',
    )
  saysIt(
    'Google Calendar is not set up in this test page, so you can’t look into it. Say so honestly in one sentence. What is planned here can be saved as a file that any calendar opens.',
    'Google Calendar isn’t set up here. I can save the plan as a calendar file instead.',
  )
}

/* ── Put there, by a press ── */
const keys = new WeakMap<LivePlan, string>()
function keyOf(plan: LivePlan): string {
  const key = keys.get(plan) ?? crypto.randomUUID().slice(0, 13)
  keys.set(plan, key)
  return key
}
const zone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone
/** What of a plan would stand there: a day away in a week is the trip itself, and never there twice. */
function wouldBe(plan: LivePlan): GInsert[] {
  if (!(plan instanceof LiveWeek)) return eventsOf(plan.whole, keyOf(plan), zone(), () => false)
  const isGoogle = outOf(plan.state.entries)
  const its = plan.trips
  const own = eventsOf(plan.whole, keyOf(plan), zone(), (id) => isGoogle(id) || its.has(entryOf(id)))
  const isIn = (id: string) => plan.state.entries.some((e) => e.id === id)
  return [...own, ...[...its].flatMap(([id, trip]) => (isIn(id) ? wouldBe(trip) : []))]
}
/** What was put there, as it stands there, and whether they have moved it there since. */
const there = new Map<string, { is: GInsert; isOther: boolean }>()
interface Change {
  puts: GInsert[]
  outs: { id: string; name: string }[]
}
/** What is not there yet or stands there differently, and what this plan had put there and no longer has. */
function changeOf(plan: LivePlan): Change {
  const its = wouldBe(plan)
  const ids = new Set(its.map(({ id }) => id))
  const from = [plan, ...(plan instanceof LiveWeek ? plan.trips.values() : [])].map((one) => eventId(keyOf(one), ''))
  const outs = [...there].flatMap(([id, { is }]) =>
    !ids.has(id) && from.some((key) => id.startsWith(key)) ? [{ id, name: is.summary }] : [],
  )
  const isSame = (one: GInsert): boolean => {
    const was = there.get(one.id)
    return was !== undefined && !was.isOther && JSON.stringify(was.is) === JSON.stringify(one)
  }
  return { puts: its.filter((one) => !isSame(one)), outs }
}
const isNothing = ({ puts, outs }: Change): boolean => puts.length + outs.length === 0
/** Whether something that is there already would become different. */
const isAnother = ({ puts, outs }: Change): boolean => outs.length > 0 || puts.some(({ id }) => there.has(id))

async function goesIn(token: string, one: GInsert): Promise<boolean> {
  const [put, post] = [`/${one.id}?sendUpdates=none`, '?sendUpdates=none']
  let r = there.has(one.id) ? await goes('PUT', token, put, one) : await goes('POST', token, post, one)
  // It was there before: put there by this same page, and taken out since.
  if (r.status === 409) r = await goes('PUT', token, put, { ...one, status: 'confirmed' })
  if (!r.ok) return false
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as Google describes it
  const is = (await r.json()) as { id?: string; status?: string }
  if (is.id !== one.id || is.status === 'cancelled') return false
  there.set(one.id, { is: one, isOther: false })
  ours.add(one.id)
  return true
}
async function goesOut(token: string, id: string): Promise<boolean> {
  const r = await goes('DELETE', token, `/${id}?sendUpdates=none`)
  if (!r.ok && r.status !== 404 && r.status !== 410) return false
  there.delete(id)
  return true
}
const nameOf = (one: GInsert | Change['outs'][number]): string => ('summary' in one ? one.summary : one.name)
/** The days all of it is on, before anything of it goes. */
const daysOf = ({ puts, outs }: Change): string[] =>
  [...puts, ...outs.flatMap(({ id }) => there.get(id)?.is ?? [])].map(dateOf).toSorted()
/**
 * Read once more after it was put there, and only then is it said to be in: the ids of what does not stand there as it should. What was only
 * just put in may be a moment behind in Google's own list. Null where it could not be read at all.
 */
async function looksAgain(token: string, { puts, outs }: Change, days: readonly string[]): Promise<Set<string> | null> {
  const [first, last] = [days[0], days.at(-1)]
  if (first === undefined || last === undefined) return new Set()
  let wrong: Set<string> | null = null
  for (let i = 0; i < 2 && (wrong === null || wrong.size > 0); i += 1) {
    if (i > 0) await new Promise((done) => setTimeout(done, 1200))
    const events = await eventsIn(token, first, last).catch(() => null)
    if (!events) continue
    const all = new Map(events.map((one) => [one.id, one]))
    const isIn = (id: string) => all.has(id) && all.get(id)?.status !== 'cancelled'
    wrong = new Set([
      ...puts.filter((one) => !standsAsPut(one, all.get(one.id))).map(({ id }) => id),
      ...outs.filter(({ id }) => isIn(id)).map(({ id }) => id),
    ])
    // It is not there as it is here: with their next yes it goes there once more.
    for (const is of puts) there.set(is.id, { is, isOther: wrong.has(is.id) })
  }
  return wrong
}
interface Asked {
  /** The card it is listed on. */
  on: LivePlan
  /** What would go there: all of a plan, or only what stands there already and is different by now. */
  of: LivePlan
  isOnlyThere: boolean
}
type What = Omit<Asked, 'on'>
const wanted = ({ of, isOnlyThere }: What): Change => {
  const { puts, outs } = changeOf(of)
  return { puts: isOnlyThere ? puts.filter(({ id }) => there.has(id)) : puts, outs }
}
/** What they were asked of each, whether they said yes, not for now or nothing yet, and what it was then. */
const told = new WeakMap<LivePlan, { is: 'asked' | 'yes' | 'no'; isOnlyThere: boolean; to: string }>()
const tells = ({ of, isOnlyThere }: What, is: 'asked' | 'yes' | 'no'): void => {
  told.set(of, { is, isOnlyThere, to: JSON.stringify(wanted({ of, isOnlyThere })) })
}
/** What would go there is listed on the card that is open, before anybody says yes. */
let listed: Asked | null = null
/** Their yes to that list: exactly this goes there, and what Google confirmed is said, and no more. */
function addsToGoogle(asked: Asked): void {
  const change = wanted(asked)
  const again = (): void => asksToAdd(asked)
  listed = null
  if (isNothing(change)) return isThereAlready()
  if (!isConnected() && !isPressed()) return needsPress(again)
  const wasThere = isAnother(change)
  hers('wait', isConnected() ? 'is opening your Google Calendar' : 'is waiting for Google’s window')
  signsIn()
    .then(async (token) => {
      hers('write', 'is putting it into your Google Calendar')
      const days = daysOf(change)
      const [puts, outs]: [GInsert[], Change['outs']] = [[], []]
      // One after another, for Google takes only so many at once.
      for (const one of change.puts) if (await goesIn(token, one).catch(() => false)) puts.push(one)
      for (const one of change.outs) if (await goesOut(token, one.id).catch(() => false)) outs.push(one)
      const wrong = await looksAgain(token, { puts, outs }, days)
      const isDone = ({ id }: { id: string }) => wrong !== null && !wrong.has(id)
      const [done, out] = [puts.filter(isDone).map(nameOf), outs.filter(isDone).map(nameOf)]
      const kept = new Set([...puts, ...outs].filter((one) => wrong === null || isDone(one)).map(({ id }) => id))
      const not = [...change.puts, ...change.outs].filter(({ id }) => !kept.has(id)).map(nameOf)
      const unseen = wrong === null ? [...puts, ...outs].map(nameOf) : []
      note(
        `Google Calendar: ${[...done, ...out.map((name) => `${name} taken out`)].join(', ') || 'nothing seen there'}`,
      )
      rest()
      tells(asked, 'yes')
      // What Google did not take can be tried again.
      if (not.length > 0) again()
      tellsDone({ done, out, not, unseen, wasThere })
    })
    .catch((error: unknown) => isNotDone(error, again))
}
function isThereAlready(): void {
  rest()
  saysIt(
    'All of it stands in their Google Calendar already, just as it is here. Say so in a few words.',
    'It’s all in your Google Calendar already.',
  )
}
const once = (names: readonly string[]): string => [...new Set(names)].join(', ')
interface Done {
  /** It stands there as it does here: it was read again. */
  done: string[]
  out: string[]
  /** Google did not take it, or it stands there otherwise. */
  not: string[]
  /** Taken by Google, but it could not be read again. */
  unseen: string[]
  wasThere: boolean
}
function tellsDone(of: Done): void {
  const [names, gone, missing, unseen] = [once(of.done), once(of.out), once(of.not), once(of.unseen)]
  const is = of.wasThere ? 'is changed in' : 'stands in'
  saysIt(
    [
      names !== '' && `This ${is} their Google Calendar now, and you read it again there: ${names}.`,
      gone !== '' && `This is taken out of their Google Calendar, and you looked again there: ${gone}.`,
      unseen !== '' &&
        `Google took this, but you could not read it again there, so you have not seen it: ${unseen}. Say that honestly.`,
      missing !== '' &&
        `This does not stand there as it does here: ${missing}. Say that too, and that they can press again.`,
      'Say so in one short sentence.',
    ]
      .filter(Boolean)
      .join(' '),
    [
      names !== '' && `It’s in your Google Calendar, I’ve checked: ${names}.`,
      unseen !== '' && `Google took it, but I couldn’t look again: ${unseen}.`,
      missing !== '' && `This isn’t there as it should be: ${missing}. You can press again.`,
      gone !== '' && `It’s taken out of your Google Calendar: ${gone}.`,
    ]
      .filter(Boolean)
      .join(' '),
  )
}
const namesOf = ({ puts, outs }: Change): string =>
  [...new Set([...puts.map(({ summary }) => summary), ...outs.map(({ name }) => `${name} (taken out)`)])].join(', ')
/** What there is to press for it: where Google wasn't asked yet, that this opens its window. */
function yesTo(asked: Asked): Act {
  const isChange = isAnother(wanted(asked))
  const label = isConnected()
    ? isChange
      ? 'Change it there'
      : 'Put it in Google Calendar'
    : `Connect Google and ${isChange ? 'change it' : 'put it'} there`
  return { label, run: () => addsToGoogle(asked) }
}
const noTo = (asked: Asked): Act => ({ label: 'Not now', quiet: true, run: () => leavesList(asked) })
/** By voice as well it is listed first, and goes there with a yes. */
function asksToAdd(asked: Asked): void {
  listed = asked
  tells(asked, 'asked')
  dresses()
  asks([yesTo(asked), noTo(asked)])
}
/** They are not asked again of themselves; on the card it can still be pressed. */
function leavesList(asked: Asked): void {
  listed = null
  // Their week has the same day in it.
  for (const of of now().things) if (of instanceof LiveWeek) tells({ of, isOnlyThere: true }, 'no')
  tells(asked, 'no')
  rest()
}
const how = (): string =>
  isConnected()
    ? 'It happens with their yes.'
    : 'They press the button for it, for Google opens its window only then; after that their yes is enough.'
/** They want it in their Google Calendar. False where that isn't set up here. */
export function offersAdding(plan: LivePlan | null): boolean {
  if (!plan || !canConnect()) return false
  const change = changeOf(plan)
  if (isNothing(change)) {
    isThereAlready()
    return true
  }
  opens(plan.id)
  rest()
  asksToAdd({ on: plan, of: plan, isOnlyThere: false })
  saysIt(
    `What would ${isAnother(change) ? 'change in' : 'go into'} their Google Calendar is listed on the card, with its hours: ${namesOf(change)}. Nothing has happened there yet. ${how()} Say so in one short sentence.`,
    `I’ve listed what would ${isAnother(change) ? 'change' : 'go'} there: ${namesOf(change)}. ${isConnected() ? 'Shall I?' : 'Press the button for it.'}`,
  )
  return true
}
/** They have just asked for a day away to stand in their calendar: whether it should in Google's too, each time it isn't there as it is here. */
export function offersToo(on: LivePlan, of: LivePlan): string {
  if (!canConnect()) return ''
  const change = changeOf(of)
  if (isNothing(change))
    return isAnyThere(of) ? 'It stands in their Google Calendar just like that as well: say so.' : ''
  asksToAdd({ on, of, isOnlyThere: false })
  return `It ${isAnother(change) ? 'is not like that yet' : 'is not yet'} in their Google Calendar. What would ${isAnother(change) ? 'change' : 'go'} there is listed under it, with a button. ${how()} Ask in a few words whether to do that, and ask nothing else.`
}
/** The same, as soon as what was just asked is settled. */
export function offersLater(of: LivePlan): void {
  told.set(of, { is: 'asked', isOnlyThere: false, to: '' })
}
const isAnyThere = (of: LivePlan): boolean => wouldBe(of).some(({ id }) => there.has(id))

/* ── What stands there, and was changed here since ── */
/** What was asked of first, for a week has the same day in it. */
function differs(): What | null {
  const its = now().things.flatMap((one) => (one instanceof LivePlan && one.versions.length > 0 ? [one] : []))
  for (const of of its.toSorted((a, b) => Number(told.has(b)) - Number(told.has(a)))) {
    const was = told.get(of)
    const what = { of, isOnlyThere: was?.isOnlyThere ?? true }
    const change = wanted(what)
    if (was?.is !== 'no' && !isNothing(change) && JSON.stringify(change) !== was?.to) return what
  }
  return null
}
const AT_EASE = new Set(['rest', 'listen'])
const isAtEase = (): boolean => now().choices.length === 0 && !isFilling() && AT_EASE.has(now().her?.is ?? 'rest')
const QUIET = 2500
let quiet = { by: '', since: 0 }
/** As soon as nothing is going on and nobody has said anything for a moment, whether Google's should go along is asked: once for each change. */
function asksAgain(): void {
  const { live, open, things } = now()
  const by = `${String(live.length)} ${String(live.at(-1)?.words.length ?? 0)} ${String(isAtEase())}`
  if (quiet.by !== by) quiet = { by, since: Date.now() }
  if (!canConnect() || !isAtEase() || Date.now() - quiet.since < QUIET) return
  const what = differs()
  if (!what) return
  const seen = things.find(({ id }) => id === open)
  const change = wanted(what)
  asksToAdd({ ...what, on: seen instanceof LivePlan ? seen : what.of })
  const [isChange, press] = [isAnother(change), isConnected() ? '' : ' Press the button for it.']
  saysIt(
    isChange
      ? `${what.of.name} is different here by now from what stands in their Google Calendar. What would change there is listed, with a button: ${namesOf(change)}. ${how()} Ask in one short sentence whether to change it there too, and ask nothing else.`
      : `${what.of.name} is not in their Google Calendar yet. What would go there is listed, with a button: ${namesOf(change)}. ${how()} Ask in one short sentence whether to put it there as well, and ask nothing else.`,
    isChange
      ? `Your Google Calendar still has it as it was. Shall I change it there too?${press}`
      : `Shall it go into your Google Calendar too?${press}`,
  )
}

/* ── What there is to press on the card ── */
const button = (label: string, run: () => void): HTMLElement => {
  const is = make('button', { type: 'button', class: 'live-plan-calendar' }, label)
  is.addEventListener('click', run)
  return is
}
type Press = readonly [string, () => void]
function lookButton(week: LiveWeek): Press[] {
  const was = read.get(week)
  if (!was || !isConnected())
    return [[isConnected() ? 'Show my Google Calendar here' : 'Connect Google Calendar', connects]]
  const at = new Date(was.at)
  return [[`Google Calendar, read at ${clock(at.getHours() + at.getMinutes() / 60)}`, connects]]
}
function addButton(plan: LivePlan): Press[] {
  const change = changeOf(plan)
  if (plan.versions.length === 0 || isNothing(change)) return []
  const lists = () => {
    listed = { on: plan, of: plan, isOnlyThere: false }
    dresses()
  }
  return [[isAnother(change) ? 'Update Google Calendar' : 'Add to Google Calendar', lists]]
}
/** The list of what would go there, with its hours, and the press for it. */
function listOn(plan: LivePlan): { title: string; says: string[]; presses: Press[] } | null {
  if (listed?.on !== plan) return null
  const change = wanted(listed)
  if (isNothing(change)) return null
  return {
    title: `This ${isAnother(change) ? 'changes in' : 'goes into'} your Google Calendar:`,
    says: [...change.puts.map(eventSaid), ...change.outs.map(({ name }) => `Taken out: ${name}`)],
    presses: [yesTo(listed), noTo(listed)].map(({ label, run }) => [label, run]),
  }
}
/** Kept as it is now: what can be read, and what isn't there yet. */
function dresses(): void {
  for (const plan of now().things) {
    if (!(plan instanceof LivePlan)) continue
    const isWeek = plan instanceof LiveWeek
    if (isWeek) goesAlong(plan)
    const list = listOn(plan)
    const its = list?.presses ?? [...(isWeek ? lookButton(plan) : []), ...addButton(plan)]
    const is = [...(list?.says ?? []), ...its.map(([label]) => label)].join('|')
    if (plan.google.dataset['is'] === is) continue
    plan.google.dataset['is'] = is
    plan.google.replaceChildren(
      ...(list ? [make('p', {}, list.title), make('ul', {}, ...list.says.map((says) => make('li', {}, says)))] : []),
      ...its.map(([label, run]) => button(label, run)),
    )
  }
}
/** For the record of a test: whose appointment it is stays out of it. */
export function withoutGoogles(plan: LivePlan): Planned {
  const { whole } = plan
  if (!(plan instanceof LiveWeek) || !whole.own) return whole
  const isGoogle = outOf(plan.state.entries)
  const { own, blocks } = whole
  const entries = own.state.entries.filter((e) => !isGoogles(e))
  return {
    ...whole,
    blocks: blocks.filter(({ id }) => !isGoogle(id)),
    own: { ...own, state: { ...own.state, entries } },
  }
}
