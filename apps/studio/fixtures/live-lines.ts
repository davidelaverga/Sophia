// What is said in a real talk, as lines of the person's own space: they grow as words come, hers are seen as they are heard, and the person's
// are what a letter is written from.
import { says } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import type { Who } from '../src/next/self/types.ts'
import type { Line, Turn } from './live-ask.ts'
import { endsBefore, inWords } from './live-line-full.ts'

interface Said {
  id: string
  who: Who
  key: string | null
  text: string
  at: Date
}
interface Growing {
  /** Known once it is on the page. */
  key: string | null
  is: Said
  who: Who
  text: string
  /** When what of it was said, by the talk's own clock (ms). */
  parts: { upTo: number; at: number; came: number }[]
  end: number
  closed: boolean
  /** So many of its words are seen. */
  shown: number
}

/** So long between two words, and it is another line. */
const PAUSE = 1500
/** So long after they came her words are seen, where no sound says when. */
const LATEST = 1800
const said: Said[] = []
let many = 0
let yours: Growing | undefined
/** What came of hers and isn't all heard yet: her words are here before her voice is. The first of them is the one that is heard. */
let hers: Growing[] = []
/** What the page's clock shows as the talk's begins: known once she is heard. */
let begun: number | null = null

const wordsOf = (text: string) => text.trim().split(/\s+/u).filter(Boolean)
const textOf = ({ key, text }: Said): string =>
  now()
    .live.find((one) => one.key === key)
    ?.words.join(' ') ?? text
function adds(who: Who, key: string | null, text: string, at = new Date()): Said {
  const one = { id: `${who === 'you' ? 'm' : 's'}${String((many += 1))}`, who, key, text, at }
  said.push(one)
  return one
}

/** All that was said, by either and in whatever way, in its order. */
export const lines = (): readonly Line[] => said.map((one) => ({ who: one.who, text: textOf(one) }))
/** The person's own lines, each to be told by its id. */
export const turns = (): readonly Turn[] =>
  said.filter(({ who }) => who === 'you').map((one) => ({ id: one.id, text: textOf(one) }))
export const lineOf = (id: string | null): string | null => turns().find((one) => one.id === id)?.text ?? null
/** All of it, though it was seen as more than one line. */
export function lastOf(who: Who): string {
  const last = said.findLastIndex((one) => one.who === who)
  const before = said.slice(0, Math.max(0, last)).findLastIndex((one) => one.who !== who)
  return said
    .slice(before + 1, last + 1)
    .map(textOf)
    .join(' ')
}
/** What the person said aloud last, to be put right. */
export const lastHeard = (): string | null => said.findLast((one) => one.who === 'you' && one.key !== null)?.key ?? null
/** What was said before the page was left stands there again, with its hour (live-kept.ts). */
export interface Before {
  who: Who
  text: string
  at: Date
}
export const linesKept = (): readonly Before[] =>
  said.flatMap((one) => (textOf(one) === '' ? [] : [{ who: one.who, text: textOf(one), at: one.at }]))
export function saidAgain(all: readonly Before[]): void {
  for (const { who, text, at } of all) {
    const key = says(who, text, null, true)
    set({ live: now().live.map((one) => (one.key === key ? { ...one, at } : one)) })
    adds(who, key, text, at)
  }
}
/** Said at once and whole: by a press, or in writing. */
export const wasSaid = (who: Who, text: string, key: string | null = null): void => void adds(who, key, text)

/** It is on the page from its first word that is heard, and not before: until then what she says now stands there. */
function grows(line: Growing, upTo: number): void {
  const words = wordsOf(line.text)
  line.key ??= line.is.key = says(line.who, '', null)
  line.shown = Math.max(line.shown, Math.min(upTo, words.length))
  const { key, shown } = line
  set({ live: now().live.map((one) => (one.key === key ? { ...one, words, shown } : one)) })
}
const isOver = (line: Growing, from: number, next: string): boolean =>
  line.closed || from - line.end > PAUSE || (line.who === 'sophia' && endsBefore(line.text, next))

/** Some words more of either. */
export function hears(who: Who, delta: string, from: number, to: number): void {
  for (const word of inWords(delta)) comes(who, word, from, to)
}
function comes(who: Who, delta: string, from: number, to: number): void {
  let line = who === 'you' ? yours : hers.at(-1)
  if (!line || isOver(line, from, delta)) {
    if (delta.trim() === '') return
    line = { key: null, is: adds(who, null, ''), who, text: '', parts: [], end: to, closed: false, shown: 0 }
    if (who === 'you') yours = line
    else hers.push(line)
  }
  // Two sentences that came apart from each other may come without the space between them.
  const apart = from - line.end > 200 && /\S$/u.test(line.text) && /^\p{Lu}/u.test(delta)
  line.text += apart ? ` ${delta}` : delta
  line.is.text = wordsOf(line.text).join(' ')
  line.end = to
  line.parts.push({ upTo: wordsOf(line.text).length, at: from, came: performance.now() })
  if (who === 'you') grows(line, Infinity)
  else if (line.key !== null) grows(line, 0)
}
/** She begins to be heard: her clock is known from the first word of hers that wasn't seen yet. */
export function sounds(): void {
  const next = hers.flatMap(({ parts, shown }) => parts.filter(({ upTo }) => upTo > shown)).at(0)
  if (next) begun = performance.now() - next.at
}
const isHeard = ({ at, came }: Growing['parts'][number]): boolean =>
  (begun !== null && performance.now() >= begun + at) || performance.now() - came > LATEST
/** Her words are seen as they are heard, and a line stays until the first word of the next is. */
function goesOn(): void {
  const [line, next] = hers
  if (!line) return
  const heard = line.parts.findLast(isHeard)
  if (heard && heard.upTo > line.shown) grows(line, heard.upTo)
  if (line.shown < wordsOf(line.text).length || !next?.parts.slice(0, 1).some(isHeard)) return
  hers.shift()
  goesOn()
}
setInterval(goesOn, 50)

/** She was cut off: only what was heard of it was said. Gives the last words of that. */
export function cutsOff(): string {
  const [line, ...rest] = hers
  hers = []
  const never = new Set([...rest, ...(line?.shown === 0 ? [line] : [])].map(({ is }) => is.id))
  said.splice(0, Infinity, ...said.filter(({ id }) => !never.has(id)))
  const is = now().live.find((one) => one.key === line?.key)
  if (!line || !is || line.shown === 0) return ''
  const words = is.words.slice(0, is.shown)
  const [last = ''] = words.slice(-1)
  const whole = is.shown === is.words.length && rest.length === 0
  const put = whole ? words : [...words.slice(0, -1), `${last.replace(/[.,;:]$/u, '')}…`]
  set({ live: now().live.map((one) => (one.key === line.key ? { ...one, words: put, shown: put.length } : one)) })
  return words.slice(-3).join(' ')
}
/** What the person said is put right by hand: it no longer grows. */
export function closes(key: string): void {
  const line = [yours, ...hers].find((one) => one?.key === key)
  if (line) line.closed = true
}
/** The talk is over: all that came is seen. */
export function ended(): void {
  for (const line of hers) grows(line, Infinity)
  yours = undefined
  hers = []
  begun = null
}
