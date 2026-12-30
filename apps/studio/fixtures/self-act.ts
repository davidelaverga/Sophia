// What goes on in the simulated evening, one thing at a time (self-story.ts): it can be stopped, she can be cut in on, and it waits while there
// is no connection. And how she says a line and hears one, with what each word she says does as it is said.
import { asks, doubts, fixed, fixes, herTo, hers, note, rest, says, shows } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import type { Act as Choice } from '../src/next/self/store.ts'
import type { Where } from '../src/next/self/types.ts'
import { LINES, type LineId } from './self-lines.ts'
import { hush, sayLine } from './self-voice.ts'

/** What the page is made to fail at, and how far the evening is. */
export const tale = {
  talked: 0,
  offline: false,
  deaf: false,
  stuck: false,
  trainFails: true,
  /** As one talks: nobody speaks, the microphone goes, the connection is weak, she hears another thing. */
  silent: false,
  unplugged: false,
  weak: false,
  mishears: false,
  /** She thinks for long, and says so; and is as long at what she makes. */
  slow: false,
  /** Of what she makes (self-fails.ts): it breaks off, and once more; it can't be begun, changed, kept, or joined; there is no more today. */
  stuckAgain: false,
  noStart: false,
  unchanged: false,
  unsaved: false,
  unjoined: false,
  spent: false,
  /** One of the pages she opens wants a person before it shows anything (table-stay.ts). */
  person: false,
  offered: false,
}
export interface Going {
  over: boolean
  cut: boolean
}
class Stopped extends Error {}
let going: Going | null = null
export const isGoing = (): boolean => going !== null && !going.over
export function stops(): void {
  if (going) going.over = true
  hush()
}
export function cutsIn(): void {
  if (going) going.cut = true
  hush()
}
export const check = (a: Going): void => {
  if (a.over) throw new Stopped()
}
/** Something else begins: what went on is over. */
export function doing(run: (a: Going) => Promise<void>): void {
  stops()
  const a = { over: false, cut: false }
  going = a
  set({ choices: [] })
  void run(a)
    .then(() => (a.over = true))
    .catch((e: unknown) => {
      if (!(e instanceof Stopped)) throw e
    })
}
export const act = (run: (a: Going) => Promise<void>) => () => doing(run)

const EVERY = 16
export function pause(ms: number, a: Going): Promise<void> {
  return new Promise((done, fails) => {
    let [left, last] = [ms, performance.now()]
    const tick = setInterval(() => {
      const at = performance.now()
      if (!tale.offline) left -= at - last
      last = at
      if (!a.over && (left > 0 || tale.offline)) return
      clearInterval(tick)
      if (a.over) fails(new Stopped())
      else done()
    }, EVERY)
  })
}

/** Whether one is with her: in their own space, in the talk on Home, or in a project. What she would ask waits for that. */
const isWithHer = () => document.querySelector('.self:not([inert]), .ht') !== null
export async function withHer(a: Going): Promise<void> {
  while (!isWithHer()) await pause(300, a)
}

/** At its right edge, wherever that is by then. */
export const by =
  (el: Element | null | undefined, dx = 0): Where =>
  () => {
    const r = el?.getBoundingClientRect()
    return r && r.width > 0 ? { x: r.right + dx, y: r.top + r.height / 2 } : null
  }
/** She goes to what she names while she names it. */
export function points(el: Element | null | undefined, dx = -16): void {
  if (now().her?.is === 'speak') herTo(by(el, dx))
}
export const nudge = (el: Element | null | undefined): void => {
  const steps = [{ transform: 'none' }, { transform: 'scale(1.045)' }, { transform: 'none' }]
  el?.animate(steps, { duration: 620, easing: 'cubic-bezier(.3,1.5,.4,1)' })
}

