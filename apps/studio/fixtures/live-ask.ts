// What the live space (live-self.ts) asks of the server on this computer (live/server.mjs): what was meant, the letter, and the voice.
import type { Relieved } from './land/relief.ts'
import type { Paragraph } from '../src/next/self/things/letter.ts'
import type { Who } from '../src/next/self/types.ts'
import type { OneTrip } from './live-one-trip.ts'
import type { Facts, WayAsked } from './live-route-rules.ts'
import type { Words } from './live-words.ts'
import { beginsAsking } from './live-work.ts'

export interface Line {
  who: Who
  text: string
}
export interface Turn {
  id: string
  text: string
}
export type Does =
  | 'talk'
  | 'write'
  | 'change'
  | 'take_out'
  | 'keep_idea'
  | 'undo'
  | 'show'
  | 'beside'
  | 'photos'
  | 'route'
  | 'compare'
  | 'choose'
  | 'site'
  | 'export'
  | 'google'
  | 'to_google'
  | 'enter'
  | 'close'
  | 'stop'
  | 'go_on'
  | 'remember'
  | 'picture'
  | 'onto'
  | 'turn'
  | 'words'
  | 'both'
  | 'mail'
  | 'plan'
  | 'replan'
  | 'list'
  | 'look_up'
  | 'weather'
  | 'no'
  | 'board'
  | 'elsewhere'
