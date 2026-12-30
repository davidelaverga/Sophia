// The person's own space with the real Sophia (`fx=map,self=live`, next-personal.ts): she is talked with (live-voice.ts) or written to, and
// writes a letter with the person's own words (live-letter.ts). What was meant is decided for each thing that is said, and nothing here is a
// script. It asks a server on this computer (live/server.mjs), needs a key and costs money: it is no part of the Studio, nor of any check.
import { asks, closes, fixes, hers, note, nowSays, opens, rest } from '../src/next/self/acts.ts'
import { direct, type Can, type Director } from '../src/next/self/director.ts'
import { now, set, type Act } from '../src/next/self/store.ts'
import { doing, isGoing, pause, stops, type Going } from './self-act.ts'
import { ask, asksLong, whyOf, type Answers, type Decided, type Options } from './live-ask.ts'
import { boardHears, boardTakes, boardWorks, hasBoard, isBoards, startBoard } from './live-board.ts'
import { drafts, startDrafts } from './live-draft.ts'
import { startHand } from './live-hand.ts'
import './live.css'
import { forgets, freeBy, isAwaited, later } from './live-later.ts'
import { awayBy, awayWords, throwsAway } from './live-away.ts'
import { isDrawnAsked, isWeekTold } from './live-drawn.ts'
import { turnsLight } from './live-lamps.ts'
import { comesBack } from './live-kept.ts'
import { isForRoom, showsInRoom } from './live-room.ts'
import { isEnglish } from './live-language.ts'
import { hearsInProject, hearsWords, opensProject, startProject, voiceBegins, writesInProject } from './live-project.ts'
import { isInRoom } from '../src/next/self/elsewhere.ts'
import * as said from './live-lines.ts'
import {
  changes,
  goesOn,
  isAsking,
  isUnfinished,
  keepsIdea,
  letterNow,
  paragraphsOf,
  leavesWish,
  puts,
  quietBy,
  saysBy,
  takesOut,
  undoes,
  moves,
  waits,
  writesLetter,
} from './live-letter.ts'
import {
  dropsStopped,
  goesOnPainting,
  isPainting,
  isStopped,
  joinsBoth,
  pictureNow,
  stopsPainting,
  takesOff,
  turnsOver,
  undoesPicture,
  wantsPicture,
  wantsWords,
} from './live-picture.ts'
import { listNow, undoesList, wantsList } from './live-list.ts'
import { isMailOpen, readiesMail, showsBoth } from './live-mail.ts'
import { listWords, memory, watches } from './live-memory.ts'
import { followsGoogle, googleSaid, hasGoogle } from './live-connected.ts'
import { hostOf, keepsPage, offersPage, wantsPage } from './live-pages.ts'
import { isSought, LiveOptions, optionsGo, showsAnswer, stopsGo, takesOption, wantsOptions } from './live-options.ts'
import { wantsPhotos } from './live-photos.ts'
import { LivePlan } from './live-plan-card.ts'
import { movedByHand } from './live-carry.ts'
import { awaitsWeek, emptyBy, goesLooking, isFilling, isOpenOuting, weekAsks } from './live-week.ts'
import { isConnected, offersAdding, offersGoogle, readiesGoogle, wantsGoogle, withoutGoogles } from './live-google.ts'
import { undoesRoute, wantsRoute } from './live-route.ts'
import { LiveRoute } from './live-route-card.ts'
import { asksWhich, followsTable, leavesTwo, opensOne, opensTwo, table, thingAt, wantsInto } from './live-table.ts'
import { changedBy, tripNow } from './live-trip.ts'
import { LiveTrip } from './live-trip-card.ts'
import { LiveWeather } from './live-weather-card.ts'
import { LiveWeek } from './live-week-card.ts'
import {
  changesPlan,
  goesOnPlanning,
  hearsMore,
  isPlanning,
  leaves,
  planAsks,
  planNow,
  remembersBy,
  standsThere,
  toCalendar,
  undoesPlan,
  wantsPlan,
  weekNow,
} from './live-plan.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import * as voice from './live-voice.ts'
import { wantsInWeek } from './live-trip.ts'
import { wantsWeather } from './live-weather.ts'
import { promiseIn } from './live-word.ts'
import { isAtWork, worksSaid } from './live-work.ts'
import type { Thing } from '../src/next/self/types.ts'
import type { SelfServer } from './next-self.ts'

let can: Can | null = null
/** She handed over a request, and is told under its name what became of it. */
let owed: string | null = null
/** How many of the person's lines were understood already, and how much of the last. */
let understood = ''
let speaking = false
let waiting = 0
let joined = false

/* ── What she says: aloud in a talk, and in writing to whoever writes ── */
const tells = (how: 'knows' | 'says', what: string): void => {
  voice.tells(how, what, owed)
  owed = null
}
const EACH = 40
/** In a project she goes to each thing she names: as fast as one can follow her. */
const FOLLOWED = 105
/** Word by word, as she does when she is written to; it is done once all of it is there. */
const writesAt = (each: number) => (text: string) => new Promise<void>((done) => writes(text, each, done))
function writes(text: string, each = EACH, done: () => void = () => undefined): void {
  const words = text.trim().split(/\s+/u)
  const key = `live-${String(performance.now())}`
  set({
    live: [
      ...now().live,
      { key, who: 'sophia', words, line: null, shown: 0, at: new Date(), doubt: null, put: null, with: now().open },
    ],
    reads: false,
    held: null,
    back: null,
    looks: false,
  })
  said.wasSaid('sophia', text, key)
  const more = setInterval(() => {
    const shown = (now().live.find((one) => one.key === key)?.shown ?? words.length) + 1
    set({ live: now().live.map((one) => (one.key === key ? { ...one, shown } : one)) })
    if (shown < words.length) return
    clearInterval(more)
    done()
  }, each)
}
/** What she says of her own is in English here: whoever writes to her in another language has it in that. */
function saysWritten(written: string): void {
  if (isEnglish(said.turns().at(-1)?.text ?? '')) return writes(written)
  const only = `This is all there is to say now, and nothing else: “${written}” Say exactly that in the language they write in, with every name and number as it is.`
  ask('answer', { lines: said.lines(), memory: only }).then(
    ({ text }) => writes(text),
    () => writes(written),
  )
}
saysBy((aloud, written) => {
  if (voice.isTalking()) tells('says', aloud)
  else if (written !== '') saysWritten(written)
})

