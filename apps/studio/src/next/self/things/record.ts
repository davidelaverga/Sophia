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
/** Where something is from, and when it was read. `id` is what a text cites it by; what is no page of the web, such as a paper of the project, has no address. */
export interface SourceIs {
  id: string | null
  name: string
  url: string | null
  at: string | null
}
/** What can be taken along as it is: a PDF, a PowerPoint. */
export interface FileIs {
  name: string
  url: string
}
/**
 * Exactly which one a version is, as the service names it: the same fields as an artifact has in SC1-GOAL/1. The page reads nothing out of it. It gives it back with
 * all that is done with that version, and the service sees to whether that may be.
 */
export interface RefIs {
  id: string
  revision: string
  selection: string | null
  sourceSha: string | null
  candidateSha: string | null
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
  /** What was read, in its order. */
  sources: readonly SourceIs[]
  /** The same as it was laid out to be printed. */
  file: FileIs | null
}
/** Slides one after another. Each keeps its id from one version to the next. */
export interface DeckIs {
  title: string
  slides: readonly {
    id: string
    title: string
    /** What it says besides, where there is no picture of it, and for whoever is read to. */
    says: string | null
    picture: { url: string; sha256: string } | null
  }[]
  file: FileIs | null
}
/** How something could look: a painting of each, and the one that is taken. One that couldn't be painted is there with why. */
export interface WaysIs {
  ways: readonly {
    id: string
    name: string
    says: string
    picture: { url: string; sha256: string } | null
    /** Why there is no picture of it; null while it is painted, and once it is there. */
    failed: string | null
  }[]
  taken: string | null
}
interface LearningPart {
  id: string
  title: string
}
/** Something is set to one of a few steps, and what comes of it is seen. */
export interface LearningControl extends LearningPart {
  kind: 'control'
  measure: string
  unit: string
  steps: readonly { label: string; value: number; note: string }[]
}
/** All of the steps at once, once one asks to see them; `reason` is why that helps. */
export interface LearningVisual extends LearningPart {
  kind: 'visual'
  mode: 'bars' | 'table'
  reason: string
}
export interface LearningLesson extends LearningPart {
  kind: 'lesson'
  text: string
}
export interface LearningIs {
  title: string
  parts: readonly (LearningControl | LearningVisual | LearningLesson)[]
  /** `sequence` is how often it was used: what is done says on which it was. */
  state: { step: number; visual: string | null; sequence: number }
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
  ref: RefIs | null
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
export type DeckRecord = Kept<'deck', DeckIs>
export type LearningRecord = Kept<'learning', LearningIs>
export type WaysRecord = Kept<'ways', WaysIs>
export type ThingRecord =
  OptionsRecord | WorksRecord | ExplainsRecord | ReportRecord | ReadyRecord | DeckRecord | LearningRecord | WaysRecord

export type VersionOf = ThingRecord['versions'][number]['is']

/* ── What was done with it ── */
export type Did =
  | { is: 'set'; control: string; value: string | number; was: string | number | null }
  | { is: 'press'; control: string }
  | { is: 'choose'; option: string }
  /** Another part of it is looked at, or asked for: of a subject, of a lesson, or a slide. */
  | { is: 'part'; part: string }
  /** That version is to be the last one again. */
  | { is: 'back'; to: number }
/** Told where it came to rest, and not at every step on the way. */
export interface Touched {
  thing: string
  /** The version it was done on, the first being 0, and exactly which one that is. */
  version: number
  ref: RefIs | null
  /** One more each time, for each thing: the newest is how it is. */
  seq: number
  /** By whose hand it looked to be here. Whether they may is for the service to find out for itself. */
  by: Who
  at: string
  did: Did
  /** What it says of itself after that. */
  state: unknown
}

/* ── Whether it is one ── */
const kindOf = (is: unknown): unknown => (typeof is === 'object' && is !== null && 'kind' in is ? is.kind : undefined)
const [WORD, LINE, MANY, MOST, REPORT] = [120, 600, 24, 200, 60_000]
const url: Check = text(2000, { ok: (is) => /^https?:\/\//u.test(is), says: 'an address that begins with http' })
const line = text(LINE)
const word = text(WORD)
const checked = record({
  state: oneOf(['running', 'passed', 'partial', 'failed']),
  tried: list(line, MANY),
  left: list(line, MANY),
})
const source = record({ id: orNull(word), name: line, url: orNull(url), at: orNull(instant) })
const file = record({ name: line, url })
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
const report = record({ asked: line, text: text(REPORT), sources: list(source, MANY), file: orNull(file) })
const picture = record({ url, sha256 })
const slide = record({ id: word, title: line, says: orNull(text(LINE * 2)), picture: orNull(picture) })
const deck = record({ title: line, slides: list(slide, 60, { min: 1 }), file: orNull(file) })
const ways = record({
  ways: list(record({ id: word, name: word, says: line, picture: orNull(picture), failed: orNull(line) }), 6, {
    min: 1,
  }),
  taken: orNull(word),
})
const amount: Check = (value, at, problems) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) problems.push(`${at}: a number`)
}
const step = record({ label: word, value: amount, note: text(LINE) })
const part = { id: word, title: line }
const PARTS: Readonly<Record<string, Check>> = {
  control: record({
    ...part,
    kind: exactly('control'),
    measure: word,
    unit: word,
    steps: list(step, MANY, { min: 2 }),
  }),
  visual: record({ ...part, kind: exactly('visual'), mode: oneOf(['bars', 'table']), reason: line }),
  lesson: record({ ...part, kind: exactly('lesson'), text: text(LINE * 4) }),
}
const learning = record({
  title: line,
  parts: list(
    (value, at, problems) => {
      const kind = kindOf(value)
      const check = typeof kind === 'string' ? PARTS[kind] : undefined
      if (check) check(value, at, problems)
      else problems.push(`${at}.kind: one of ${Object.keys(PARTS).join(', ')}`)
    },
    MANY,
    { min: 1 },
  ),
  state: record({ step: whole(0), visual: orNull(word), sequence: whole(0) }),
  sources: list(source, MANY),
})
/** An id as SC1-GOAL/1 has them. */
const opaque = text(256, { ok: (is) => /^[a-zA-Z0-9][\w.:/@-]*$/u.test(is), says: 'an id without spaces' })
const ref = record({
  id: opaque,
  revision: opaque,
  selection: orNull(opaque),
  sourceSha: orNull(opaque),
  candidateSha: orNull(opaque),
})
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
      record({ by: oneOf(['you', 'sophia']), what: line, at: instant, is, check: orNull(checked), ref: orNull(ref) }),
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
  deck: kept('deck', deck),
  learning: kept('learning', learning),
  ways: kept('ways', ways),
}

