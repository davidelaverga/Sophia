// The person's own space with the real Sophia (`fx=map,self=live`, next-personal.ts): she is talked with (live-voice.ts) or written to, and
// writes a letter with the person's own words (live-letter.ts). What was meant is decided for each thing that is said, and nothing here is a
// script. It asks a server on this computer (live/server.mjs), needs a key and costs money: it is no part of the Studio, nor of any check.
import { asks, closes, fixes, hers, note, nowSays, opens, rest } from '../src/next/self/acts.ts'
import { direct, type Can, type Director } from '../src/next/self/director.ts'
import { now, set, type Act } from '../src/next/self/store.ts'
import { doing, isGoing, pause, stops, type Going } from './self-act.ts'
import { ask, asksLong, whyOf, type Decided } from './live-ask.ts'
import './live.css'
import { forgets, freeBy, later } from './live-later.ts'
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
import { hostOf, keepsPage, offersPage, wantsPage } from './live-pages.ts'
import { wantsPhotos } from './live-photos.ts'
import { LivePlan } from './live-plan-card.ts'
import { movedByHand } from './live-carry.ts'
import { awaitsWeek, goesLooking, isFilling, isOpenOuting, weekAsks } from './live-week.ts'
import { undoesRoute, wantsRoute } from './live-route.ts'
import { LiveRoute } from './live-route-card.ts'
import { asksWhich, followsTable, leavesTwo, opensOne, opensTwo, table, thingAt } from './live-table.ts'
import { LiveTrip } from './live-trip-card.ts'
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
  toCalendar,
  undoesPlan,
  wantsPlan,
  weekNow,
} from './live-plan.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import * as voice from './live-voice.ts'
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
/** Word by word, as she does when she is written to. */
function writes(text: string): void {
  const words = text.trim().split(/\s+/u)
  const key = `live-${String(performance.now())}`
  set({
    live: [...now().live, { key, who: 'sophia', words, line: null, shown: 0, at: new Date(), doubt: null, put: null }],
    reads: false,
    held: null,
    back: null,
    looks: false,
  })
  said.wasSaid('sophia', text, key)
  const more = setInterval(() => {
    const shown = (now().live.find((one) => one.key === key)?.shown ?? words.length) + 1
    set({ live: now().live.map((one) => (one.key === key ? { ...one, shown } : one)) })
    if (shown >= words.length) clearInterval(more)
  }, EACH)
}
saysBy((aloud, written) => {
  if (voice.isTalking()) tells('says', aloud)
  else if (written !== '') writes(written)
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
const sayNow = (aloud: string, written: string): void => (voice.isTalking() ? tells('says', aloud) : writes(written))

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
function stopsWork(): void {
  leavesWish()
  if (isPainting()) {
    stopsPainting()
    return sayNow('The painting is stopped, and nothing else was changed. Say so in a few words.', 'Stopped.')
  }
  forgets()
  stops()
  note('You stopped her', 'stop')
  hers('stopped', 'stopped: you asked her to', {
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
  sayNow('The work is stopped, and what there is of it is kept. Say so in a few words.', 'Stopped.')
}
/** A postcard, as they called it just now or right before, is one of the letter that is there. */
const isPostcard = (): boolean =>
  said
    .turns()
    .slice(-3)
    .some(({ text }) => /\bpost ?card|\bcartolin/iu.test(text))
/** One thing they want to know, looked up; where it is from is written down, and nothing is made of it. */
function looksUp(latest: string): void {
  doing(async (a) => {
    hers('check', 'is looking it up')
    try {
      const asked = { lines: said.lines(), latest, memory: memory() }
      const is = await waits(a, (signal) =>
        asksLong('look', asked, ({ page }) => page && nowSays(`is reading ${page}`), signal),
      )
      const from = is.source === '' ? '' : hostOf(is.source)
      note(
        is.found ? `Looked it up${from === '' ? '' : ` at ${from}`}` : 'Looked it up, and didn’t find it',
        is.found ? 'ok' : 'no',
      )
      rest()
      // Where it is from is never only said: it lies there with its address, a press away.
      if (from !== '') {
        const page = { name: is.found ? `${from}, on “${latest.slice(0, 60)}”` : from, url: is.source }
        keepsPage({ ...page, says: is.says })
        offersPage(page)
      }
      sayNow(
        `You looked it up. ${is.found ? 'This is what a page says' : 'You did not find it'}: ${is.says} Say that in your own words, briefly${from === '' ? '' : `, and that it is from ${from}, which they can open with a press`}. A forecast or a guess is said as one.`,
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
  photos: (_part, latest, { isClose }) => wantsPhotos(latest, memory, isClose),
  route: (_part, latest) => wantsRoute(latest, memory),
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
  stop: stopsWork,
  go_on: () => (isStopped() ? goesOnPainting() : isPlanning() ? goesOnPlanning() : goesOn()),
  remember: () => void remembers(),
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
/** What she is at. That she thinks about what was just written to her is no work of hers. */
function workNow(): string | null {
  const { her } = now()
  return isGoing() && (isPainting() || her?.is !== 'think') ? (her?.says ?? 'at work') : null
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
function decides(latest: string): Promise<Decided> {
  const { choices, part } = now()
  const working = workNow()
  const [plan, list] = [planNow(), listNow()]
  const asked = {
    plan: plan && { title: plan.name, text: plan.inWords, isWeek: weekNow() !== null },
    list: list && { name: list.name, text: listWords(list) },
    open: now().open === null ? null : meant(null),
    table: table(),
    planning: planAsks() ?? (weekNow() ? weekAsks() : null),
    lines: said.lines(),
    letter: paragraphsOf(letterNow()),
    part,
    picture: picture(),
    last: lastDone(),
    choices: choices.map(({ label }) => label),
    working,
    stopped: (isUnfinished() || isStopped() || isPlanning()) && !working,
    latest,
  }
  return ask('decide', asked)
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
  'photos',
  'route',
  'site',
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
  'photos',
  'route',
  'site',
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
/** Understood, and done where there is something to do; whether there was. */
const understands = async (latest: string): Promise<boolean> => does(await decides(latest), latest)
/** What was asked or stood side by side until now makes room for it. */
function clears({ action, part }: Decided): void {
  set({ choices: [] })
  if (action !== 'beside') leavesTwo()
  if (WAITS.has(action) && part !== PICTURE) dropsStopped()
}
function does(is: Decided, latest: string): boolean {
  const { choices } = now()
  const answer = is.answer === null ? undefined : choices[is.answer]
  // The question may have gone by now, answered with a press.
  if (answer && now().choices.includes(answer)) {
    set({ choices: [] })
    note(`You answered: ${answer.label}`)
    answer.run()
    // What it does may say nothing: she is told all the same.
    if (owed) tells('knows', `They mean: ${answer.label}. It is taken care of.`)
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
  run(is.part, latest, is)
  return true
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
        ? `Nothing has to be done for that. Answer what they said yourself, briefly.${from}`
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
async function looksAt(latest: string, late: boolean): Promise<void> {
  looked += 1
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
  if (!is || !does(is, latest)) leftToSay(owed, why)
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
    said.hears(who, delta, from, to)
    if (who === 'sophia') return
    window.clearTimeout(silence)
    lastWord = performance.now()
    waitsFor()
    prepares()
  },
  asked: (id) => {
    window.clearTimeout(waiting)
    void handles(id)
  },
  sounds: (on) => {
    speaking = on
    if (on) said.sounds()
    else offered()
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
        { name: one.name, plan: one.whole, versions: one.versions.map(({ by, what, when }) => ({ by, what, when })) },
      ]
    return /^(?:letter|list)-/u.test(one.id) ? [{ name: one.name, versions: one.versions }] : []
  })
  ask('keep', { lines: said.lines(), live, did, made }).catch(() => undefined)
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
  voice.tells(
    'knows',
    `They cut in${last ? ` after “${last}”: nothing after that was heard` : ''}. Say nothing now, and listen.`,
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
  hers('think', 'is thinking')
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
  hers('think', 'is thinking')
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
    offered()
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
  loud: voice.loudness,
  hints: () => {
    const { open, part } = now()
    if (open !== null && open === letterNow()?.id)
      return part
        ? ['Make it shorter', 'Make it warmer', 'Take it out']
        : ['Make it shorter', pictureNow() ? 'Another picture for it' : 'Make it a postcard', 'Undo that']
    const thing = thingAt(open)
    if (thing instanceof LiveRoute) return ['Without the motorway', 'Where could we stop?', 'Back to the trip']
    if (thing instanceof LiveTrip) return ['What does it look like there?', 'Open the route', 'Show me my week']
    if (open !== null && open === planNow()?.id)
      return ['Make Sunday calmer', 'Something for the rain', 'A list of what to pack']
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

/** The space is the real Sophia's from here on. */
export function startLive(server: SelfServer): void {
  server.followedBy(takes)
  direct(live)
  quietBy(isStill)
  freeBy(() => workNow() === null && !isUnfinished())
  hearsPresses()
  remembersBy(memory)
  watches((thing, what, all) => {
    if (voice.isTalking())
      voice.tells('knows', `They changed something by hand: ${what}. This is how it stands now.\n${all}`)
    if (thing instanceof LivePlan) movedByHand(thing, what)
    // Another day has another sky: a day away that was moved is looked up for the day it is on now.
    if (thing instanceof LiveWeek) goesLooking(thing)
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