/* ── By her name: what goes on, where no work of hers says it ── */
const cutIn: Act = { label: 'Cut in', quiet: true, run: () => cutsIn() }
/** She is at work, or it went wrong: that is said, and only that she can be cut in on besides. */
function besides(): void {
  const { her } = now()
  if (!her) return
  const acts = her.acts.filter(({ label }) => label !== cutIn.label)
  set({ her: { ...her, acts: speaking ? [...acts, cutIn] : acts } })
}
const isTalked = (): boolean => voice.isTalking() && joined
/** The way back is the microphone itself. */
const MUTED = 'You’re muted.'
/** What a hand has just done, or could not do, is said until it was read. */
function isOfHand(): boolean {
  const { her } = now()
  return her !== null && !isGoing() && ((her.name !== 'Sophia' && her.name !== MUTED) || her.says === 'saw your change')
}
function seems(): void {
  if (!isTalked() || now().fixing !== null || isOfHand()) return
  isNow()
}
function isNow(): void {
  const { her, choices, muted } = now()
  if (isGoing() || her?.is === 'stuck' || her?.is === 'offline' || her?.is === 'yours') return besides()
  if (speaking) return hers('speak', 'is speaking', { acts: [cutIn] })
  if (muted) return hers('rest', 'Sophia can’t hear you', { name: MUTED })
  if (choices.length > 0) return hers('wait', 'is listening for your answer')
  hers('listen', 'is listening')
}

/* ── What was meant ── */
const PLANS = /\b(?:shall i|should i|want me to|like me to|can i|let me)\b[^.?!]*\bplan/iu
const OFFERS = /\b(?:shall i|should i|want me to|like me to|can i|let me)\b[^.?!]*\b(?:writ|draft|put)/iu
/** She offers to write it: it can be answered with a press as well. */
function offered(): void {
  const last = said.lastOf('sophia')
  if (isInRoom()) return
  if (isGoing() || now().choices.length > 0 || !last.trim().endsWith('?')) return
  if (PLANS.test(last.slice(-160)) && !planNow())
    return asks([
      { label: 'Yes, plan it', run: wantsPlan },
      { label: 'Not yet', run: notNow },
    ])
  if (
    letterNow() ||
    isGoing() ||
    now().choices.length > 0 ||
    !OFFERS.test(last.slice(-160)) ||
    !last.trim().endsWith('?')
  )
    return
  asks([
    { label: 'Yes, write it', run: () => writesLetter('Yes, write it, with my words.') },
    { label: 'Not yet', run: notNow },
  ])
}
function notNow(): void {
  note('Not now: you said so')
  rest()
  if (voice.isTalking()) tells('says', 'They would rather not, for now. Accept it in a few words and leave them room.')
  else writes('Alright. Tell me when.')
}
async function remembers(): Promise<void> {
  try {
    const { text } = await ask('note', { lines: said.lines() })
    if (text === '')
      return sayNow('It is not clear what they want remembered. Ask, in one short question.', 'What shall I remember?')
    if ((await can?.keep(text)) !== true) throw new Error('not kept')
    note(`Remembered, because you asked: “${text}”. It’s in your notes, and you can make her forget it there`)
    sayNow(
      `It is kept in their notes: “${text}”. Say in one short sentence that you will remember it, and that they can make you forget it whenever they want.`,
      `I’ll remember it: “${text}”. You can make me forget it in your notes.`,
    )
  } catch (e) {
    const why = whyOf(e)
    note(`Couldn’t remember it: ${why}`, 'no')
    sayNow(`You could not keep it. ${why} Say so in one sentence.`, `I couldn’t keep that. ${why}`)
  }
}
const sayNow = (aloud: string, written: string): void =>
  voice.isTalking() ? tells('says', aloud) : saysWritten(written)

/** What of a card is not the text. */
const PICTURE = 'picture'
const NOT_HERE =
  'I can’t do that here yet. Here we can talk, I can write with your words, paint a picture, plan a trip or your week, show you the way and what a place looks like, keep a list, look things up, and get it all ready to send.'
/** A few words that ask for it to go: what is pressed goes, and nothing has to be worked out. */
const isPlain = (words: string): boolean => words.split(/\s+/u).length < 7
function out(part: string | null, latest: string): void {
  const idea = paragraphsOf(letterNow()).find((one) => one.idea)?.id ?? null
  const pressed = now().part
  if (part === PICTURE) takesOff()
  else if (part !== null && part === idea) takesOut(part)
  else if (pressed !== null && isPlain(latest)) takesOut(pressed)
  else if (part === null && idea !== null && isPlain(latest)) takesOut(idea)
  // A sentence or a thought of it: what is left has to read well.
  else changes(latest, null)
}
/** Pressed, it is said by her name already, and not once more. */
function stopsWork(isPressed = false): void {
  leavesWish()
  if (isPainting()) {
    stopsPainting()
    return sayNow('The painting is stopped, and nothing else was changed. Say so in a few words.', 'Stopped.')
  }
  forgets()
  stops()
  note('You stopped her', 'stop')
  hers('stopped', 'stopped: you asked her to', isPlanning() || isUnfinished() ? keptSoFar() : nothingYet())
  if (!isPressed) sayNow('The work is stopped, and nothing of theirs was lost. Say so in a few words.', 'Stopped.')
}
const keptSoFar = () => ({
  short: 'What there is of it is kept.',
  acts: isPlanning()
    ? [
        { label: 'Go on', run: goesOnPlanning },
        { label: 'Leave it', quiet: true, run: leaves },
      ]
    : [
        { label: 'Go on', run: goesOn },
        { label: 'Leave it', quiet: true, run: rest },
      ],
})
/** What they asked for last, to be begun once more: nothing of it was there to go on with. */
let onceMore: (() => void) | null = null
const nothingYet = () => ({
  short: 'Nothing was changed.',
  acts: [...(onceMore ? [{ label: 'Start again', run: onceMore }] : []), { label: 'Leave it', quiet: true, run: rest }],
})
/** A postcard, as they called it just now or right before, is one of the letter that is there. */
const isPostcard = (): boolean =>
  said
    .turns()
    .slice(-3)
    .some(({ text }) => /\bpost ?card|\bcartolin/iu.test(text))