export interface Decided {
  action: Does
  /** What else they want done, said in the same breath. */
  also: Exclude<Does, 'talk'> | null
  sure: number
  /** There is something to write from: they said what it should say. */
  enough: boolean
  part: string | null
  answer: number | null
  /** They have come to the end of what they are saying. */
  finished: boolean
  /** The part only has to stand there, by its number from the top, with no word changed; null for anything else. */
  place: number | null
  /** The picture they want is for the text that is there. */
  on: boolean
  /** Which of the things beside them they speak of. */
  about: 'letter' | 'picture' | 'plan' | 'list' | 'all' | 'none' | null
  /** Which one of all that lies on the table (live-table.ts), and those it could be as well as each other. */
  thing: string | null
  unsure: readonly string[]
  /** Which of the options next to each other they choose. */
  option: string | null
  /** Which two they want next to each other. */
  pair: readonly [string, string] | null
  /** What they ask stands there already. */
  known: boolean
  /** It could be a photo as well as a painting. */
  isClose: boolean
}
/* ── What really is there to look at (live/see.mjs) ── */
export interface Photo {
  id: string
  src: string
  wide: number
  tall: number
  title: string
  /** Who took it, and how it may be shown. */
  by: string
  licence: string
  licenceUrl: string
  page: string
  /** That very thing, or what is around it. */
  shows: 'it' | 'around'
  says: string
}
export interface Seeing {
  name: string
  town: string
  wish: string
  /** What Google calls that place; empty where it is none, or without a key. */
  place: string
  url: string
  photos: readonly Photo[]
  /** The others, where they want to see several at once. */
  others: readonly Pick<Seeing, 'name' | 'town' | 'place' | 'url'>[]
}
export interface WayTold extends WayAsked {
  does: 'way' | 'stops' | 'unclear'
  seeks: string
  /** When they want to stop, where they said so: at an hour, so long after they set off, or no later than that. */
  at: number | null
  after: number | null
  most: number | null
  /** The latest hour by the clock. */
  until: number | null
  /** Whether they would leave the motorway for a stop. */
  detour: 'none' | 'short' | 'unknown'
  ask: string
  what: string
  facts: Facts | null
}
/* ── Some of a kind next to each other, to choose from (live/options.mjs) ── */
export interface Option {
  id: string
  name: string
  town: string
  /** Where an event takes place, as a map has it; empty for whatever is a place itself. */
  venue: string
  what: string
  /** What each of the rows says of it; empty where nothing was found. */
  facts: readonly string[]
  /** What it has that the others don’t. */
  best: string
  /** What of all they said it doesn’t meet. */
  but: string
  source: string
  /** What Google calls that place; empty where it is none, or without a key. */
  place: string
  url: string
  /** The picture its page gives for a link to it. */
  picture: string
  /** On a way: so many hours after they set off, and so much longer the way takes with it. */
  after?: number | null
  adds?: number | null
  /** What takes place at its hour: when it begins and is over, in hours of that day, which go on counting after midnight. */
  begins?: number | null
  ends?: number | null
  /** The part of it that is at the hour they asked for. */
  fits?: { from: number; until: number | null } | null
}
export interface Options {
  title: string
  seeks: string
  kind: 'place' | 'event' | 'product' | 'other'
  /** What becomes of the one they choose. */
  for: 'stop' | 'trip' | 'spot' | 'none'
  rows: readonly string[]
  options: readonly Option[]
  /** What has to be known before any are looked for, and what could be answered. */
  ask?: string
  answers?: readonly string[]
  /** On which way they stop there. */
  way?: 'there' | 'back'
  /** So many stops were found that are further off the way than they said. */
  further?: number
  /** Fewer than two were found, and it was looked for once more and further around. */
  wider?: boolean
  /** Just this lies there to choose from already, and nothing was looked for again. */
  isThere?: boolean
  /** One that was looked up because they asked of it, and not found to choose from. */
  isAnswer?: boolean
}
export interface Page {
  name: string
  url: string
}
/* ── A plan (live/plan.mjs) ── */
export interface Trip {
  /** Their own days with what belongs in them, or some time away. */
  kind: 'trip' | 'week'
  where: string
  isPlace: boolean
  start: string
  days: number
  from: string
  party: string
  wishes: readonly string[]
  by?: string
  /** What it is called in their week. */
  name?: string
  /** What else is on that day leaves so much of it. */
  between?: { from: number | null; to: number | null }
  /** What they want of it, as she understood it. */
  wants?: Wants
}
/** What she may have to ask before she plans: the first three for any plan, the others for a day away (live-brief.ts). */
export type Missing = 'where' | 'when' | 'from' | 'what' | 'hour' | 'night' | 'times'
export interface PlaceFound {
  id: string
  name: string
  what: string
  known: boolean
  hours: readonly { date: string; from: number; until: number }[]
  note: string
  source: string
}
export interface Found {
  place: string
  why: string
  weather: { says: string; isForecast: boolean; source: string }
  places: readonly PlaceFound[]
  days: readonly { date: string; name: string }[]
  /** Looked up, and when: the way there and back, and for a day away the sky there and what else it could have been. */
  ways?: Way & { looked: string }
  sky?: Sky | null
  spot?: Spot
  compared?: Compared
}
/* ── A day away (live/trip.mjs): what is so of each place, from those who know it (live/travel.mjs) ── */
export interface Source {
  name: string
  url: string
}
export interface Ride {
  from: string
  to: string
  leaves: number
  arrives: number
  line: string
  company: string
  url: string
  isTrain: boolean
  stops: number
}
/** One way to go by train, in hours of that day; before and after it one walks. */
export interface Connection {
  id: string
  leaves: number
  arrives: number
  changes: number
  before: number
  after: number
  fare: string
  rides: readonly Ride[]
}
interface Took {
  /** One way. */
  hours: number
  source: Source
}
export type Way =
  | (Took & { by: 'car'; km: number; line: string; traffic: boolean })
  | (Took & { by: 'train'; trains: { there: readonly Connection[]; back: readonly Connection[] } })
