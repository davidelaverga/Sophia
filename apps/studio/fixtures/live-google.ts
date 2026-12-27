// Their real Google Calendar. Google asks for the sign-in in a window of its own, opened only by a press; what it gives in return is kept in
// this page's memory and nowhere else, goes to Google alone, and is gone with the page. First it may only look, at the days that are seen;
// that it may write as well is asked when they press to put something there. What it changes or takes out is only what it put there itself.
import { asks, hers, note, opens, rest } from '../src/next/self/acts.ts'
import { now } from '../src/next/self/store.ts'
import { make } from '../src/next/self/things/thing.ts'
import { ask, type Entry, type Planned } from './live-ask.ts'
import {
  entriesFrom,
  eventId,
  eventSaid,
  eventsOf,
  FIELDS,
  isGoogles,
  isMovedThere,
  outOf,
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
const SCOPE = {
  look: 'https://www.googleapis.com/auth/calendar.events.owned.readonly',
  write: 'https://www.googleapis.com/auth/calendar.events.owned',
}
type May = keyof typeof SCOPE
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
/** What Google gave, for so long. */
const given = new Map<May, { token: string; until: number }>()
const tokenFor = (may: May): string | null => {
  const some = may === 'look' ? [given.get('look'), given.get('write')] : [given.get('write')]
  return some.find((one) => one !== undefined && one.until > Date.now())?.token ?? null
}
export const canConnect = (): boolean => client !== '' && oauth() !== null
export const isConnected = (): boolean => tokenFor('look') !== null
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
  window.setInterval(dresses, 400)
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
/** Only ever called by a press, for Google opens its window then. */
function signsIn(may: May): Promise<string> {
  const has = tokenFor(may)
  if (has !== null) return Promise.resolve(has)
  const google = oauth()
  if (!google) return Promise.reject(new NotGoogles('Google’s sign-in didn’t load.'))
  return new Promise((done, no) => {
    const fails = (type: string) => no(new NotGoogles(WHY[type] ?? `Google said: ${type}.`))
    google
      .initTokenClient({
        client_id: client,
        scope: SCOPE[may],
        callback: ({ access_token: token, expires_in: seconds, scope = '', error }) => {
          if (error !== undefined || token === undefined) return fails(error ?? 'nothing')
          // They can leave a tick out in that window.
          if (!scope.split(' ').includes(SCOPE[may])) return fails('access_denied')
          given.set(may, { token, until: Date.now() + (Number(seconds) || 0) * 1000 - 60_000 })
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
  if (r.status === 401) given.clear()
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
  const token = tokenFor('look')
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
    if (!dates.has(('date' in is.start ? is.start.date : is.start.dateTime).slice(0, 10))) continue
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

/** Pressed: Google asks them, and then their own appointments stand in the week. */
export function connects(): void {
  hers('wait', 'is waiting for Google’s window')
  signsIn('look')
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
          : `Their Google Calendar is connected, and what stands in it on these days is in the week before them now: ${googlesIn(week)} You can only look at those. Say in one or two short sentences that you see them, and name one or two. ${besides.filter(Boolean).join(' ') || 'Then ask what they would like to plan around them.'}`,
        none
          ? 'It’s connected. Nothing stands there on these days.'
          : 'It’s connected: your appointments are in the week now.',
      )
    })
    .catch(isNotDone)
}
const googlesIn = (week: LiveWeek): string =>
  week.state.entries.flatMap((e) => (isGoogles(e) ? [week.said.get(e.id) ?? e.name] : [])).join(' ')
function isNotDone(error: unknown): void {
  const why = whyIs(error)
  note(`Google Calendar: ${why}`, 'no')
  rest()
  saysIt(
    `That did not work with Google Calendar: ${why} Nothing was changed there. Say so in one short sentence, and that they can press again.`,
    `That didn’t work: ${why}`,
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
      'They want their Google Calendar here. For that they press the button that is there now: Google opens a window of its own and asks them there. At first you can only look at it. Say so in one or two short sentences.',
      'Press “Connect Google Calendar”: Google asks you in its own window. I can only look at first.',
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
/** What would go there is listed on the card that is open, before anybody presses. */
let listed: { on: LivePlan; of: LivePlan } | null = null
/** Pressed under that list: exactly this goes there, and what Google confirmed is said, and no more. */
function addsToGoogle(plan: LivePlan): void {
  const change = changeOf(plan)
  listed = null
  if (isNothing(change)) return isThereAlready()
  const wasThere = isAnother(change)
  hers('wait', 'is waiting for Google’s window')
  signsIn('write')
    .then(async (token) => {
      hers('write', 'is putting it into your Google Calendar')
      const done: string[] = []
      const [out, not]: [string[], string[]] = [[], []]
      // One after another, for Google takes only so many at once.
      for (const one of change.puts) {
        const isIn = await goesIn(token, one).catch(() => false)
        ;(isIn ? done : not).push(one.summary)
      }
      for (const { id, name } of change.outs) ((await goesOut(token, id).catch(() => false)) ? out : not).push(name)
      note(`Google Calendar: ${[...done, ...out.map((name) => `${name} taken out`)].join(', ') || 'nothing changed'}`)
      rest()
      tellsDone({ done, out, not, wasThere })
    })
    .catch(isNotDone)
}
function isThereAlready(): void {
  rest()
  saysIt(
    'All of it stands in their Google Calendar already, just as it is here. Say so in a few words.',
    'It’s all in your Google Calendar already.',
  )
}
const once = (names: readonly string[]): string => [...new Set(names)].join(', ')
function tellsDone(of: { done: string[]; out: string[]; not: string[]; wasThere: boolean }): void {
  const { wasThere } = of
  const [names, gone, missing] = [once(of.done), once(of.out), once(of.not)]
  const is = wasThere ? 'is changed in' : 'stands in'
  saysIt(
    [
      names !== '' && `This ${is} their Google Calendar now, and Google confirmed it: ${names}.`,
      gone !== '' && `This is taken out of their Google Calendar, and Google confirmed it: ${gone}.`,
      missing !== '' && `Google did not take this: ${missing}. Say that too, and that they can press again.`,
      'Say so in one short sentence.',
    ]
      .filter(Boolean)
      .join(' '),
    [
      names !== '' && `It’s in your Google Calendar: ${names}.`,
      missing !== '' && `Google didn’t take: ${missing}. You can press again.`,
      gone !== '' && `It’s taken out of your Google Calendar: ${gone}.`,
    ]
      .filter(Boolean)
      .join(' '),
  )
}
const namesOf = ({ puts, outs }: Change): string =>
  [...new Set([...puts.map(({ summary }) => summary), ...outs.map(({ name }) => `${name} (taken out)`)])].join(', ')
/** By voice as well it is listed first, and goes there with a yes. */
function asksToAdd(on: LivePlan, of: LivePlan): void {
  listed = { on, of }
  dresses()
  asks([
    { label: isAnother(changeOf(of)) ? 'Change it there' : 'Put it in Google Calendar', run: () => addsToGoogle(of) },
    { label: 'Not now', quiet: true, run: leavesList },
  ])
}
function leavesList(): void {
  listed = null
  rest()
}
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
  asksToAdd(plan, plan)
  saysIt(
    `What would ${isAnother(change) ? 'change in' : 'go into'} their Google Calendar is listed on the card, with its hours: ${namesOf(change)}. It happens as soon as they press the button, or say yes, and not before. Say so in one short sentence.`,
    `I’ve listed what would ${isAnother(change) ? 'change' : 'go'} there: ${namesOf(change)}. Shall I?`,
  )
  return true
}
/** A day away was just put into the week here: whether it should stand in their own calendar too is asked, once. */
const wasOffered = new WeakSet<LivePlan>()
export function offersToo(on: LivePlan, of: LivePlan): boolean {
  if (!canConnect() || wasOffered.has(of) || isNothing(changeOf(of))) return false
  wasOffered.add(of)
  asksToAdd(on, of)
  return true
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
  if (!was || !isConnected()) return [['Connect Google Calendar', connects]]
  const at = new Date(was.at)
  return [[`Google Calendar, read at ${clock(at.getHours() + at.getMinutes() / 60)}`, connects]]
}
function addButton(plan: LivePlan): Press[] {
  const change = changeOf(plan)
  if (plan.versions.length === 0 || isNothing(change)) return []
  const lists = () => {
    listed = { on: plan, of: plan }
    dresses()
  }
  return [[isAnother(change) ? 'Update Google Calendar' : 'Add to Google Calendar', lists]]
}
/** The list of what would go there, with its hours, and the press for it. */
function listOn(plan: LivePlan): { title: string; says: string[]; presses: Press[] } | null {
  if (listed?.on !== plan) return null
  const { of } = listed
  const change = changeOf(of)
  if (isNothing(change)) return null
  const isChange = isAnother(change)
  return {
    title: `This ${isChange ? 'changes in' : 'goes into'} your Google Calendar:`,
    says: [...change.puts.map(eventSaid), ...change.outs.map(({ name }) => `Taken out: ${name}`)],
    presses: [
      [isChange ? 'Change it there' : 'Put it in Google Calendar', () => addsToGoogle(of)],
      ['Not now', leavesList],
    ],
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