/** Where it is from is never only said: it lies there with its address, a press away. */
function keepsSource({ found, source, says }: Answers['look'], latest: string): string {
  const from = source === '' ? '' : hostOf(source)
  const at = from === '' ? '' : ` at ${from}`
  note(found ? `Looked it up${at}` : 'Looked it up, and didn’t find it', found ? 'ok' : 'no')
  if (from === '') return ''
  const page = { name: found ? `${from}, on “${latest.slice(0, 60)}”` : from, url: source }
  keepsPage({ ...page, says })
  offersPage(page)
  return from
}
/** What they asked about is what they see now, in place of what was open. */
function seenAs(card: Options | null): string {
  if (card === null || showsAnswer(card) === null) return ''
  const asked = card.for === 'trip' ? ' Ask in a few words whether it shall go into their days.' : ''
  return ` They see it on a card now, so leave out what need not be said.${asked}`
}
/** One thing they want to know, looked up; where it is from is written down, and nothing is made of it. */
function looksUp(latest: string): void {
  doing(async (a) => {
    hers('check', 'is looking it up')
    try {
      const asked = { lines: said.lines(), latest, memory: memory() }
      const is = await waits(a, (signal) =>
        asksLong('look', asked, ({ page }) => page && nowSays(`is reading ${page}`), signal),
      )
      rest()
      const from = keepsSource(is, latest)
      const whose = from === '' ? '' : `, and that it is from ${from}, which they can open with a press`
      const seen = seenAs(is.card)
      sayNow(
        `You looked it up. ${is.found ? 'This is what a page says' : 'You did not find it'}: ${is.says} Say that in your own words, briefly${whose}.${seen} A forecast or a guess is said as one.`,
        `${is.says}${from === '' ? '' : ` (From ${from})`}`,
      )
    } catch (e) {
      if (a.over) throw e
      const why = whyOf(e)
      note(`Couldn’t look it up: ${why}`, 'no')
      rest()
      sayNow(`You could not look it up. ${why} Say so in one sentence.`, `I couldn’t look that up. ${why}`)
    }
  })
}
/** Which of the things they mean: the one they name, or the one that is open. */
function meant(about: Decided['about']): 'letter' | 'plan' | 'list' {
  const open = now().things.find(({ id }) => id === now().open)
  if (about === 'plan' && planNow()) return 'plan'
  if (about === 'list' && listNow()) return 'list'
  if (about === 'letter' || about === 'picture') return 'letter'
  if (open instanceof LivePlan) return 'plan'
  if (open instanceof Checklist) return 'list'
  return letterNow() || !planNow() ? 'letter' : 'plan'
}
/** What they speak of is what is worked on, also where another one is open: a way on the map belongs to its trip. */
function turnsTo(id: string | null): void {
  const thing = thingAt(id)
  const is = thing instanceof LiveRoute ? thing.trip : thing
  if (is instanceof LivePlan && is !== planNow()) opens(is.id)
}
/** Two things next to each other: the ones they named, or the one they named and what is open. */
function putsTwo({ pair, thing }: Decided): void {
  const open = now().open
  const two = pair ?? (thing !== null && open !== null && thing !== open ? ([open, thing] as const) : null)
  if (!two) return asksWhich()
  const kinds = two.map((id) => table().find((one) => one.id === id)?.kind)
  if (kinds.includes('text') && kinds.includes('picture')) return showsBoth()
  opensTwo([two[0], two[1]])
}
const ANOTHER = /\b(?:another|a new|a different|separate)\b[^.?!]*\b(?:plan|week|weekend|trip)\b/iu
/** The board's program understands it, does it, and says what came of it. */
function toBoard(latest: string): void {
  const id = owed
  owed = null
  boardTakes(latest, id)
}
/** What is done for each thing that can be meant, with the part it is about and the words themselves. */
type Doing = (part: string | null, latest: string, is: Decided) => void
const DOES: Readonly<Record<Exclude<Decided['action'], 'talk'>, Doing>> = {
  picture: (_part, latest, { on }) => wantsPicture(latest, on || isPostcard()),
  onto: () => joinsBoth(isMailOpen() ? readiesMail : null),
  turn: turnsOver,
  words: (_part, latest) => wantsWords(latest),
  both: showsBoth,
  mail: (_part, _latest, { about, thing }) => {
    if (about === 'plan') turnsTo(thing)
    readiesMail(about)
  },
  export: (_part, _latest, { thing }) => {
    turnsTo(thing)
    toCalendar()
  },
  to_google: (_part, _latest, { thing }) => {
    turnsTo(thing)
    if (!offersAdding(planNow())) toCalendar()
  },
  google: () => wantsGoogle(),
  // The calendar is the one that lies here; a file for another is only made where they say so.
  enter: (_part, latest, { thing }) => {
    if (wantsInto(thing, latest)) return
    // They only talked of it until now: it is planned first, as little as it needs.
    if (planNow()) return standsThere()
    wantsInWeek()
    wantsPlan()
  },
  photos: (_part, latest, { isClose }) => wantsPhotos(latest, memory, isClose),
  route: (_part, latest) => wantsRoute(latest, memory),
  compare: (_part, latest) => wantsOptions(latest, memory),
  choose: (_part, latest, { option }) => takesOption(option, latest),
  site: (_part, latest) => wantsPage(latest, memory),
  beside: (_part, _latest, is) => putsTwo(is),
  plan: (_part, latest) => {
    if (isPlanning()) hearsMore(latest)
    // What they tell while their week is open belongs in it, unless it is said to be another.
    else if (weekNow() && !ANOTHER.test(latest)) changesPlan(latest)
    else wantsPlan()
  },
  replan: (_part, latest, { thing }) => {
    if (isPlanning()) return hearsMore(latest)
    turnsTo(thing)
    changesPlan(latest)
  },
  list: (_part, latest) => wantsList(latest, memory),
  look_up: (_part, latest) =>
    isOpenOuting(weekNow()) && !latest.trim().endsWith('?') ? changesPlan(latest) : looksUp(latest),
  weather: (_part, latest) => wantsWeather(latest, memory, () => looksUp(latest)),
  write: (_part, latest) => (isUnfinished() ? changes(latest, null) : writesLetter(latest)),
  // Only what they have pressed is the one part that may change; the one they name is told by their words.
  change: (part, latest, { place }) => {
    if (part === PICTURE) wantsPicture(latest, false)
    else if (part !== null && place !== null && !isUnfinished()) puts(part, place, latest)
    else changes(latest, now().part)
  },
  take_out: out,
  keep_idea: () => keepsIdea(),
  undo: (_part, _latest, { about, thing }) => {
    const its = thingAt(thing ?? now().open)
    if (its instanceof LiveRoute) return undoesRoute(its)
    const what = meant(about)
    if (what === 'plan') turnsTo(thing)
    if (what === 'plan') undoesPlan()
    else if (what === 'list') undoesList()
    else if (!undoesPicture()) undoes()
  },
  show: (_part, _latest, { thing, unsure }) => {
    // One is meant for certain, or it is asked; and that it is open is said once it is (live-table.ts).
    if (thing !== null && unsure.length === 0) opensOne(thing)
    else asksWhich(unsure)
  },
  close: () => {
    leavesTwo()
    closes()
    sayNow('It is put away, and they can open it again below. Say so in a few words.', 'Put away. You find it below.')
  },
  stop: () => stopsWork(),
  go_on: () => (isStopped() ? goesOnPainting() : isPlanning() ? goesOnPlanning() : goesOn()),
  remember: () => void remembers(),
  board: (_part, latest) => toBoard(latest),
  no: notNow,
  elsewhere: (_part, latest) => {
    note('Asked for something that isn’t here yet', 'no')
    sayNow(
      `They want something that is not possible here yet: “${latest}” Say so plainly in one sentence. Do not promise it. Go on with the talk.`,
      NOT_HERE,
    )
  },
}