/** What a word does as it is said, each once. */
export type Cues = Readonly<Record<string, () => void>>
const plain = (word: string) => word.toLowerCase().replaceAll(/[^\p{L}]/gu, '')
function teller(id: LineId, cues: Cues) {
  const words = LINES[id].text.split(' ')
  const [key, left] = [says('sophia', LINES[id].text, id), new Map(Object.entries(cues))]
  const show = (nth: number) => {
    shows(key, nth + 1)
    const word = plain(words[nth] ?? '')
    const run = left.get(word)
    left.delete(word)
    run?.()
  }
  return { words, show }
}
/** What has no line of its own: written, also in a talk. */
export async function writes(text: string, a: Going): Promise<void> {
  const key = says('sophia', text, null)
  hers('speak', 'is answering')
  for (const nth of text.split(' ').keys()) {
    shows(key, nth + 1)
    await pause(52, a)
  }
}
/** She says it: aloud in a talk, and in writing to whoever writes. */
export async function tells(id: LineId, a: Going, cues: Cues = {}): Promise<void> {
  const { words, show } = teller(id, cues)
  if (!now().talks) {
    hers('speak', 'is answering')
    const each = Object.keys(cues).length > 0 ? 110 : 46
    for (const [nth, word] of words.entries()) {
      show(nth)
      await pause(each + (/[.,?]$/u.test(word) ? 130 : 0), a)
    }
    return check(a)
  }
  hers('speak', 'is speaking', { acts: [{ label: 'Cut in', quiet: true, run: cutsIn }] })
  let heard = 0
  const goes = () =>
    sayLine(id, (nth) => {
      heard = nth + 1
      show(nth)
    })
  let whole = await goes()
  // The connection went as she said it: once it is back she says it again, for it wasn't heard.
  while (!whole && tale.offline && !a.cut) {
    await pause(1, a)
    whole = await goes()
  }
  if (!whole && a.cut) {
    a.cut = false
    note(`You cut in after “${words.slice(Math.max(0, heard - 3), heard).join(' ')}”`, 'stop')
    for (const nth of words.keys()) show(nth)
  }
  check(a)
}

/** The way back is the microphone itself. */
const unheard = (): void => hers('rest', 'Sophia can’t hear you', { name: 'You’re muted.' })
async function unmuted(a: Going) {
  if (!now().muted) return
  unheard()
  while (now().muted) await pause(60, a)
  hers('listen', 'is listening')
}
export function mutes(on: boolean): void {
  set({ muted: on })
  note(on ? 'You muted your microphone' : 'You unmuted your microphone')
  const is = now().her?.is
  if (on && is === 'listen') unheard()
  else if (!on && is === 'rest') hers('listen', 'is listening')
}
/** She waits until one of those ways is taken. */
export async function until(a: Going, ways: (go: () => void) => void): Promise<void> {
  const way = { taken: false }
  ways(() => {
    way.taken = true
  })
  while (!way.taken) await pause(60, a)
}
export const writesInstead = (): void => {
  set({ talks: false, muted: false, deaf: null })
  stops()
  rest()
  document.querySelector<HTMLElement>('#c-input')?.focus()
}
const instead = { label: 'Write instead', quiet: true, run: writesInstead }

/** Nobody says anything: she waits, and after a while asks, aloud, for one may not be looking. */
async function silent(a: Going): Promise<void> {
  if (!tale.silent) return
  await pause(9000, a)
  await tells('q0', a)
  await until(a, (go) =>
    hers('listen', 'is listening', {
      acts: [{ label: 'Try another microphone', run: go }, instead],
    }),
  )
  tale.silent = false
  hers('listen', 'is listening')
  await pause(900, a)
}
/** So many words in, the microphone is gone; what was heard up to there is kept, and it goes on from there. */
const HEARD = 6
async function unplugged(key: string, words: readonly string[], heard: number, a: Going): Promise<void> {
  tale.unplugged = false
  hasWords(key, [...words.slice(0, heard), '…'])
  note('Your microphone was disconnected', 'no')
  set({ deaf: 'gone' })
  await until(a, (go) => {
    backs = go
    hers('yours', '', {
      name: 'Your microphone is disconnected',
      short: 'She has what you said so far.',
      acts: [{ label: 'Use the built-in microphone', run: go }, instead],
    })
  })
  backs = null
  set({ deaf: null })
  note('The microphone works again')
  await pause(700, a)
  await tells('q2', a)
  after(key)
  hasWords(key, words, heard)
  hers('listen', 'is listening')
  await pause(500, a)
}
let backs: (() => void) | null = null
/** It is plugged in again: nothing has to be pressed. */
export const plugsBack = (): void => backs?.()
const hasWords = (key: string, words: readonly string[], shown = words.length) =>
  set({ live: now().live.map((one) => (one.key === key ? { ...one, words, shown } : one)) })
/** The connection is weak: what was said is with her, and she goes on by herself. */
async function catchesUp(a: Going): Promise<void> {
  if (!tale.weak) return
  tale.weak = false
  note('The connection was weak for a moment', 'no')
  hers('offline', 'Sophia is catching up', {
    name: 'The connection is weak.',
    near: 'weak',
  })
  await pause(4200, a)
}

