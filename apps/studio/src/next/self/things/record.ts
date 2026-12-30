// Something she made, as a service keeps it (docs/plans/real-results.md): plain data, and nothing that only lives on this page. from-record.ts lays it on the
// table. A record that isn't as it has to be isn't laid there at all, and what is wrong with it is named by where it is.
import {
  exactly,
  instant,
  list,
  oneOf,
  orNull,
  problemsOf,
  record,
  text,
  whole,
  type Check,
} from '../../../api/shape.ts'
import type { Rests, Who } from '../types.ts'

/** Whether what it does was tried, what of it, and what is left: not done, or not right. */
export interface CheckIs {
  state: 'running' | 'passed' | 'partial' | 'failed'
  tried: readonly string[]
  left: readonly string[]
}
/** A page that says so, and when it was read. */
export interface SourceIs {
  name: string
  url: string
  at: string | null
}
export interface OptionIs {
  id: string
  name: string
  /** What it answers to each of the questions, in their order; null where that wasn’t found. */
  says: readonly (string | null)[]
  /** What it has that the others don’t. */
  best: string | null
  /** What of all they wanted it doesn’t meet. */
  but: string | null
  picture: string | null
  source: SourceIs | null
}
export interface OptionsIs {
  title: string
  asks: readonly string[]
  options: readonly OptionIs[]
  /** What is true of all of them, said once under them. */
  from: string | null
  /** The one they took. */
  taken: string | null
}
/** A page she built, exactly the one that was meant, and how it looked where it was tried. */
export interface PageIs {
  /** `size` is the one it was laid out for; null where it goes along with any width, as on a phone. */
  page: { url: string; sha256: string; size: { width: number; height: number } | null }
  shot: string | null
}

/** Something explained on a page of its own, and all there is of that subject. */
export interface ExplainsIs extends PageIs {
  parts: readonly { id: string; name: string }[]
  /** The part that is on that page; null where it is all of it at once. */
  part: string | null
  /** What it rests on, said under it. */
  from: string | null
}
export interface ReportTextIs {
  asked: string
  /** In Markdown: its answer first, and then each part under a heading. Nothing in it is run. */
  text: string
  /** The pages that were read, in their order. */
  sources: readonly SourceIs[]
}
/** What another one can go on from. */
export interface PackageIs {
  title: string
  goal: string | null
  pictures: readonly { id: string; name: string; says: string | null; url: string }[]
  lists: readonly { name: string; items: readonly string[] }[]
  /** `url` is where all of it is taken from, as one file. */
  folder: { name: string; files: readonly { name: string; says: string }[]; url: string | null }
}

export interface VersionIs<Is> {
  by: Who
  /** What it is, or what is another in it, in few words. */
  what: string
  at: string
  is: Is
  /** Null where there is nothing to try. */
  check: CheckIs | null
}
interface Kept<Kind extends string, Is> {
  schema: 1
  kind: Kind
  id: string
  name: string
  /** The last one is how it is now. */
  versions: readonly VersionIs<Is>[]
  rests: Rests | null
}
export type OptionsRecord = Kept<'options', OptionsIs>
export type WorksRecord = Kept<'works', PageIs>
export type ExplainsRecord = Kept<'explains', ExplainsIs>
export type ReportRecord = Kept<'report', ReportTextIs>
export type ReadyRecord = Kept<'ready', PackageIs>
export type ThingRecord = OptionsRecord | WorksRecord | ExplainsRecord | ReportRecord | ReadyRecord

/* ── What was done with it ── */
export type Did =
  | { is: 'set'; control: string; value: string | number; was: string | number | null }
  | { is: 'press'; control: string }
  | { is: 'choose'; option: string }
  /** Another part of the subject is asked for. */
  | { is: 'part'; part: string }
  /** That version is to be the last one again. */
  | { is: 'back'; to: number }
/** Told where it came to rest, and not at every step on the way. */
export interface Touched {
  thing: string
  /** The version it was done on, the first being 0. */
  version: number
  /** One more each time, for each thing: the newest is how it is. */
  seq: number
  by: Who
  at: string
  did: Did
  /** What it says of itself after that. */
  state: unknown
}