const AGAIN = /^\W*(?:m+h*m*|uh-?huh|ah+|oh+|h+m+|um+|wow)\W*$/iu
/** What the person said since the last time it was understood. */
function latestOf(): string {
  const all = said
    .turns()
    .map(({ text }) => text)
    .join('\n')
  const latest = (all.startsWith(understood) ? all.slice(understood.length) : (said.turns().at(-1)?.text ?? '')).trim()
  return latest
}
const isUnderstood = (): void => {
  understood = said
    .turns()
    .map(({ text }) => text)
    .join('\n')
}
/** That she thinks about what was just written to her is no work of hers. */
const THINKS = 'is thinking'
/** What she is at: planning a day anew is work as much as writing is, and what they say meanwhile comes after it and does not end it. */
function workNow(): string | null {
  const { her } = now()
  return isGoing() && (isPainting() || her?.says !== THINKS) ? (her?.says ?? 'at work') : null
}
/** They want something written, and have not said yet what it should say: whether she was told to ask. */
function waitsToHear(): boolean {
  note('Waits to hear what it should say')
  if (owed === null) return voice.isTalking()
  tells(
    'says',
    'It is not known yet what the text should say, and nothing is written. Ask for that in one short question, and let them tell.',
  )
  return true
}
/** As she has it before her when she is asked what was meant: the last of all that was changed. */
function lastDone(): string | null {
  const things: readonly Thing[] = now().things.filter((one) => /^(?:letter|plan|week|trip|list|route)-/u.test(one.id))
  const is = things
    .flatMap((one) => (one.versions.length > 1 ? one.versions.slice(-1) : []))
    .toSorted((a, b) => a.when.getTime() - b.when.getTime())
    .at(-1)
  return is ? `${is.by === 'you' ? 'by the person' : 'by Sophia'}: ${is.what}` : null
}
function picture(): { says: string; words: string | null; on: boolean; seen: boolean } | null {
  const [is, letter] = [pictureNow(), letterNow()]
  if (!is || is.versions.length === 0) return null
  return { says: is.painted, words: is.words?.text ?? null, on: letter?.picture === is, seen: letter?.faces ?? false }
}
/** Something to take or to leave: a plain yes is enough for it. */
const isOffer = ([first, other, ...more]: readonly Act[]): boolean =>
  more.length === 0 && first !== undefined && !first.quiet && other?.quiet === true
/** How many questions she had asked aloud when these first stood there: they are of the next one, and not of any after it. */
const askedBefore = new WeakMap<readonly Act[], number>()
const questions = (): number =>
  said
    .lines()
    .filter(({ who }) => who === 'sophia')
    .reduce((all, { text }) => all + text.split('?').length - 1, 0)
function countsQuestions(): void {
  const { choices } = now()
  if (choices.length > 0 && !askedBefore.has(choices)) askedBefore.set(choices, questions())
}
/** She has asked something else since: a plain yes is about that. */
const asksOther = (choices: readonly Act[]): boolean => questions() - (askedBefore.get(choices) ?? questions()) > 1
/** What was made of each thing they said, and what lay open then: for whoever looks at a test afterwards. */
const taken: object[] = []
async function decides(latest: string): Promise<Decided> {
  const { choices, part } = now()
  const working = workNow() ?? boardWorks()
  const [plan, list] = [planNow(), listNow()]
  const asked = {
    plan: plan && { title: plan.name, text: plan.inWords, isWeek: weekNow() !== null },
    list: list && { name: list.name, text: listWords(list) },
    open: now().open === null ? null : meant(null),
    table: table(),
    planning: planAsks() ?? (weekNow() ? weekAsks() : null),
    builds: hasBoard(),
    lines: said.lines(),
    letter: paragraphsOf(letterNow()),
    part,
    picture: picture(),
    last: lastDone(),
    choices: choices.map(({ label }) => label),
    isOffer: isOffer(choices),
    asksOther: asksOther(choices),
    working,
    stopped: (isUnfinished() || isStopped() || isPlanning()) && !working,
    latest,
  }
  const is = await ask('decide', asked)
  const { action, also, answer, option, thing, sure } = is
  const open = asked.table.find(({ isOpen }) => isOpen)?.name ?? null
  taken.push({ at: new Date().toISOString(), latest, open, action, also, answer, option, thing, sure })
  return is
}
/** What changes the same thing as the picture that is being painted, or would call her away from it. */
const WAITS: ReadonlySet<Decided['action']> = new Set([
  'write',
  'change',
  'take_out',
  'keep_idea',
  'undo',
  'onto',
  'words',
  'both',
  'mail',
  'plan',
  'replan',
  'list',
  'look_up',
  'weather',
  'photos',
  'route',
  'site',
  'google',
  'to_google',
])
/** What would call her away from the letter; what it should say as well is taken in where it is. */
const AWAITS: ReadonlySet<Decided['action']> = new Set([
  'picture',
  'words',
  'change',
  'take_out',
  'keep_idea',
  'onto',
  'turn',
  'both',
  'mail',
  'write',
  'plan',
  'replan',
  'list',
  'look_up',
  'weather',
  'photos',
  'route',
  'site',
  'google',
  'to_google',
])
/** More of what she is at just now, told while there is nothing of it yet: it counts there. */
function isTakenIn(action: Decided['action'], part: string | null): boolean {
  if (isPlanning() || isFilling()) return action === 'plan' || action === 'replan'
  if (action === 'write') return isUnfinished()
  return part !== PICTURE && (isUnfinished() || isAsking()) && (action === 'change' || action === 'take_out')
}
/** What she has to finish before she does it. */
function comesAfter({ action, part }: Decided): string | null {
  if (isPainting()) return WAITS.has(action) && part !== PICTURE ? 'the picture is there' : null
  return workNow() === null || !AWAITS.has(action) || isTakenIn(action, part) ? null : 'this is done'
}
/** A day or an hour, told while their week is open, is for the week even where it sounds like talk. */
const WHEN =
  /\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|weekdays|every day|\d{1,2}(?::\d\d)? ?(?:o.clock|[ap]\.?m)|\d{1,2}:\d\d|at (?:noon|\d))/iu
function isOfWeek(latest: string): boolean {
  const week = weekNow()
  if (!week || now().open !== week.id || !(awaitsWeek() || WHEN.test(latest))) return false
  changesPlan(latest)
  return true
}
/** What they asked last stands beside them: it is answered from there. */
let isKnown = false
/** What is known by its words alone, written or said aloud, and done at once. */
const isInWords = (latest: string): boolean =>
  awayWords(latest) ||
  turnsLight(latest) ||
  opensHere(latest) ||
  drawsIt(latest) ||
  laysWeek(latest) ||
  showsInRoom(latest)
