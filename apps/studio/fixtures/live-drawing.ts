// A drawing of an explanation is written shape by shape, each with a name, and gathered into one by a line of its own, which mostly comes last: until then
// nothing of it would be seen, though most of it is there. Here what has come so far is gathered as it comes, so that it is drawn before their eyes; and the
// line that gathers all of it, once it is there, is what counts. A line is handed on whole, as the page reads it (prototypes/board, tale.ts). Pure.

const [WIDE, TALL] = [760, 340]
const SHAPE = /^(?:Rect|Circle|Ellipse|Line|Path|Polyline|Polygon|SvgText|G)\(/u
const NAMED = /^(\$?[A-Za-z_]\w*)\s*=(?!=)\s*([\s\S]*)$/u
const GATHERS = /^Svg\(\s*\[/u
const GROUP = /^G\(\s*\[/u
const PART = /^Col\(/u
const STRINGS = /"(?:[^"\\]|\\.)*"/gu
/** What a line of the page begins with that is only said, and drawn nowhere. */
const ASIDE = /^\s*(?:\/\/|```)/u

/** What a drawing is mostly called; and what it is used by. */
const SEEN = /draw|scene|svg|fig|diagram|pic|view|visual|illus|graph|map/iu
const USED = /control|slider|switch|choice|toggle|select|input|button/iu

/** Every bracket that is opened in it is closed again. */
function isWhole(text: string): boolean {
  let open = 0
  for (const sign of text.replaceAll(STRINGS, '""')) {
    if ('([{'.includes(sign)) open += 1
    else if (')]}'.includes(sign)) open -= 1
  }
  return open <= 0 && !text.replaceAll(STRINGS, '').includes('"')
}
/** The things of a list that are whole by now, up to its end or as far as it is written; `from` is after its bracket. */
export function thingsOf(text: string, from: number): readonly string[] {
  const all: string[] = []
  let [open, begins, isText] = [0, from, false]
  for (let i = from; i < text.length; i += 1) {
    const sign = text.charAt(i)
    if (isText) {
      if (sign === '\\') i += 1
      else if (sign === '"') isText = false
      continue
    }
    if (sign === '"') isText = true
    else if ('([{'.includes(sign)) open += 1
    else if (open === 0 && (sign === ',' || sign === ']')) {
      all.push(text.slice(begins, i).trim())
      begins = i + 1
      if (sign === ']') break
    } else if (')]}'.includes(sign)) open -= 1
  }
  return all.filter(Boolean)
}
/** The names of other lines it needs. */
function needs(value: string): readonly string[] {
  const own = [...value.matchAll(/@Each\([^"]*"(\w+)"/gu)].map(([, name]) => name)
  const bare = value.replaceAll(STRINGS, '""')
  return [...bare.matchAll(/(?<![\w.@$])(\$?[A-Za-z_]\w*)(?!\w*\s*[:(])/gu)]
    .flatMap(([, name]) => name ?? [])
    .filter((name) => !['true', 'false', 'null', ...own].includes(name))
}
/** It is drawn round a point of its own, to be put somewhere by another: seen by itself it would lie in the corner. */
function isLoose(value: string): boolean {
  if (/translate\(/u.test(value)) return false
  const at = [...value.matchAll(STRINGS)].map(([text]) => text.slice(1, -1)).filter((text) => !/[a-z]/u.test(text))
  return at.some((text) => /(?:^|[\sA-Z,])-\d/u.test(text)) || /[(,]\s*-\d/u.test(value.replaceAll(STRINGS, '""'))
}

/** The ground of a drawing, by how wide and how high it is. */
const sizeOf = (shape = ''): RegExpExecArray | null => /^Rect\(\s*0\s*,\s*0\s*,\s*(\d+)\s*,\s*(\d+)/u.exec(shape)
/** It lies where it is seen: whatever is put somewhere as a whole is drawn round the corner, and how far it goes from there is written last. */
const OFF = 60
function isPlaced(thing: string): boolean {
  const at = /^\w+\(\s*"?\s*M?\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/u.exec(thing)
  return at !== null && Number(at[1]) >= OFF && Number(at[2]) >= OFF
}

export interface Drawn {
  /** What is on it so far, by the names they have. */
  has: readonly string[]
  /** The one that is being written. */
  at: string | null
  /** The line that gathers all of it is there. */
  isWhole: boolean
  /** There is a part of the page that waits for it, and nothing of it yet. */
  isAwaited: boolean
  /** How many of the page are there before it. */
  before: number
}
const NOTHING: Drawn = { has: [], at: null, isWhole: false, isAwaited: false, before: 0 }
/** The things a drawing is made of, by name where they have one, in the order they lie on it: for each drawing of a page. */
export const drawingsOf = (code: string): readonly (readonly string[])[] =>
  tidy(code)
    .split('\n')
    .flatMap((line) => {
      const value = NAMED.exec(line)?.[2] ?? ''
      const from = GATHERS.exec(value)?.[0].length
      return from === undefined ? [] : [thingsOf(value, from)]
    })

export class Drawing {
  /** What came after the last line that was whole. */
  private left = ''
  /** A shape, or the drawing, whose brackets are still open. */
  private held = ''
  private readonly all = new Map<string, string>()
  private readonly shapes = new Map<string, string>()
  private parts: readonly string[] = []
  private last = ''
  private sees: Drawn = NOTHING
  /** How many are whole. */
  private many = 0
  get drawn(): Drawn {
    return this.sees
  }

  /** Some more of the page came; given back is what the page is to have of it. */
  takes(some: string): string {
    this.left += some
    const lines = this.left.split('\n')
    this.left = lines.pop() ?? ''
    const page = lines.map((line) => this.line(line)).join('') + this.soFar()
    this.awaits()
    return page
  }
  private awaits(): void {
    const part = this.partOf()
    const isAwaited = part !== null && this.all.has(part) && this.shapes.size === 0
    if (isAwaited !== this.sees.isAwaited)
      this.sees = isAwaited ? { ...NOTHING, isAwaited, before: this.many } : { ...this.sees, isAwaited }
  }
  /** That was all of it. */
  ends(): string {
    const rest = [this.held, this.left].filter(Boolean).join('\n')
    this.held = this.left = ''
    return rest === '' ? '' : `${rest}\n`
  }

  private line(line: string): string {
    if (this.held !== '') {
      this.held += `\n${line}`
      return isWhole(this.held) ? this.takesHeld() : ''
    }
    const [, name = '', value = ''] = (!ASIDE.test(line) && NAMED.exec(line)) || []
    if (name === '') return `${line}\n`
    if (SHAPE.test(value) || GATHERS.test(value)) {
      this.held = line
      return isWhole(line) ? this.takesHeld() : ''
    }
    this.all.set(name, value)
    if (name === 'root') this.parts = needs(value)
    return `${line}\n`
  }
  private takesHeld(): string {
    const line = this.held
    this.held = ''
    const [, name = '', value = ''] = NAMED.exec(line) ?? []
    this.all.set(name, value)
    if (GATHERS.test(value)) return `${line}\n${this.isDrawn(name)}`
    this.shapes.set(name, value)
    return `${line}\n${this.gathers()}`
  }
  /** That one is whole. Where the part it is for isn't written yet, it is all there is of that so far. */
  private isDrawn(name: string): string {
    const part = this.partOf()
    const isAsked = [...this.all.values()].some((value) => PART.test(value) && needs(value).includes(name))
    this.sees = { has: this.top().map(([is]) => is), at: null, isWhole: true, isAwaited: false, before: this.many }
    this.many += 1
    this.shapes.clear()
    this.last = ''
    return !isAsked && part !== null && !this.all.has(part) ? `${part} = Col([${name}])\n` : ''
  }

  /** Those that are part of no other, with all they need. */
  private top(): readonly (readonly [string, string])[] {
    const inOthers = new Set([...this.shapes.values()].flatMap(needs))
    return [...this.shapes].filter(
      ([name, value]) =>
        !inOthers.has(name) &&
        !isLoose(value) &&
        needs(value).every((one) => this.all.has(one) || this.all.has(`$${one}`)),
    )
  }
  /** The part of the page that is written now: the first of them that isn't there, or that still waits for something. */
  private partOf(): string | null {
    return this.parts.find((name) => this.waitsFor(name) !== '') ?? null
  }
  /** What it is still without: '' for nothing. */
  private waitsFor(part: string): string {
    const is = this.all.get(part)
    if (is === undefined) return part
    if (!PART.test(is)) return ''
    const open = needs(is).filter((name) => !this.all.has(name) && !USED.test(name))
    return open.find((name) => SEEN.test(name)) ?? open.at(-1) ?? ''
  }
  private gathers(inline: readonly string[] = []): string {
    const part = this.partOf()
    // What is there already stays there while the line that gathers all of it is written.
    const used = new Set(inline.flatMap(needs))
    const things = [...inline, ...this.top().flatMap(([name]) => (used.has(name) ? [] : name))]
    if (part === null || things.length === 0) return ''
    const name = this.waitsFor(part)
    const box = this.boxOf(inline)
    // The part itself isn't there yet: the drawing is all of it, under a name nobody else has.
    const own = name === part ? 'soFar' : name
    const line = `${own} = Svg([${things.join(',')}],"${box}")\n${own === name ? '' : `${part} = Col([${own}])\n`}`
    this.sees = { ...NOTHING, has: things.filter((is) => /^\w+$/u.test(is)), before: this.many }
    if (line === this.last) return ''
    this.last = line
    return line
  }
  /** How large it is is said last: until then it is as large as the ground it was begun with, or as they mostly are. */
  private boxOf(inline: readonly string[]): string {
    const [first] = this.shapes.values()
    const is = [sizeOf(first), sizeOf(inline[0])].find((one, i) => Number(one?.[1]) >= WIDE * (i === 0 ? 0.4 : 0.7))
    return `0 0 ${is?.[1] ?? String(WIDE)} ${is?.[2] ?? String(TALL)}`
  }
  /** Of a drawing that is written in one line, what of that is there; and which shape is being written. */
  private soFar(): string {
    const [, name = '', value = ''] = NAMED.exec([this.held, this.left].filter(Boolean).join('\n')) ?? []
    if (SHAPE.test(value)) this.sees = { ...this.sees, at: name, isWhole: false }
    if (GROUP.test(value)) return this.someOf(name, value)
    const from = GATHERS.exec(value)?.[0].length
    if (from === undefined) return ''
    const things = thingsOf(value, from)
    return this.gathers(things.filter((one) => needs(one).every((is) => this.all.has(is))))
  }
  /** Of a figure of many shapes what is there of it so far, where it lies where it will. */
  private someOf(name: string, value: string): string {
    const things = thingsOf(value, GROUP.exec(value)?.[0].length ?? 0)
    const some = `G([${things.join(',')}])`
    if (things.length === 0 || this.shapes.get(name) === some || !things.every(isPlaced)) return ''
    if (isLoose(some) || !needs(some).every((is) => this.all.has(is))) return ''
    this.shapes.set(name, some)
    this.all.set(name, some)
    // What gathers them is the same, and has it from here.
    this.last = ''
    const { at } = this.sees
    const line = `${name} = ${some}\n${this.gathers()}`
    this.sees = { ...this.sees, at }
    return line
  }
}

/** Of a line that was written more than once only the last counts: the others are taken out, so that nobody has to read them again. */
export function tidy(code: string): string {
  const all: { name: string; text: string }[] = []
  for (const line of code.split('\n')) {
    const name = NAMED.exec(line)?.[1]
    const last = all.at(-1)
    if (name === undefined && last) last.text += `\n${line}`
    else all.push({ name: name ?? '', text: line })
  }
  const kept = all.filter(({ name }, i) => name === '' || all.findLastIndex((one) => one.name === name) === i)
  return kept
    .filter(({ name }) => name !== 'soFar')
    .map(({ text }) => text)
    .join('\n')
}