/** What she makes of a line where she hears it wrong: the word she isn't sure of, and how she asks. */
interface Wrong {
  text: string
  word: number
  asks: LineId
  ways: readonly [string, string]
}
const WRONG: Partial<Record<LineId, Wrong>> = {
  m1: {
    text: 'I want to ride to my sister. We haven’t really talked since August.',
    word: 3,
    asks: 'q3',
    ways: ['“Write”', '“Ride”'],
  },
  m2: {
    text: 'Nothing big. I counselled on her twice, and then it felt too late to call.',
    word: 3,
    asks: 'q4',
    ways: ['“Cancelled”', '“Counselled”'],
  },
}
/** She isn't sure of a word, and asks for that word and no more: one press, and it is the other where it is. */
async function asksWord(key: string, id: LineId, a: Going): Promise<void> {
  const heard = WRONG[id]
  if (!heard) return
  tale.mishears = false
  doubts(key, heard.word)
  await pause(500, a)
  await tells(heard.asks, a)
  await until(a, (go) => {
    const said = (text: string) => () => {
      after(key)
      fixed(key, text)
      go()
    }
    const [right, other] = heard.ways
    asks([
      { label: right, aside: true, run: said(LINES[id].text) },
      { label: other, aside: true, run: said(heard.text) },
    ])
  })
}
/** All that came after that one is no more. */
const after = (key: string) => {
  const { live } = now()
  set({ live: live.slice(0, live.findIndex((one) => one.key === key) + 1) })
}

/** It isn't what one said: it is put right there, and what she made of it goes. */
export function wrong(key: string, word: number | null): void {
  if (now().fixing !== null || !now().live.some((one) => one.key === key)) return
  stops()
  after(key)
  set({ choices: [] })
  const was =
    now()
      .live.find((one) => one.key === key)
      ?.words.join(' ') ?? ''
  const ends = (cancels: boolean) => () => {
    const box = document.querySelector<HTMLElement>('.self-fix')
    if (cancels && box) box.textContent = was
    box?.blur()
  }
  hers('wait', 'is waiting', {
    acts: [
      { label: 'Done', run: ends(false) },
      { label: 'Cancel', quiet: true, run: ends(true) },
    ],
  })
  set({ deaf: 'waits' })
  fixes(key, word)
}
/** Word by word; muted, or with the microphone gone, up to there and no further, and on from there once she hears again. */
async function heardAll(id: LineId, key: string, words: readonly string[], a: Going): Promise<void> {
  let from = 0
  while (from < words.length) {
    const upTo = { nth: words.length }
    await sayLine(
      id,
      (nth) => {
        if (upTo.nth < words.length) return
        if (!now().muted && !(tale.unplugged && nth >= HEARD)) return shows(key, nth + 1)
        upTo.nth = nth
        hush()
      },
      from,
    )
    check(a)
    from = upTo.nth
    if (from === words.length) return
    if (now().muted) await unmuted(a)
    else await unplugged(key, words, from, a)
  }
}
export async function hears(id: LineId, a: Going): Promise<void> {
  hers('listen', 'is listening')
  await pause(650, a)
  await unmuted(a)
  await silent(a)
  const other = tale.mishears && WRONG[id]
  const text = other ? other.text : LINES[id].text
  const words = text.split(' ')
  const key = says('you', text, id)
  await heardAll(id, key, words, a)
  shows(key, words.length)
  await catchesUp(a)
  if (other) await asksWord(key, id, a)
}
/** After so long with nothing heard, she says that she is at it. */
const QUIET = 3200
export async function thinks(a: Going, ms = 900): Promise<void> {
  hers('think', 'is thinking')
  if (tale.slow && now().talks) {
    tale.slow = false
    await pause(QUIET, a)
    await tells('q1', a)
    const { live } = now()
    set({ live: live.slice(0, -1) })
    hers('think', 'is still thinking')
    await pause(QUIET, a)
  }
  await pause(ms, a)
}
/** Stopped by hand: what is there stays, and what can be done with it is said. */
export function stopper(what: string, why: string, acts: readonly Choice[], also?: () => void): Choice {
  const run = () => {
    stops()
    also?.()
    note(`You stopped ${what}`, 'stop')
    hers('stopped', 'stopped: you asked her to', { short: why, acts })
  }
  return { label: 'Stop', quiet: true, run }
}