/** One of their projects is gone into from Home, and she with them. */
function opensHere(latest: string): boolean {
  if (!opensProject(latest, owed)) return false
  owed = null
  isKept = true
  return true
}
/** Understood, and done where there is something to do; whether there was. */
const understands = async (latest: string): Promise<boolean> => isInWords(latest) || does(await decides(latest), latest)
function drawsIt(latest: string): boolean {
  if (!hasBoard() || !isDrawnAsked(latest)) return false
  toBoard(latest)
  isKept = true
  return true
}
/** Told all at once it goes on the table; where there is a week already, it is one more thing said of that. */
function laysWeek(latest: string): boolean {
  if (weekNow() !== null || !isWeekTold(latest)) return false
  startsOn('plan', () => DOES.plan(null, latest, { ...BY_HERSELF, thing: null, action: 'plan' }))
  isKept = true
  return true
}
/** What was asked or stood side by side until now makes room for it. */
function clears({ action, part }: Decided): void {
  set({ choices: [] })
  if (action !== 'beside') leavesTwo()
  if (WAITS.has(action) && part !== PICTURE) dropsStopped()
}
/** What is about the trip is understood from all of their words at once: nothing of it is done a second time. */
const OF_TRIP: ReadonlySet<Decided['action']> = new Set(['replan', 'enter', 'choose'])
const isDoneWithIt = ({ action, also }: Decided): boolean =>
  also !== null && OF_TRIP.has(action) && OF_TRIP.has(also) && tripNow() !== null
/** What changes the trip comes before it goes anywhere. */
const inOrder = (is: Decided): Decided =>
  is.action === 'to_google' && is.also !== null && OF_TRIP.has(is.also)
    ? { ...is, action: is.also, also: 'to_google' }
    : is
/** What else they wanted, said in the same breath: it comes as soon as the first is done, and is never lost. */
function doesToo(is: Decided, latest: string): void {
  const { also } = is
  if (also === null || isDoneWithIt(is)) return
  note(`Two things at once: does the other as well (${also.replace('_', ' ')})`)
  // A card “with a picture of the sea” is one thing in the end: the picture goes on what was written.
  const on = is.on || (also === PICTURE && is.action === 'write')
  later(() => DOES[also](null, latest, { ...is, action: also, also: null, answer: null, part: null, on }))
}
/** What can be wished of any of the things that lie here: of one she built it is the board's. */
const OF_ANY: ReadonlySet<Decided['action']> = new Set([
  'change',
  'take_out',
  'undo',
  'choose',
  'replan',
  'go_on',
  'words',
  'elsewhere',
])
/** It is about something she built, or she is at it: the one they name, or the one that is open. */
function isForBoard({ action, thing }: Decided): boolean {
  if (!hasBoard()) return false
  if (action === 'board') return true
  if (action === 'stop') return workNow() === null && boardWorks() !== null
  const is = isBoards(thing ?? now().open)
  return is && (action === 'talk' || OF_ANY.has(action))
}
/** It is begun, and can be begun once more where it is stopped before there is anything of it. */
function startsOn(action: Decided['action'], run: () => void): void {
  const starts = () => {
    run()
    drafts(action)
  }
  if (action !== 'stop') onceMore = starts
  starts()
}
function does(decided: Decided, latest: string): boolean {
  const [is, { choices }] = [inOrder(decided), now()]
  const answer = is.answer === null ? undefined : choices[is.answer]
  // The question may have gone by now, answered with a press.
  if (answer && now().choices.includes(answer)) {
    set({ choices: [] })
    note(`You answered: ${answer.label}`)
    answer.run()
    // What it does may say nothing: she is told all the same.
    if (owed) tells('knows', `They mean: ${answer.label}. It is taken care of.`)
    doesToo(is, latest)
    return true
  }
  if (isForBoard(is)) {
    clears(is)
    toBoard(latest)
    isKept = true
    return true
  }
  isKnown = is.action === 'talk' && is.known
  if (is.action === 'talk') return !isKnown && isOfWeek(latest)
  if (is.action === 'write' && !is.enough) return waitsToHear()
  const run = DOES[is.action]
  const before = comesAfter(is)
  if (before !== null) {
    note(`Does that as soon as ${before}`)
    later(() => run(is.part, latest, is))
    sayNow(`You will do that as soon as ${before}. Say so in a few words.`, `I’ll do that as soon as ${before}.`)
    return true
  }
  clears(is)
  startsOn(is.action, () => run(is.part, latest, is))
  isKept = true
  doesToo(is, latest)
  return true
}

/* ── What she says she will do is done ── */
/** Since they last spoke something was done or begun for it: what she says of it then is kept already. */
let isKept = false
const BY_HERSELF: Omit<Decided, 'action' | 'thing'> = {
  also: null,
  sure: 1,
  enough: true,
  part: null,
  answer: null,
  finished: true,
  place: null,
  on: false,
  about: null,
  unsure: [],
  option: null,
  pair: null,
  known: false,
  isClose: false,
}
const askedOf = (promise: string): string => `(Sophia has just said: “${promise}” Do that for them now.)`
const isIdle = (): boolean => !isGoing() && !isAtWork() && !isAwaited()
/** She said it by herself, and nobody is at it: it is begun after all, or she takes it back. Nobody waits for nothing. */
function keepsHerWord(): void {
  const promise = promiseIn(said.lastOf('sophia').slice(-260))
  if (isKept || promise === null || !voice.isTalking() || !isIdle()) return
  isKept = true
  const open = now().open
  ask('promised', { lines: said.lines(), memory: memory(), promise }).then(
    ({ does: what }) => {
      if (what === 'nothing' || !isIdle()) return
      if (what === 'takes_back') return takesBack(promise)
      note(`She said “${promise}”, so it is begun`)
      DOES[what](null, askedOf(promise), { ...BY_HERSELF, thing: open, action: what })
    },
    () => takesBack(promise),
  )
}
function takesBack(promise: string): void {
  note(`She said “${promise}”, and nothing was begun`, 'no')
  tells(
    'says',
    `You said: “${promise}” But nothing was begun, and nobody is at it. Take it back honestly in one short sentence, and ask what exactly they would like you to do.`,
  )
}
/** She always knows whether something is running: told as it begins and as it ends, and never read out. */
function followsWorks(): void {
  let last = ''
  window.setInterval(() => {
    if (isAtWork()) isKept = true
    const is = worksSaid()
    if (is === last || !voice.isTalking() || !joined) return
    if (last !== '' || isAtWork()) voice.tells('knows', is)
    last = is
  }, 700)
}