/* ── Whether it is one ── */
const [WORD, LINE, MANY, MOST, REPORT] = [120, 600, 24, 200, 60_000]
const url: Check = text(2000, { ok: (is) => /^https?:\/\//u.test(is), says: 'an address that begins with http' })
const line = text(LINE)
const word = text(WORD)
const checked = record({
  state: oneOf(['running', 'passed', 'partial', 'failed']),
  tried: list(line, MANY),
  left: list(line, MANY),
})
const source = record({ name: line, url, at: orNull(instant) })
const option = record({
  id: word,
  name: text(LINE),
  says: list(orNull(line), 8),
  best: orNull(line),
  but: orNull(line),
  picture: orNull(url),
  source: orNull(source),
})
const options = record({
  title: line,
  asks: list(word, 8),
  options: list(option, 6, { min: 1 }),
  from: orNull(line),
  taken: orNull(word),
})
const sha256 = text(64, { ok: (is) => /^[0-9a-f]{64}$/u.test(is), says: '64 small hexadecimal digits' })
const size = record({ width: whole(200), height: whole(200) })
const paged = { page: record({ url, sha256, size: orNull(size) }), shot: orNull(url) }
const page = record(paged)
const explains = record({
  ...paged,
  parts: list(record({ id: word, name: word }), MANY),
  part: orNull(word),
  from: orNull(line),
})
const report = record({ asked: line, text: text(REPORT), sources: list(source, MANY) })
const ready = record({
  title: line,
  goal: orNull(line),
  pictures: list(record({ id: word, name: word, says: orNull(line), url }), 12),
  lists: list(record({ name: word, items: list(text(LINE * 2), MANY, { min: 1 }) }), 8),
  folder: record({ name: word, files: list(record({ name: word, says: line }), MANY), url: orNull(url) }),
})
const kept = (kind: string, is: Check): Check =>
  record({
    schema: (value, at, problems) => {
      if (value !== 1) problems.push(`${at}: 1`)
    },
    kind: exactly(kind),
    id: word,
    name: line,
    versions: list(
      record({ by: oneOf(['you', 'sophia']), what: line, at: instant, is, check: orNull(checked) }),
      MOST,
      { min: 1 },
    ),
    rests: orNull(oneOf(['unfinished', 'later', 'unsaved'])),
  })
const KINDS: Readonly<Record<string, Check>> = {
  options: kept('options', options),
  works: kept('works', page),
  explains: kept('explains', explains),
  report: kept('report', report),
  ready: kept('ready', ready),
}

/** What only holds between its parts. */
function betweenParts({ asks, options: all, taken }: OptionsIs, at: string): string[] {
  const ids = all.map(({ id }) => id)
  return [
    ...all.flatMap(({ says }, i) =>
      says.length === asks.length ? [] : [`${at}.options[${String(i)}].says: one for each of asks, or null`],
    ),
    ...(new Set(ids).size === ids.length ? [] : [`${at}.options: each its own id`]),
    ...(taken === null || ids.includes(taken) ? [] : [`${at}.taken: the id of one of options`]),
  ]
}
const kindOf = (is: unknown): unknown => (typeof is === 'object' && is !== null && 'kind' in is ? is.kind : undefined)

function shapeOf(is: unknown): readonly string[] {
  const kind = kindOf(is)
  const check = typeof kind === 'string' ? KINDS[kind] : undefined
  if (!check) return [`kind: one of ${Object.keys(KINDS).join(', ')}`]
  return problemsOf(check, is, '').map((one) => one.replace(/^\./u, ''))
}
const isShaped = (is: unknown): is is ThingRecord => shapeOf(is).length === 0
/** All that is wrong with it, each by where it is; nothing where it can be laid on the table. */
export function wrongWith(is: unknown): readonly string[] {
  if (!isShaped(is)) return shapeOf(is)
  if (is.kind === 'options') return is.versions.flatMap((one, i) => betweenParts(one.is, `versions[${String(i)}].is`))
  if (is.kind !== 'explains') return []
  return is.versions.flatMap(({ is: { part, parts } }, i) =>
    part === null || parts.some(({ id }) => id === part)
      ? []
      : [`versions[${String(i)}].is.part: the id of one of parts`],
  )
}
export function recordOf(is: unknown): ThingRecord {
  const wrong = wrongWith(is)
  if (wrong.length > 0 || !isShaped(is)) throw new Error(`This record can’t be laid on the table. ${wrong.join('; ')}`)
  return is
}
