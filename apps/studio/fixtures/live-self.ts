// The person's own space with the real Sophia (`fx=map,self=live`, next-personal.ts): she is talked with (live-voice.ts) or written to, and
// writes a letter with the person's own words (live-letter.ts). What was meant is decided for each thing that is said, and nothing here is a
// script. It asks a server on this computer (live/server.mjs), needs a key and costs money: it is no part of the Studio, nor of any check.
import { asks, cant, closes, fixes, hers, note, rest } from '../src/next/self/acts.ts'
import { direct, type Can, type Director } from '../src/next/self/director.ts'
import { now, set, type Act } from '../src/next/self/store.ts'
import { doing, isGoing, pause, stops, type Going } from './self-act.ts'
import { ask, whyOf, type Decided } from './live-ask.ts'
import * as said from './live-lines.ts'
import {
  changes,
  goesOn,
  isUnfinished,
  keepsIdea,
  letterNow,
  paragraphsOf,
  saysBy,
  shows,
  takesOut,
  undoes,
  moves,
  writesLetter,
} from './live-letter.ts'
import * as voice from './live-voice.ts'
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
    live: [...now().live, { key, who: 'sophia', words, line: null, shown: 0, at: new Date() }],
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
const notThat: Act = { label: 'That’s not what I said', quiet: true, run: () => putsRight() }
/** She is at work, or it went wrong: that is said, and only that she can be cut in on besides. */
function besides(): void {
  const { her } = now()
  if (!her) return
  const acts = her.acts.filter(({ label }) => label !== cutIn.label)
  set({ her: { ...her, acts: speaking ? [...acts, cutIn] : acts } })
}
const isTalked = (): boolean => voice.isTalking() && joined
function seems(): void {
  if (!isTalked() || now().fixing !== null) return
  const { her, choices, muted } = now()
  if (isGoing() || her?.is === 'stuck' || her?.is === 'offline') return besides()
  if (speaking) return hers('speak', 'is speaking', { acts: said.lastHeard() ? [notThat, cutIn] : [cutIn] })
  if (muted)
    return hers('rest', 'can’t hear you', {
      why: 'Your microphone is muted.',
      acts: [{ label: 'Unmute', run: () => mutes(false) }],
    })
  if (choices.length > 0) return hers('wait', 'is listening for your answer')
  hers('listen', 'is listening to you')
}

/* ── What was meant ── */
const OFFERS = /\b(?:shall i|should i|want me to|like me to|can i|let me)\b[^.?!]*\b(?:writ|draft|put)/iu
/** She offers to write it: it can be answered with a press as well. */
function offered(): void {
  const last = said.lastOf('sophia')
  if (isGoing() || now().choices.length > 0 || !OFFERS.test(last.slice(-160)) || !last.trim().endsWith('?')) return
  if (letterNow() && said.lines().at(-1)?.who !== 'sophia') return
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

const NOT_HERE = 'I can’t do that here yet. In this first part we can talk, and I can write with your words.'
/** A few words that ask for it to go: what is pressed goes, and nothing has to be worked out. */
const isPlain = (words: string): boolean => words.split(/\s+/u).length < 7
function out(part: string | null, latest: string): void {
  const idea = paragraphsOf(letterNow()).find((one) => one.idea)?.id ?? null
  const pressed = now().part
  if (part !== null && part === idea) takesOut(part)
  else if (pressed !== null && isPlain(latest)) takesOut(pressed)
  else if (part === null && idea !== null && isPlain(latest)) takesOut(idea)
  // A sentence or a thought of it: what is left has to read well.
  else changes(latest, null)
}
function stopsWork(): void {
  stops()
  note('You stopped her', 'stop')
  hers('stopped', 'stopped: you asked her to', {
    why: 'What there is of it is kept.',
    acts: [
      { label: 'Go on', run: goesOn },
      { label: 'Leave it', quiet: true, run: rest },
    ],
  })
  sayNow('The work is stopped, and what there is of it is kept. Say so in a few words.', 'Stopped.')
}
/** What is done for each thing that can be meant, with the part it is about and the words themselves. */
const DOES: Readonly<Record<Exclude<Decided['action'], 'talk'>, (part: string | null, latest: string) => void>> = {
  write: (_part, latest) => (isUnfinished() ? changes(latest, null) : writesLetter(latest)),
  // Only what they have pressed is the one part that may change; the one they name is told by their words.
  change: (_part, latest) => changes(latest, now().part),
  take_out: out,
  keep_idea: () => keepsIdea(),
  undo: undoes,
  show: () => {
    shows()
    sayNow('It is open in front of them now. Say so in a few words.', 'There it is.')
  },
  close: () => {
    closes()
    sayNow('It is put away, and they can open it again below. Say so in a few words.', 'Put away. You find it below.')
  },
  stop: stopsWork,
  go_on: goesOn,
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
  return isGoing() && her?.is !== 'think' ? (her?.says ?? 'at work') : null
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
/** Understood, and done where there is something to do; whether there was. */
async function understands(latest: string): Promise<boolean> {
  const { choices, part } = now()
  const letter = letterNow()
  const working = workNow()
  const asked = {
    lines: said.lines(),
    letter: paragraphsOf(letter),
    part,
    choices: choices.map(({ label }) => label),
    working,
    stopped: isUnfinished() && !working,
    latest,
  }
  const is = await ask('decide', asked)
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
  if (is.action === 'talk') return false
  if (is.action === 'write' && !is.enough) return waitsToHear()
  // Work that goes on isn't left for a second wish without a word: the new one takes its place, and the old is kept as it is.
  set({ choices: [] })
  DOES[is.action](is.part, latest)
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
  if (id !== null)
    tells(
      'says',
      why === null
        ? 'Nothing has to be done for that. Answer what they said yourself, briefly.'
        : `You could not do that. The reason: ${why} Say so in one sentence.`,
    )
}
async function handles(id: string | null): Promise<void> {
  await arrived()
  const latest = latestOf()
  if (latest === '' || AGAIN.test(latest)) {
    if (id !== null) voice.tells('knows', 'Nothing new was asked: it is being done, or was done already.', id)
    return
  }
  isUnderstood()
  owed = id
  if (!isGoing() && !speaking) hers('think', 'is thinking', { timed: true, acts: [notThat] })
  const { did, why } = await understands(latest).then(
    (is) => ({ did: is, why: null }),
    (e: unknown) => ({ did: false, why: whyOf(e) }),
  )
  if (!did) leftToSay(id, why)
  if (!isGoing() && now().her?.is === 'think') seems()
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
        why: 'Take your time. If you did speak, it may be another microphone, or this one may be too low.',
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
      hers('offline', 'may not hear you just now', {
        why: 'The connection is weak. It is being tried again.',
        timed: true,
      })
    } else if (now().her?.is === 'offline') {
      rest()
      seems()
    }
  },
  unplugged: () => {
    note('Your microphone was disconnected', 'no')
    set({ deaf: 'Not hearing you' })
    const last = said.lastOf('you').split(' ').slice(-4).join(' ')
    hers('stuck', 'stopped hearing you', {
      why: `Your microphone was disconnected.${last ? ` The last words she heard are “${last}”.` : ''}`,
      acts: [{ label: 'It’s back: keep talking', run: () => void hearsAgain() }, writeInstead],
    })
  },
  over: (why) => isOver(why),
}
const writesInstead = (): void => {
  ends()
  document.querySelector<HTMLElement>('#c-input')?.focus()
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
    cantHear(e instanceof Error ? e.message : '')
  }
}
const cantHear = (why: string): void =>
  hers('stuck', 'can’t hear you', {
    why: `${why} You can write to her meanwhile.`,
    acts: [{ label: 'Try again', run: () => void (voice.isTalking() ? hearsAgain() : begins()) }, writeInstead],
  })