/* ── Said aloud ── */
const QUIET = 1500
let lastWord = 0
/** The last words of it may still be on their way. */
async function arrived(): Promise<void> {
  const since = performance.now()
  while (performance.now() - since < 1300 && performance.now() - lastWord < 380)
    await new Promise((r) => setTimeout(r, 60))
}
/** Nothing was done: she answers it herself, or says why it could not be. */
function leftToSay(id: string | null, why: string | null): void {
  if (why !== null) note(`Couldn’t make out what you want: ${why}`, 'no')
  const from = isKnown
    ? ` The answer stands beside you: say it from there, as it is written, and whether it was looked up or is a forecast.\n\n${memory()}`
    : ''
  if (id !== null)
    tells(
      'says',
      why === null
        ? `Nothing was begun for that, and nothing will be: do not say that you will check, look up, add or change anything. ${worksSaid()} Answer what they said yourself, briefly.${from}`
        : `You could not do that. The reason: ${why} Say so in one sentence.`,
    )
}
/** So long after their last word a sentence that isn't finished is taken as it is. */
const LEAVES = 4500
let looked = 0
/** Nothing is done in the middle of a sentence: it is looked at again as it goes on, or once they leave it like that. */
async function handles(id: string | null, late = false): Promise<void> {
  if (id !== null) owed = id
  await arrived()
  const latest = latestOf()
  if (latest === '' || AGAIN.test(latest)) {
    if (id !== null) tells('knows', 'Nothing new was asked: it is being done, or was done already.')
    return
  }
  await looksAt(latest, late)
}
/** They are in the middle of it, and may still go on. */
const goesOnSaying = (is: Decided | null, late: boolean): boolean =>
  is !== null && !is.finished && !late && is.action !== 'stop'
/** It is all they said, and there is nothing to make out: done before she can say anything else of it. */
function isDoneAtOnce(latest: string): boolean {
  if (turnsLight(latest) || opensHere(latest)) return true
  if (!isInRoom()) return false
  // In a project she looks and explains, and nothing of their own space is begun.
  isKept = true
  hearsInProject(latest, owed)
  owed = null
  return true
}
async function looksAt(latest: string, late: boolean): Promise<void> {
  looked += 1
  if (isDoneAtOnce(latest)) return isUnderstood()
  const [mine, spoken] = [looked, lastWord]
  const { is, why } = await decides(latest).then(
    (one) => ({ is: one, why: null }),
    (e: unknown) => ({ is: null, why: whyOf(e) }),
  )
  // They went on, or it is being looked at anew.
  if (mine !== looked || lastWord !== spoken) return
  if (goesOnSaying(is, late)) {
    window.clearTimeout(waiting)
    waiting = window.setTimeout(() => void handles(null, true), Math.max(0, LEAVES - (performance.now() - lastWord)))
    return
  }
  isUnderstood()
  means(null)
  isKept = false
  if (!isInWords(latest) && (!is || !does(is, latest))) leftToSay(owed, why)
  if (!isGoing() && now().her?.is === 'think') seems()
}
/** They have paused, and there is nothing left that wasn't understood. */
const isStill = (): boolean => {
  const latest = latestOf()
  return performance.now() - lastWord > 900 && (latest === '' || AGAIN.test(latest))
}

/* ── While they still speak: what they seem to mean is shown, and nothing is done yet ── */
const FEW = 5
let shown = { asked: false, words: 0 }
function means(part: string | null): void {
  if (part === null) shown = { ...shown, words: 0 }
  const letter = letterNow()
  for (const one of [letter, planNow()])
    for (const el of one?.el.querySelectorAll('[data-meant]') ?? []) el.removeAttribute('data-meant')
  if (part !== null) letter?.elOf(part)?.setAttribute('data-meant', '')
}
const LIGHT = new Set(['with', 'from', 'along', 'time', 'your', 'home', 'free'])
/** A part of the plan is known by its name: nobody has to be asked which it is. */
function pointsAt(plan: LivePlan, latest: string): void {
  const heard = new Set(latest.toLowerCase().split(/[^\p{L}\p{N}]+/u))
  const its = plan.blocks.map(({ id, name }) => {
    const words = name.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    return { id, many: words.filter((one) => one.length > 3 && !LIGHT.has(one) && heard.has(one)).length }
  })
  const most = Math.max(0, ...its.map(({ many }) => many))
  for (const { id, many } of its) plan.blockEl(id)?.toggleAttribute('data-meant', many > 0 && many === most)
}
function prepares(): void {
  const letter = letterNow()
  const latest = latestOf()
  const plan = planNow()
  if (plan && now().open === plan.id && !isGoing()) return pointsAt(plan, latest)
  const many = latest.split(/\s+/u).length
  if (!letter || letter.versions.length === 0 || now().open !== letter.id || letter.faces) return
  if (shown.asked || isGoing() || many < FEW || many - shown.words < 3) return
  shown = { asked: true, words: many }
  ask('means', { letter: paragraphsOf(letter), latest })
    .then(({ part }) => {
      if (latestOf() !== '' && !isGoing()) means(part)
    })
    // It is only shown: without it all goes on as it would.
    .catch(() => undefined)
    .finally(() => (shown = { ...shown, asked: false }))
}
/** Where she doesn't hand it over herself, it is looked at all the same once they have paused. */
function waitsFor(): void {
  window.clearTimeout(waiting)
  waiting = window.setTimeout(() => void handles(null), QUIET)
}

