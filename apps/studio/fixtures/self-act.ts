// What goes on in the simulated evening, one thing at a time (self-story.ts): it can be stopped, she can be cut in on, and it waits while there
// is no connection. And how she says a line and hears one, with what each word she says does as it is said.
import { herTo, hers, note, says, shows } from '../src/next/self/acts.ts'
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
  const whole = await sayLine(id, (nth) => {
    heard = nth + 1
    show(nth)
  })
  if (!whole && a.cut) {
    a.cut = false
    note(`You cut in after “${words.slice(Math.max(0, heard - 3), heard).join(' ')}”`, 'stop')
    for (const nth of words.keys()) show(nth)
  }
  check(a)
}

const UNHEARD = 'Your microphone is muted.'
export const unheard = (unmute: () => void): void =>
  hers('rest', 'can’t hear you', { why: UNHEARD, acts: [{ label: 'Unmute', run: unmute }] })
async function unmuted(a: Going) {
  if (!now().muted) return
  unheard(() => mutes(false))
  while (now().muted) await pause(60, a)
  hers('listen', 'is listening to you')
}
export function mutes(on: boolean): void {
  set({ muted: on })
  note(on ? 'You muted your microphone' : 'You unmuted your microphone')
  const is = now().her?.is
  if (on && is === 'listen') unheard(() => mutes(false))
  else if (!on && is === 'rest') hers('listen', 'is listening to you')
}
export async function hears(id: LineId, a: Going): Promise<void> {
  hers('listen', 'is listening to you')
  await pause(650, a)
  await unmuted(a)
  const key = says('you', LINES[id].text, id)
  await sayLine(id, (nth) => shows(key, nth + 1))
  shows(key, LINES[id].text.split(' ').length)
  check(a)
}
export async function thinks(a: Going, ms = 900): Promise<void> {
  hers('think', 'is thinking', { timed: true })
  await pause(ms, a)
}
/** Stopped by hand: what is there stays, and what can be done with it is said. */
export function stopper(what: string, why: string, acts: readonly Choice[], also?: () => void): Choice {
  const run = () => {
    stops()
    also?.()
    note(`You stopped ${what}`, 'stop')
    hers('stopped', 'stopped: you asked her to', { why, acts })
  }
  return { label: 'Stop', quiet: true, run }
}