async function begins(): Promise<void> {
  if (voice.isTalking()) return
  set({ talks: true, muted: false, deaf: null })
  if (!isGoing()) hers('check', 'is on her way', { timed: true })
  try {
    await voice.begins(hearing)
  } catch (e) {
    set({ talks: false })
    const [why, mic] = e instanceof voice.NoTalk ? [e.message, e.mic] : [whyOf(e), false]
    note(`The talk did not begin: ${why}`, 'no')
    if (mic) cantHear(why)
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
      why: `${why} All that was said is here.`,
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
  const made = things.flatMap((one) =>
    one.id.startsWith('letter-') ? [{ name: one.name, versions: one.versions }] : [],
  )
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
/** It isn't what one said: it is put right where it is, and what she made of it is let go. */
function putsRight(): void {
  const key = said.lastHeard()
  if (!key) return
  if (speaking) cutsIn()
  said.closes(key)
  set({ deaf: 'Paused' })
  voice.mutes(true)
  const was = said.lastOf('you')
  hers('wait', 'is waiting for you to correct your words', {
    why: 'Click the sentence and change what’s wrong. Then press Done.',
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
  fixes(key)
}
function corrected(): void {
  set({ deaf: null })
  voice.mutes(now().muted)
  const is = said.lastOf('you')
  isUnderstood()
  hers('think', 'is thinking', { timed: true })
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
  hers('think', 'is thinking', { timed: true })
  try {
    await pause(200, a)
    if (await understands(text)) {
      if (!a.over && now().her?.is === 'think') rest()
      return
    }
    const { text: is } = await ask('answer', { lines: said.lines(), letter: paragraphsOf(letterNow()) })
    writes(is)
    rest()
    offered()
  } catch (e) {
    if (a.over) throw e
    const why = whyOf(e)
    note(`Couldn’t answer: ${why}`, 'no')
    hers('stuck', 'couldn’t answer', {
      why: `${why} Your words are kept.`,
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
  corrected,
  loud: voice.loudness,
  hints: () => {
    const { open, part } = now()
    if (open !== null && open === letterNow()?.id)
      return part
        ? ['Make it shorter', 'Make it warmer', 'Take it out']
        : ['Make it shorter', 'Say it more simply', 'Undo that']
    return said.lines().length === 0
      ? ['I want to write to someone, and I don’t know how to begin']
      : ['Write it, with my words']
  },
  changes: (part, how) => {
    if (how === 'out') takesOut(part)
    else changes(HOW[how], part)
  },
  moves,
  joins: () => cant('That isn’t here yet', 'Pictures come in the next part.'),
  from: (part) => said.lineOf(letterNow()?.from(part) ?? null),
}

/** What is pressed is said as well: she knows of it, and it counts as one of the person's lines. */
function hearsPresses(): void {
  document.addEventListener(
    'click',
    (e) => {
      const button = e.target instanceof Element ? e.target.closest('.self-choices button') : null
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
  hearsPresses()
  window.addEventListener('pagehide', () => voice.ends())
  window.addEventListener('offline', () => note('The connection dropped', 'no'))
  window.addEventListener('online', () => note('The connection is back'))
  // The page asks by itself who is there; told anew, it has Talk.
  set({})
}