const SILENT = 14_000
let silence = 0
const hearing: voice.Hears = {
  joined: () => {
    joined = true
    note('You began to talk')
    if (!hasGoogle()) voice.tells('knows', googleSaid())
    voiceBegins()
    const again = said.lines().length > 0
    voice.tells(
      'says',
      again
        ? `You talk again. What was said until now:\n${said
            .lines()
            .slice(-12)
            .map(({ who, text }) => `${who === 'you' ? 'They' : 'You'}: ${text}`)
            .join('\n')}\nWelcome them back in one short sentence, and wait.`
        : 'Say in English: greet them warmly in one short sentence and ask openly what is on their mind. Name nothing you can do. Then wait.',
    )
    seems()
    silence = window.setTimeout(() => {
      if (!voice.isTalking() || speaking || isGoing() || said.lastHeard()) return
      hers('listen', 'hasn’t heard anything yet', {
        short: 'Take your time.',
        why: 'If you did speak, it may be another microphone, or this one may be too low.',
        acts: [{ label: 'Write instead', quiet: true, run: writesInstead }],
      })
    }, SILENT)
  },
  words: (who, delta, from, to) => {
    if (who === 'sophia' && voice.isCut()) return
    if (who === 'sophia') countsQuestions()
    said.hears(who, delta, from, to)
    boardHears(who, delta, from, to)
    if (who === 'sophia') return
    window.clearTimeout(silence)
    lastWord = performance.now()
    // Until it is understood, nobody can say that nothing was begun for it.
    isKept = true
    waitsFor()
    if (isInRoom()) hearsWords(latestOf())
    else prepares()
  },
  asked: (id) => {
    window.clearTimeout(waiting)
    void handles(id)
  },
  sounds: (on) => {
    speaking = on
    if (on) said.sounds()
    else {
      offered()
      keepsHerWord()
    }
    seems()
  },
  weak: (on) => {
    if (on) {
      note('The connection was weak for a moment', 'no')
      hers('offline', 'Sophia may not hear you just now', { name: 'The connection is weak.', near: 'weak' })
    } else if (now().her?.is === 'offline') {
      rest()
      seems()
    }
  },
  unplugged: () => {
    note('Your microphone was disconnected', 'no')
    set({ deaf: 'gone' })
    hers('yours', '', {
      name: 'Your microphone is disconnected',
      short: 'She has what you said so far.',
      acts: [{ label: 'Try again', run: () => void hearsAgain() }, writeInstead],
    })
  },
  over: (why) => isOver(why),
}
const writesInstead = (): void => {
  ends()
  document.querySelector<HTMLElement>('#c-input, .ht [data-typing-sink]')?.focus()
}
const writeInstead: Act = { label: 'Write instead', quiet: true, run: writesInstead }
async function hearsAgain(): Promise<void> {
  try {
    await voice.micAgain()
    set({ deaf: null })
    note('The microphone works again')
    rest()
    seems()
  } catch (e) {
    cantHear(e)
  }
}
/** The person's own to allow: it is said as theirs, and she waits. */
function cantHear(e: unknown): void {
  const again: Act = { label: 'Try again', run: () => void (voice.isTalking() ? hearsAgain() : begins()) }
  if (e instanceof voice.NoTalk && e.mic === 'blocked')
    return hers('yours', '', {
      name: 'Your browser is blocking the microphone',
      short: 'Allow it in the address bar.',
      why: 'Browsers ask you before a page may listen. Until you allow it Sophia can’t hear you, and you can write to her.',
      allows: true,
      acts: [again, writeInstead],
    })
  hers('stuck', 'can’t hear you', {
    short: 'You can write to her meanwhile.',
    why: e instanceof Error ? e.message : '',
    acts: [again, writeInstead],
  })
}
/** It is plugged in again: nothing has to be pressed. */
function plugsBack(): void {
  if (now().deaf !== 'gone' || !voice.isTalking()) return
  void voice.micAgain().then(
    () => {
      set({ deaf: null })
      note('The microphone works again')
      rest()
      seems()
    },
    () => undefined,
  )
}

async function begins(): Promise<void> {
  if (voice.isTalking()) return
  set({ talks: true, muted: false, deaf: null })
  if (!isGoing()) hers('check', 'is on her way')
  try {
    await voice.begins(hearing)
  } catch (e) {
    set({ talks: false })
    const [why, mic] = e instanceof voice.NoTalk ? [e.message, e.mic !== null] : [whyOf(e), false]
    note(`The talk did not begin: ${why}`, 'no')
    if (mic) cantHear(e)
    else
      hers('stuck', 'can’t talk just now', {
        why,
        acts: [{ label: 'Try again', run: () => void begins() }, writeInstead],
      })
  }
}
function isOver(why: string | null): void {
  window.clearTimeout(waiting)
  window.clearTimeout(silence)
  said.ended()
  ;[joined, speaking, owed] = [false, false, null]
  set({ talks: false, muted: false, deaf: null, fixing: null })
  note(why ? `The talk broke off: ${why}` : 'You ended the talk. The sound was not kept', why ? 'no' : 'ok')
  keeps()
  if (why)
    return hers('stuck', 'was cut off', {
      short: 'All that was said is here.',
      why,
      acts: [{ label: 'Talk again', run: () => void begins() }, writeInstead],
    })
  if (isGoing()) return
  if (now().choices.length > 0) return asks(now().choices)
  rest()
}
const ends = (): void => voice.ends()
/** The words and what was made, in this test's own folder, to be looked at afterwards. */
function keeps(): void {
  const { live, did, things } = now()
  const made = things.flatMap((one): object[] => {
    if (one instanceof LivePlan)
      return [
        {
          name: one.name,
          plan: withoutGoogles(one),
          versions: one.versions.map(({ by, what, when }) => ({ by, what, when })),
        },
      ]
    if (one instanceof LiveOptions) return [{ name: one.name, options: one.options, chosen: one.chosen?.name ?? null }]
    if (one instanceof LiveWeather) return [{ name: one.name, weather: one.whole }]
    return /^(?:letter|list)-/u.test(one.id) ? [{ name: one.name, versions: one.versions }] : []
  })
  ask('keep', { lines: said.lines(), live, did, taken, made }).catch(() => undefined)
}

function mutes(on: boolean): void {
  voice.mutes(on)
  set({ muted: on })
  note(on ? 'You muted your microphone' : 'You unmuted your microphone')
  seems()
}
function cutsIn(): void {
  if (!voice.isTalking()) return
  voice.cutsHer()
  const last = said.cutsOff()
  speaking = false
  note(last ? `You cut in after “${last}”` : 'You cut in', 'stop')
  // Only to know it, she would go on where she was once she is heard again: this ends it.
  voice.tells(
    'does',
    `They cut in${last ? ` after “${last}”: nothing after that was heard` : ''}. Stop now, and don’t go on with what you were saying. Say nothing until they speak.`,
  )
  seems()
}
const box = () => document.querySelector<HTMLElement>('.self-fix')
const wordsOf = (key: string): string =>
  now()
    .live.find((one) => one.key === key)
    ?.words.join(' ') ?? ''
/** It isn't what one said: it is put right where it is, and what she made of it is let go. */
function putsRight(key: string, word: number | null): void {
  if (now().fixing !== null || wordsOf(key) === '') return
  if (speaking) cutsIn()
  said.closes(key)
  set({ deaf: 'waits' })
  voice.mutes(true)
  const was = wordsOf(key)
  hers('wait', 'is waiting', {
    acts: [
      { label: 'Done', run: () => box()?.blur() },
      {
        label: 'Cancel',
        quiet: true,
        run: () => {
          const el = box()
          if (el) el.textContent = was
          el?.blur()
        },
      },
    ],
  })
  fixes(key, word)
}
function corrected(key: string): void {
  set({ deaf: null })
  voice.mutes(now().muted)
  const is = wordsOf(key)
  // Of one from before nothing is asked again: she only knows what it was.
  if (key !== said.lastHeard()) {
    if (voice.isTalking()) voice.tells('knows', `Of something they said before you misheard them. It was: “${is}”`)
    rest()
    return seems()
  }
  isUnderstood()
  hers('think', THINKS)
  if (!voice.isTalking()) return rest()
  voice.tells('knows', `You misheard them. What they really said is: “${is}”`)
  understands(is).then(
    (did) => {
      if (!did)
        voice.tells(
          'says',
          `You had misheard them. What they said is: “${is}” Answer that now, briefly, and don’t dwell on the mistake.`,
        )
      if (now().her?.is === 'think') seems()
    },
    () => seems(),
  )
}