export interface SkyHour {
  hour: number
  temp: number | null
  sky: 'clear' | 'some clouds' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'thunder'
  /** How likely it is to rain or snow, of a hundred. */
  wet: number | null
  wind: number | null
}
export interface Sky {
  hours: readonly SkyHour[]
  /** What a model of the weather reckons: how many centimetres lie, and fall that day. */
  snow: { depth: number | null; falls: number } | null
  height: number | null
  source: Source
  snowSource: Source | null
}
export interface At {
  lat: number
  lng: number
  url: string
  /** What Google calls it. */
  id?: string
}
export interface Spot {
  id: string
  name: string
  town: string
  what: string
  /** What its own page says of right now. */
  news: string
  newsSource: string
  /** Whether that page says that there is snow now. */
  snow: 'yes' | 'no' | 'unknown'
  source: string
  at: At | null
  way: Way | null
  sky: Sky | null
}
/** Something that is fixed there: a dinner, a match. */
export interface Fixed {
  name: string
  /** When it begins, where they said so; otherwise when such a thing usually does. */
  from: number | null
  usual: number
  len: number | null
  usualLen: number
  /** At somebody's home: no place that could be looked up. */
  isHome: boolean
  /** Where it is, as it was called when it was found or named. */
  place: string
  /** The page it was found on. */
  source?: string
}
/** Where a stop is on its way, as it was reckoned. */
export interface StopAt {
  /** How a map finds it. */
  town: string
  source: string
  /** So many hours of driving until there, and all of that way with every stop on it. */
  after: number
  of: number
  km: number
  /** What it was reckoned for: another way, or another hour, is reckoned anew. */
  key: string
}
export interface Break {
  name: string
  len: number
  way: 'there' | 'back'
  /** The place they chose for it; empty as long as there is none. */
  place: string
  at?: StopAt
}
/** A stop as it stands in a way: part of it, so many hours after they set off. */
export interface OnWay {
  name: string
  place: string
  after: number
  len: number
  source: string
}
/** What they want of a day away (live/brief.mjs). What nobody said is null or unknown, and never made up. */
export interface Wants {
  what: string
  /** For one thing only, or to spend some hours there. */
  size: 'only' | 'day' | 'unknown'
  things: readonly Fixed[]
  isFixed: boolean
  where: string
  home: string
  by: 'car' | 'train'
  /** So many hours at most, one way. */
  limit: number | null
  needs: 'snow' | 'sun' | 'none'
  arriveBy: number | null
  /** From when they can set off, or when they do. */
  leave: number | null
  isExact: boolean
  breaks: readonly Break[]
  nights: 'none' | 'one' | 'unknown'
  homeFrom: number | null
  backBy: number | null
  /** She is to plan all of it without asking. */
  free: boolean
  wishes: readonly string[]
}
export interface Compared {
  wants: Wants
  home: (At & { name: string }) | null
  spots: readonly Spot[]
  looked: string
}
export interface Retrip {
  does: 'limit' | 'choose' | 'by' | 'times' | 'search' | 'week' | 'only' | 'plan' | 'show' | 'nothing'
  limit: number | null
  id: string
  by: 'car' | 'train' | 'none'
  where: string
}
/* ── What their words change in a trip (live/changes.mjs) ── */
export interface ToldChange {
  do: 'set' | 'shift' | 'add' | 'remove' | 'calendar' | 'undo'
  /** Which part of it. */
  id: string
  what: 'start' | 'end' | 'length' | 'arrive' | 'name' | 'place' | 'night' | 'none'
  hour: number | null
  minute: number | null
  day: 'that day' | 'night after' | 'next day' | 'none'
  how: 'exactly' | 'earliest' | 'latest' | 'none'
  minutes: number | null
  text: string
  /** One of those before them. */
  option: string
  because: string
}
export interface ChangesTold {
  asked: readonly string[]
  changes: readonly ToldChange[]
  question: string
  /** Something has to be found first. */
  seeks: string
  /** All of the day is to be thought over. */
  anew: boolean
}
export interface PlanBlock {
  id: string
  name: string
  note: string
  kind: 'thing' | 'free' | 'there' | 'back'
  by: 'none' | 'train' | 'car' | 'plane' | 'ferry' | 'bus'
  look: 'out' | 'eat' | 'see' | 'own'
  day: number
  from: number
  len: number
  place: string | null
  /** What is certain of it: a way's time may be made up, a place's hours may not have been found. */
  state: 'said' | 'simulated' | 'own' | 'checked' | 'unsure' | 'looked'
  open: readonly { day: number; from: number; until: number }[] | null
  source: string
  /** It is on that day, and has no hour. */
  allDay?: boolean
  /** Which of the trains that were looked up. */
  train?: string | null
  /** Where they stop on that way. */
  stops?: readonly OnWay[]
}
export interface Planned {
  title: string
  why: string
  days: Found['days']
  hours: { from: number; to: number }
  blocks: readonly PlanBlock[]
  found: Found
  /** What of their hours doesn't go together. */
  but?: string
  /** A trip is kept here, once: all the rest of a plan is only made from it (live-one-view.ts). */
  one?: OneTrip | undefined
  /** The words that made it what it is now. */
  words?: string
  /** For a week of one's own: what it is made of. */
  own?: { state: WeekState; is: WeekIs; week: { from: number; to: number } }
}
export interface Move {
  does: 'move' | 'time' | 'length' | 'remove' | 'days' | 'new' | 'unclear' | 'nothing'
  id: string | null
  day: number | null
  from: number | null
  len: number | null
  /** They named the hour themselves. */
  exact: boolean
  search: string
  ask: string
}
/* ── A week of one's own (live/week.mjs, live-week-rules.ts) ── */
/** A part of a day away as it stands in the week, in hours of the day they set off: after midnight they go on counting. */
export interface Leg {
  id: string
  name: string
  is: 'there' | 'outing' | 'back'
  from: number
  len: number
  note: string
  source: string
  stops?: readonly OnWay[]
}
/** One thing that belongs in it, however often. */
export interface Entry {
  id: string
  name: string
  /** With its hour, or only once somewhere, or away with a way there and back, or on that day without an hour, such as a holiday. */
  kind: 'set' | 'flexible' | 'outing' | 'day'
  look: PlanBlock['look']
  /** The days it is on, or may be on; none is any. */
  days: readonly number[]
  from: number | null
  len: number
  lenSaid: boolean
  times: number
  earliest: number | null
  latest: number | null
  where: string
  home: string
  by: PlanBlock['by'] | 'unknown'
  /** Something was said of when or how often; before that it was only named. */
  told: boolean
  /** At the same time as something else, and they want it there. */
  anyway: boolean
  /** What had to be guessed of it, such as morning or evening. */
  took: string
  /** A day away that was looked up: every part of the one trip as it stands there (live-one-view.ts). It is changed there, and only seen here. */
  planned?: readonly Leg[]
  /** They said themselves when they have to be there, or when it begins. */
  isTheirs?: boolean
  what?: string
  /** What one does there, with its hours: the day itself is planned by itself, and is told here as it stands there. */
  steps?: string
  source?: string
  weather?: Found['weather']
  /** It stands in their Google Calendar, and there it can be opened: here it is only looked at (live-google.ts). */
  google?: string
}
export interface Put {
  day: number
  from: number
  len: number
}
export interface WeekState {
  entries: readonly Entry[]
  /** What was put somewhere by itself, by hand or as they said. */
  put: Readonly<Record<string, Put>>
  /** Single ones that were taken out. */
  out: readonly string[]
}
export interface Part extends Put {
  id: string
  entry: string
  is: 'set' | 'room' | 'outing' | 'there' | 'back'
}
/** What is not in it yet, and why. */
export interface Room {
  entry: string
  why: 'clash' | 'hour' | 'room' | 'named' | 'both'
  many: number
  with: Part | null
  at: Part | null
  offer: (Put & { isTight: boolean }) | null
  day?: number | undefined
}
/** On that day, at no hour. */
export interface AllDay {
  id: string
  entry: string
  day: number
}
export interface WeekIs {
  parts: readonly Part[]
  allDay: readonly AllDay[]
  open: readonly Room[]
}
export interface WeekTold {
  entries: readonly Entry[]
  gone: readonly string[]
  puts: readonly (Put & { id: string })[]
  outs: readonly string[]
  /** The outing their words are about by itself. */
  trip: string
  start: string
  ask: string
}
/** What it is at on the web, on the way. */
export interface Tell {
  search?: string
  page?: string
  found?: string
  /** Only now is something looked for: until here it was understood what. */
  begins?: true
  /** Looked for once more, further around. */
  wider?: true
}
export interface Scene {
  name: string
  /** What will be in it, for whoever doesn't see it. */
  says: string
  paint: string
  words: string
  /** Another picture, and not the one that is there with something different. */
  anew: boolean
}
export interface Lettering extends Words {
  /** What is different now. */
  said: string
}
/** What the mail needs besides the card. */
export interface Mail {
  subject: string
  name: string
  /** Only addresses they said themselves. */
  to: readonly string[]
  /** Names that were heard, and could be spelled otherwise. */
  heard: readonly string[]
  /** Whether there is anything here it could go out with. */
  sends: boolean
}
export interface Sent {
  sent: number
  failed: readonly { address: string; why: string }[]
  /** Where it is kept, where nothing could be sent. */
  file: string | null
}
/** Something in a picture, and where the middle of it is, in hundredths of its width and its height. */
export interface PartOf {
  name: string
  x: number
  y: number
}
export interface Seen {
  /** What one would point at in it; nothing from a server that doesn't say. */
  parts?: readonly PartOf[]
  says: string
  asked: boolean
  missing: string
  faults: string
}
export interface Changed {
  /** All of it as it has to stand, from the top. */
  paragraphs: readonly Paragraph[]
  /** It is what they asked for; looked at by another than who wrote it. */
  done: boolean
  /** What is different, and never more than is so. */
  said: string
}
/** The forecast for the hours they mean; no source where nobody has one for them, and no day where it isn't clear what they mean. */
export interface Weather {
  place: string
  day: string
  when: string
  says: string
  /** What most want to know first: how likely it gets wet. */
  short: string
  source: Source | null
  hours: readonly SkyHour[]
}
/** What she said by herself she would do: begun now, or nothing that has to be, or taken back. */
export interface Promised {
  does: 'look_up' | 'weather' | 'photos' | 'route' | 'show' | 'replan' | 'enter' | 'nothing' | 'takes_back'
}
export interface Answers {
  decide: Decided
  promised: Promised
  write: { name: string; paragraphs: readonly Paragraph[] }
  change: Changed
  answer: { text: string }
  note: { text: string }
  means: { part: string | null }
  moved: { done: boolean; said: string }
  scene: Scene
  seen: Seen
  lettering: Lettering
  mail: Mail
  send: Sent
  trip: { trip: Trip; missing: readonly Missing[] }
  brief: Wants
  found: Found
  plan: Planned
  moves: Move
  replan: Planned
  list: { name: string; items: readonly { t: string; done: boolean }[]; said: string }
  carry: { needs: boolean; how: string; ask: string }
  /** What was found, and the same as a card to look at. */
  look: { says: string; source: string; found: boolean; card: Options | null }
  weather: Weather
  week: WeekTold
  spots: Compared
  ways: Pick<Compared, 'spots' | 'looked'>
  retrip: Retrip
  changes: ChangesTold
  map: { key: string }
  /** Asked for in a window of the computer; whether Google takes the key. */
  connects: { isThere: boolean; takes: 'yes' | 'part' | 'no'; says: string }
  /** Who asks for the sign-in with Google; empty where that isn't set up. */
  google: { client: string }
  embeds: { ok: boolean; why: string }
  photos: Seeing
  route: WayTold
  way: { facts: Facts | null }
  relief: { ground: Relieved | null; facts: Facts | null }
  stops: Options
  options: Options
  site: Page & { found: boolean; isOfficial: boolean }
  calendar: { file: string }
  voice: { sdp: string; call: string }
  goes: { ok: boolean; known: boolean }
  ended: object
  keep: { name: string }
}

