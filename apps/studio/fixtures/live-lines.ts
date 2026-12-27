// What is said in a real talk, as lines of the person's own space: they grow as words come, hers are seen as they are heard, and the person's
// are what a letter is written from.
import { says } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import type { Who } from '../src/next/self/types.ts'
import type { Line, Turn } from './live-ask.ts'

interface Growing {
  key: string
  who: Who
  text: string
  /** When what of it was said, by the talk's own clock (ms). */
  parts: { upTo: number; at: number; came: number }[]
  end: number
  closed: boolean
}
interface Said {
  id: string
  who: Who
  key: string | null
  text: string
}

/** So long between two words, and it is another line. */
const PAUSE = 1500
/** Longer than that, what she says is no longer read at a glance. */
const LONG = 150
/** So long after they came her words are seen, where no sound says when. */
const LATEST = 1800
const said: Said[] = []
let growing: Partial<Record<Who, Growing>> = {}
/** What the page's clock shows as the talk's begins: known once she is heard. */
let begun: number | null = null

const wordsOf = (text: string) => text.trim().split(/\s+/u).filter(Boolean)
const textOf = ({ key, text }: Said): string =>
  now()
    .live.find((one) => one.key === key)
    ?.words.join(' ') ?? text
const adds = (who: Who, key: string | null, text: string) =>
  said.push({ id: `${who === 'you' ? 'm' : 's'}${String(said.length + 1)}`, who, key, text })

/** All that was said, by either and in whatever way, in its order. */
export const lines = (): readonly Line[] => said.map((one) => ({ who: one.who, text: textOf(one) }))
/** The person's own lines, each to be told by its id. */
export const turns = (): readonly Turn[] =>
  said.filter(({ who }) => who === 'you').map((one) => ({ id: one.id, text: textOf(one) }))
export const lineOf = (id: string | null): string | null => turns().find((one) => one.id === id)?.text ?? null
export const lastOf = (who: Who): string => {
  const last = said.findLast((one) => one.who === who)
  return last ? textOf(last) : ''
}
/** What the person said aloud last, to be put right. */
export const lastHeard = (): string | null => said.findLast((one) => one.who === 'you' && one.key !== null)?.key ?? null
/** Said at once and whole: by a press, or in writing. */
export const wasSaid = (who: Who, text: string, key: string | null = null): void => void adds(who, key, text)

function grows(line: Growing, shown: number): void {
  const words = wordsOf(line.text)
  set({
    live: now().live.map((one) =>
      one.key === line.key ? { ...one, words, shown: Math.max(one.shown, Math.min(shown, words.length)) } : one,
    ),
  })
}
const isOver = (line: Growing | undefined, from: number): boolean =>
  !line ||
  line.closed ||
  from - line.end > PAUSE ||
  (line.who === 'sophia' && line.text.length > LONG && /[.?!]\s*$/u.test(line.text))

/** Some words more of either. */
export function hears(who: Who, delta: string, from: number, to: number): void {
  let line = growing[who]
  if (!line || isOver(line, from)) {
    if (delta.trim() === '') return
    const key = says(who, '', null)
    line = { key, who, text: '', parts: [], end: to, closed: false }
    growing[who] = line
    adds(who, key, '')
  }
  // Two sentences that came apart from each other may come without the space between them.
  const apart = from - line.end > 200 && /\S$/u.test(line.text) && /^\p{Lu}/u.test(delta)
  line.text += apart ? ` ${delta}` : delta
  line.end = to
  line.parts.push({ upTo: wordsOf(line.text).length, at: from, came: performance.now() })
  grows(line, who === 'you' ? Infinity : 0)
}
/** She begins to be heard: her clock is known from the first word of hers that wasn't seen yet. */
export function sounds(): void {
  const line = growing.sophia
  const shown = now().live.find((one) => one.key === line?.key)?.shown ?? 0
  const next = line?.parts.find(({ upTo }) => upTo > shown)
  if (next) begun = performance.now() - next.at
}
/** Her words are seen as they are heard. */
function goesOn(): void {
  const line = growing.sophia
  if (!line || line.closed) return
  const at = performance.now()
  const heard = line.parts.findLast(
    ({ at: said_, came }) => (begun !== null && at >= begun + said_) || at - came > LATEST,
  )
  const shown = now().live.find((one) => one.key === line.key)?.shown ?? 0
  if (heard && heard.upTo > shown) grows(line, heard.upTo)
}
setInterval(goesOn, 50)

/** She was cut off: only what was heard of it was said. Gives the last words of that. */
export function cutsOff(): string {
  const line = growing.sophia
  const is = now().live.find((one) => one.key === line?.key)
  if (!line || !is || line.closed) return ''
  line.closed = true
  const words = is.words.slice(0, is.shown)
  if (words.length === 0) {
    set({ live: now().live.filter((one) => one.key !== line.key) })
    said.splice(
      said.findIndex((one) => one.key === line.key),
      1,
    )
    return ''
  }
  const [last = ''] = words.slice(-1)
  const whole = is.shown === is.words.length
  const put = whole ? words : [...words.slice(0, -1), `${last.replace(/[.,;:]$/u, '')}…`]
  set({ live: now().live.map((one) => (one.key === line.key ? { ...one, words: put, shown: put.length } : one)) })
  return words.slice(-3).join(' ')
}
/** What the person said is put right by hand: it no longer grows. */
export function closes(key: string): void {
  const line = Object.values(growing).find((one) => one.key === key)
  if (line) line.closed = true
}
/** The talk is over: all that came is seen. */
export function ended(): void {
  for (const line of Object.values(growing)) if (!line.closed) grows(line, Infinity)
  growing = {}
  begun = null
}