/* What only holds between its parts. */
const areOwn = (ids: readonly string[], at: string): string[] =>
  new Set(ids).size === ids.length ? [] : [`${at}: each its own id`]
const isOne = (id: string | null, all: readonly { id: string }[], at: string, of: string): string[] =>
  id === null || all.some((one) => one.id === id) ? [] : [`${at}: the id of one of ${of}`]
const betweenOptions = ({ asks, options: all, taken }: OptionsIs, at: string): string[] => [
  ...all.flatMap(({ says }, i) =>
    says.length === asks.length ? [] : [`${at}.options[${String(i)}].says: one for each of asks, or null`],
  ),
  ...areOwn(
    all.map(({ id }) => id),
    `${at}.options`,
  ),
  ...isOne(taken, all, `${at}.taken`, 'options'),
]
function betweenLearning({ parts, state }: LearningIs, at: string): string[] {
  const control = parts.find((one) => one.kind === 'control')
  const visuals = parts.filter((one) => one.kind === 'visual')
  return [
    ...areOwn(
      parts.map(({ id }) => id),
      `${at}.parts`,
    ),
    ...(control && state.step < control.steps.length ? [] : [`${at}.state.step: one of the steps of its control`]),
    ...isOne(state.visual, visuals, `${at}.state.visual`, 'its visuals'),
  ]
}
function betweenWays({ ways: all, taken }: WaysIs, at: string): string[] {
  const own = areOwn(
    all.map(({ id }) => id),
    `${at}.ways`,
  )
  // Nothing can be built from what isn't painted.
  const isThere = all.some((one) => one.id === taken && one.picture !== null)
  return [...own, ...(taken === null || isThere ? [] : [`${at}.taken: the id of one of ways, which is painted`])]
}
function between(version: VersionOf, at: string): string[] {
  if ('asks' in version) return betweenOptions(version, at)
  if ('slides' in version)
    return areOwn(
      version.slides.map(({ id }) => id),
      `${at}.slides`,
    )
  if ('ways' in version) return betweenWays(version, at)
  if ('state' in version) return betweenLearning(version, at)
  return 'part' in version ? isOne(version.part, version.parts, `${at}.part`, 'parts') : []
}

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
  return is.versions.flatMap((one, i) => between(one.is, `versions[${String(i)}].is`))
}
export function recordOf(is: unknown): ThingRecord {
  const wrong = wrongWith(is)
  if (wrong.length > 0 || !isShaped(is)) throw new Error(`This record can’t be laid on the table. ${wrong.join('; ')}`)
  return is
}