declare global {
  interface Window {
    /** The browser's own, from before the fixture took its place (vite.live.config.ts). */
    sophiaLiveFetch?: typeof fetch
  }
}

/** The server of this test said why it can't, in its own words. */
export class Refused extends Error {}
/** How long each may take before it counts as broken off. */
const PATIENCE = {
  decide: 9000,
  promised: 9000,
  write: 60_000,
  change: 60_000,
  answer: 45_000,
  note: 12_000,
  voice: 20_000,
  means: 4000,
  moved: 8000,
  scene: 45_000,
  seen: 20_000,
  paint: 150_000,
  lettering: 15_000,
  mail: 15_000,
  send: 40_000,
  trip: 12_000,
  found: 90_000,
  plan: 75_000,
  moves: 12_000,
  replan: 120_000,
  list: 45_000,
  carry: 8000,
  ways: 25_000,
  retrip: 12_000,
  look: 45_000,
  weather: 25_000,
  brief: 20_000,
  week: 20_000,
  spots: 100_000,
  goes: 8000,
  photos: 40_000,
  route: 25_000,
  way: 15_000,
  relief: 25_000,
  stops: 75_000,
  options: 75_000,
  changes: 20_000,
  site: 60_000,
}
const isTimed = (what: string): what is keyof typeof PATIENCE => what in PATIENCE

