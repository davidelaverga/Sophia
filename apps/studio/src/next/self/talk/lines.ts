// What is said in a talk by voice, as lines of the person's own space: they grow as words come, and hers are seen as they are heard, for her words are here
// before her voice is.
import { says } from '../acts.ts'
import { now, set, type Live } from '../store.ts'
import type { Who } from '../types.ts'
import { endsBefore, inWords } from './line-ends.ts'
import type { Kept } from './port.ts'

export interface Said {
  id: string
  who: Who
  key: string | null
  text: string
  at: Date
  /** When it was begun, by the talk's own clock (ms); null for what was written, or pressed. */
  from: number | null
  /** In which talk: each has a clock of its own. */
  nth: number
  /** Under which id it is written down by the service. */
  turn?: string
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
/** Where she was cut off: the last words that were heard of her, and when those were. */
export interface Cut {
  last: string
  at: number | null
}

/** So long between two words, and it is another line. */
const PAUSE = 1500
/** So long after they came her words are seen, where no sound says when. */
const LATEST = 1800
const EACH = 50
const MARK = /^\s*[.,;:?!…]+\s*$/u
const ENDS = /[.?!…][”"’)]?$/u
const wordsOf = (text: string) => text.trim().split(/\s+/u).filter(Boolean)
const changes = (key: string | null, is: Partial<Live>): void =>
  set({ live: now().live.map((one) => (one.key === key ? { ...one, ...is } : one)) })

export class Lines {
  private all: Said[] = []
  private many = 0
  private nth = 0
  private yours: Growing | undefined
  /** What came of hers and isn't all heard yet. The first of them is the one that is heard. */
  private hers: Growing[] = []
  /** What the page's clock shows as the talk's begins: known once she is heard. */
  private begun: number | null = null
  private timer: ReturnType<typeof setInterval> | undefined

  /** Another talk begins, with its own clock: which one it is. */
  begins(): number {
    return (this.nth += 1)
  }
  get said(): readonly Said[] {
    return this.all
  }
  textOf({ key, text }: Said): string {
    return (
      now()
        .live.find((one) => one.key === key)
        ?.words.join(' ') ?? text
    )
  }
  /** Said at once and whole: by a press, or in writing. */
  adds(who: Who, key: string | null, text: string, { at = new Date(), from = null as number | null } = {}): Said {
    const id = `${who === 'you' ? 'm' : 's'}${String((this.many += 1))}`
    const one: Said = { id, who, key, text, at, from, nth: this.nth }
    this.all.push(one)
    return one
  }
  /** All that one of them said last in the same talk, though it was seen as more than one line. */
  lastOf(who: Who): string {
    const last = this.all.findLastIndex((one) => one.who === who)
    const nth = this.all[last]?.nth
    const before = this.all.slice(0, Math.max(0, last)).findLastIndex((one) => one.who !== who || one.nth !== nth)
    return this.all
      .slice(before + 1, last + 1)
      .map((one) => this.textOf(one))
      .join(' ')
  }
  /** Whether anything was heard of the person in this talk. */
  get hasHeard(): boolean {
    return this.all.some(({ who, nth, from }) => who === 'you' && nth === this.nth && from !== null)
  }
  /** What the person said aloud last, to be put right. */
  lastHeard(): string | null {
    return this.all.findLast((one) => one.who === 'you' && one.key !== null)?.key ?? null
  }

  /** Some words more of either. */
  hears(who: Who, delta: string, from: number, to: number): void {
    for (const word of inWords(delta)) this.comes(who, word, from, to)
  }
  /** She begins to be heard: her clock is known from the first word of hers that wasn't seen yet. */
  sounds(): void {
    const next = this.hers.flatMap(({ parts, shown }) => parts.filter(({ upTo }) => upTo > shown)).at(0)
    if (next) this.begun = performance.now() - next.at
  }
  /** She was cut off: only what was heard of it was said. */
  cutsOff(): Cut {
    const [line, ...rest] = this.hers
    this.hers = []
    const never = new Set([...rest, ...(line?.shown === 0 ? [line] : [])].map(({ is }) => is.id))
    this.all = this.all.filter(({ id }) => !never.has(id))
    const is = now().live.find((one) => one.key === line?.key)
    if (!line || !is || line.shown === 0) return { last: '', at: null }
    const words = is.words.slice(0, is.shown)
    const [last = ''] = words.slice(-1)
    // All that came of it was heard, and it was a sentence by then.
    const whole = is.shown === is.words.length && rest.length === 0 && ENDS.test(last)
    const put = whole ? words : [...words.slice(0, -1), `${last.replace(/[.,;:—–-]+$/u, '')}…`]
    changes(line.key, { words: put, shown: put.length })
    const at = line.parts.findLast(({ upTo }) => upTo <= line.shown)?.at ?? null
    return { last: words.slice(-3).join(' '), at }
  }
  /** What the person said is put right by hand: it no longer grows. */
  closes(key: string): void {
    const line = [this.yours, ...this.hers].find((one) => one?.key === key)
    if (line) line.closed = true
  }
  /** It is written down by the service: what is served of it is the same as what was seen here. */
  kept({ id, who, said }: Kept, nth: number): void {
    const open = this.all.filter((one) => one.nth === nth && one.who === who && one.turn === undefined)
    const its = said
      ? open.filter(({ from }) => from !== null && from >= said.from && from <= said.to)
      : open.filter(({ from }) => from === null).slice(0, 1)
    for (const one of its) {
      one.turn = id
      if (one.key !== null) changes(one.key, { turn: id })
    }
  }
  /** The talk is over: all that came is seen. */
  ended(): void {
    for (const line of this.hers) this.grows(line, Infinity)
    this.yours = undefined
    this.hers = []
    this.begun = null
    this.goesOn()
  }
  /** When that was said, for whoever has the clock of the talk that is on; null where it was another's. */
  whenOf({ nth, from }: Said): number | null {
    return nth === this.nth ? from : null
  }
  /** Nothing of it is left. */
  empties(): void {
    this.all = []
    this.hers = []
    this.ended()
  }

  /** It is on the page from its first word that is heard, and not before: until then what she says now stands there. */
  private grows(line: Growing, upTo: number): void {
    const words = wordsOf(line.text)
    line.key ??= line.is.key = says(line.who, '', line.who === 'you' ? line.is.id : null)
    line.shown = Math.max(line.shown, Math.min(upTo, words.length))
    changes(line.key, { words, shown: line.shown, ...(line.is.turn !== undefined && { turn: line.is.turn }) })
  }
  private comes(who: Who, delta: string, from: number, to: number): void {
    let line = who === 'you' ? this.yours : this.hers.at(-1)
    if (!line || isOver(line, from, delta)) {
      if (delta.trim() === '') return
      const is = this.adds(who, null, '', { from })
      line = { key: null, is, who, text: '', parts: [], end: to, closed: false, shown: 0 }
      if (who === 'you') this.yours = line
      else this.hers.push(line)
    }
    line.text = withMore(line, delta, from)
    line.is.text = wordsOf(line.text).join(' ')
    line.end = to
    line.parts.push({ upTo: wordsOf(line.text).length, at: from, came: performance.now() })
    if (who === 'you') return this.grows(line, Infinity)
    if (line.key !== null) this.grows(line, 0)
    this.timer ??= setInterval(() => this.goesOn(), EACH)
  }
  /** Her words are seen as they are heard, and a line stays until the first word of the next is. */
  private goesOn(): void {
    const [line, next] = this.hers
    if (!line) {
      clearInterval(this.timer)
      this.timer = undefined
      return
    }
    const heard = line.parts.findLast((part) => this.isHeard(part))
    if (heard && heard.upTo > line.shown) this.grows(line, heard.upTo)
    if (line.shown < wordsOf(line.text).length || !next?.parts.slice(0, 1).some((part) => this.isHeard(part))) return
    this.hers.shift()
    this.goesOn()
  }
  private isHeard({ at, came }: Growing['parts'][number]): boolean {
    return (this.begun !== null && performance.now() >= this.begun + at) || performance.now() - came > LATEST
  }
}
const isOver = (line: Growing, from: number, next: string): boolean =>
  line.closed || from - line.end > PAUSE || (line.who === 'sophia' && endsBefore(line.text, next))
function withMore({ text, end }: Growing, delta: string, from: number): string {
  // A mark may come by itself, after a space: it is of the word before it.
  if (MARK.test(delta)) return text.trimEnd() + delta.trimStart()
  // Two sentences that came apart from each other may come without the space between them.
  const apart = from - end > 200 && /\S$/u.test(text) && /^\p{Lu}/u.test(delta)
  return text + (apart ? ` ${delta}` : delta)
}