/* ── Written ── */
/** A moment for what she has read, as anyone needs. */
async function answersIn(text: string, a: Going): Promise<void> {
  hers('think', THINKS)
  try {
    await pause(200, a)
    if (await understands(text)) {
      if (!a.over && now().her?.is === 'think') rest()
      return
    }
    const { text: is } = await ask('answer', {
      lines: said.lines(),
      letter: paragraphsOf(letterNow()),
      memory: memory(),
    })
    writes(is)
    rest()
    // Once she is done with it: until then nothing is offered.
    window.setTimeout(offered)
  } catch (e) {
    if (a.over) throw e
    const why = whyOf(e)
    note(`Couldn’t answer: ${why}`, 'no')
    hers('stuck', 'couldn’t answer', {
      short: 'Your words are kept.',
      why,
      acts: [
        { label: 'Try again', run: () => doing((b) => answersIn(text, b)) },
        { label: 'Leave it', quiet: true, run: rest },
      ],
    })
  }
}
function takes(text: string): () => void {
  return () => {
    said.wasSaid('you', text)
    isUnderstood()
    if (!voice.isTalking()) return doing((a) => answersIn(text, a))
    understands(text).then(
      (did) => {
        if (!did)
          voice.tells('says', `They wrote this to you instead of saying it: “${text}” Answer it aloud, briefly.`)
      },
      (e: unknown) => note(`Couldn’t take that in: ${whyOf(e)}`, 'no'),
    )
  }
}

/** What one could say next to what is open. */
function hintsBeside(open: string, part: string | null): string[] {
  if (open === letterNow()?.id)
    return part
      ? ['Make it shorter', 'Make it warmer', 'Take it out']
      : ['Make it shorter', pictureNow() ? 'Another picture for it' : 'Make it a postcard', 'Undo that']
  if (open === planNow()?.id) return ['Make Sunday calmer', 'Something for the rain', 'A list of what to pack']
  const thing = thingAt(open)
  if (thing instanceof LiveRoute) return ['Without the motorway', 'Where could we stop?', 'Back to the trip']
  if (thing instanceof LiveTrip) return ['What does it look like there?', 'Open the route', 'Show me my week']
  return thing ? hintsOf(thing) : []
}
function hintsOf(thing: Thing): string[] {
  if (isForRoom(thing)) return ['Show it to the team']
  return thing instanceof LiveOptions && thing.chosen === null ? ['Take the first one', 'Show me others'] : []
}

const HOW = {
  shorter: 'Make this part shorter.',
  warmer: 'Make this part warmer.',
}
const live: Director = {
  begins: (is) => {
    can = is
  },
  talks: () => void begins(),
  ends,
  mutes,
  cutsIn,
  wrong: putsRight,
  corrected,
  // Its paper and what was left unfinished are of the simulated evening: here a thing says itself how it goes on.
  dressed: () => undefined,
  goesOn: () => undefined,
  throws: () => undefined,
  away: throwsAway,
  loud: voice.loudness,
  inProject: (text) => writesInProject(text, writesAt(FOLLOWED)),
  hints: () => {
    const { open, part } = now()
    if (open !== null) return hintsBeside(open, part)
    return said.lines().length === 0
      ? ['I want to write to someone, and I don’t know how to begin', 'Plan a weekend by the sea for two']
      : ['Write it, with my words']
  },
  changes: (part, how) => {
    if (how === 'out') takesOut(part)
    else changes(HOW[how], part)
  },
  moves,
  joins: () => joinsBoth(),
  from: (part) => said.lineOf(letterNow()?.from(part) ?? null),
}

/** What is pressed is said as well: she knows of it, and it counts as one of the person's lines. */
function hearsPresses(): void {
  document.addEventListener(
    'click',
    (e) => {
      const button =
        e.target instanceof Element ? e.target.closest('.self-choices button, .ht-in .ht-acts button') : null
      if (!button) return
      const label = button.textContent
      said.wasSaid('you', label)
      isUnderstood()
      if (voice.isTalking()) voice.tells('knows', `They pressed “${label}”.`)
    },
    true,
  )
}

/** The table as it was left, and her light and the sheets that are still to come on it. */
function laysTable(): void {
  awayBy((says) => {
    if (voice.isTalking()) voice.tells('says', says)
  })
  startProject()
  void comesBack((wish) => doing((a) => answersIn(wish, a)))
  startHand()
  startDrafts(() => stopsWork(true))
}
/** The space is the real Sophia's from here on. */
export function startLive(server: SelfServer): void {
  server.followedBy(takes)
  direct(live)
  quietBy(isStill)
  freeBy(() => workNow() === null && !isUnfinished())
  hearsPresses()
  remembersBy(memory)
  optionsGo({
    plan: (says) => {
      if (!planNow()) return false
      changesPlan(says)
      return true
    },
  })
  changedBy({ looksFor: (latest) => isSought(latest) || wantsOptions(latest, memory) })
  stopsGo((latest, seeks) => wantsRoute(latest, memory, seeks))
  emptyBy(() => !isConnected() && offersGoogle())
  watches((thing, what, all) => {
    if (voice.isTalking())
      voice.tells('knows', `They changed something by hand: ${what}. This is how it stands now.\n${all}`)
    if (thing instanceof LivePlan) movedByHand(thing, what)
    // Another day has another sky: a day away that was moved is looked up for the day it is on now.
    if (thing instanceof LiveWeek) goesLooking(thing)
  })
  void readiesGoogle()
  void followsGoogle((says) => {
    if (voice.isTalking()) voice.tells('says', `${says} Say so in a few words.`)
  })
  followsWorks()
  laysTable()
  void startBoard({
    writes: saysWritten,
    answers: (known) => {
      ask('answer', { lines: said.lines(), memory: known }).then(
        ({ text }) => writes(text),
        (e: unknown) => note(`Couldn’t say what came of it: ${whyOf(e)}`, 'no'),
      )
    },
    lines: said.lines,
    talking: voice.isTalking,
    tell: (content, id, aloud) => voice.tells(aloud ? 'says' : 'knows', content, id),
    steer: (content) => voice.tells('does', content),
  })
  followsTable((says) => {
    if (voice.isTalking()) voice.tells('knows', says)
  })
  window.addEventListener('pagehide', () => voice.ends())
  // Without a talk the page itself says that one is offline.
  window.addEventListener('offline', () => {
    note('The connection dropped', 'no')
    if (voice.isTalking()) hers('offline', 'Sophia goes on when you’re back', { name: 'You’re offline.' })
  })
  window.addEventListener('online', () => {
    note('The connection is back')
    if (now().her?.is !== 'offline') return
    rest()
    seems()
  })
  navigator.mediaDevices.addEventListener('devicechange', plugsBack)
  // The page asks by itself who is there; told anew, it has Talk.
  set({})
}