function posts(what: string, body: object, signal?: AbortSignal): Promise<Response> {
  const until = AbortSignal.timeout(isTimed(what) ? PATIENCE[what] : 10_000)
  return (window.sophiaLiveFetch ?? fetch)(`/live/${what}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, until]) : until,
    keepalive: what === 'ended',
  })
}
export async function ask<What extends keyof Answers>(
  what: What,
  body: object,
  signal?: AbortSignal,
): Promise<Answers[What]> {
  const work = beginsAsking(what)
  try {
    const r = await posts(what, body, signal)
    // The server is this repository's own (live/server.mjs), and answers in this shape.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a test tool with one server, next to it
    const answer = (await r.json()) as Answers[What] & { error?: string }
    if (!r.ok) throw new Refused(answer.error ?? 'It didn’t say why')
    return answer
  } finally {
    work.ends()
  }
}

/** Answered in lines: what comes on the way is given to `came`, and the last one is the answer. */
async function inLines<Is>(r: Response, came: (line: object) => void): Promise<Is> {
  if (!r.body) throw new Refused('It didn’t say why')
  const takes = (line: string): object => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a test tool with one server, next to it
    const is = JSON.parse(line) as { error?: string }
    if (is.error !== undefined) throw new Refused(is.error)
    return is
  }
  let left = ''
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
  for (let some = await reader.read(); !some.done; some = await reader.read()) {
    left += some.value
    const lines = left.split('\n')
    left = lines.pop() ?? ''
    for (const line of lines) if (line !== '') came(takes(line))
  }
  if (left === '') throw new Refused('The answer broke off')
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the same
  return takes(left) as Is
}
const stepOf = ({ page, search, found }: Tell): string =>
  page ? `reading ${page}` : search ? `searching for “${search}”` : found ? `found ${found}` : ''
/** As `ask`, where it takes a while and tells what it is at. */
export async function asksLong<What extends 'found' | 'replan' | 'look' | 'spots' | 'stops' | 'options' | 'site'>(
  what: What,
  body: object,
  came: (tell: Tell) => void,
  signal?: AbortSignal,
): Promise<Answers[What]> {
  const work = beginsAsking(what)
  try {
    return await inLines<Answers[What]>(await posts(what, body, signal), (line) => {
      const { tell } = line as { tell?: Tell }
      if (!tell) return
      work.step(stepOf(tell))
      came(tell)
    })
  } finally {
    work.ends()
  }
}
/** A picture, as base64; what there is of it on the way is given to `came`. */
export async function paints(
  body: { paint: string; was: string | null },
  came: (picture: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const work = beginsAsking('paint')
  const { picture } = await posts('paint', body, signal)
    .then((r) =>
      inLines<{ picture?: string }>(r, (line) => {
        if ('comes' in line && typeof line.comes === 'string') came(line.comes)
      }),
    )
    .finally(work.ends)
  if (picture === undefined) throw new Refused('The picture broke off')
  return picture
}

/** Why it failed, as it can be said to anyone. */
export function whyOf(e: unknown): string {
  if (e instanceof Refused) {
    if (e.message.includes('spending limit'))
      return 'The spending limit of this test is reached. Start it again to go on.'
    if (/ 401\b/u.test(e.message))
      return 'OpenAI didn’t accept the key. Start the test again and type the key once more.'
    if (/paint 400/u.test(e.message))
      return 'The service that paints refused this picture. Another idea for it may work.'
    if (/ (?:429|5\d\d)\b/u.test(e.message)) return 'The service she uses is too busy just now, twice in a row.'
    return 'The service she uses broke off before she had finished.'
  }
  if (e instanceof DOMException && e.name === 'TimeoutError') return 'It took too long, so she stopped waiting.'
  return navigator.onLine ? 'The program of this test on your computer doesn’t answer.' : 'You’re offline.'
}
