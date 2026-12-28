// Something Sophia makes, on the board of the room (docs/plans/made-on-the-board.md): at the left what it is, how it stands and what can be
// done; at the right what was asked, which becomes the thing (on-sheet.ts), and what is pointed at on that (over-sheet.ts). Used, it has the
// board to itself. In the board's own pixels. Pure.
import type { Box, Measure, Page, Row, Size, Word } from '../set/ink.ts'
import { column, type On } from './column.ts'
import { against, allTicked, canAdd, canWrite, LIST, lineKey, NEW_LINE, type Doing, type Shown } from './doing.ts'
import { isBook, isNarrow, laidOn, LEFT, partOf, scaled, sheetOn, type Rect } from './laid.ts'
import {
  isUnderWay,
  moreOf,
  pastSays,
  pressesOf,
  saysOf,
  stepsOf,
  stepWord,
  type Making,
  type StepIs,
  type Tone,
} from './making.ts'
import { checks, comments } from './said-of-it.ts'
import { asked, flow, named, papers, pictures, placed, readings, wipes, type Sheet } from './on-sheet.ts'
import { hands, layers, NOTHING, notes, others, picks, turning, versions, wiped, type Layer } from './over-sheet.ts'

const AT = { title: 52, track: 170, presses: 202 }
const TRACK = { gap: 5, h: 5, label: 11.5 }
const INKS: Readonly<Record<Tone, Word['ink']>> = { soft: 'soft', hers: 'hers', good: 'good', warm: 'you' }

/** What is said of it, or of the version before that is looked at. */
export function toldOf(m: Making, doing: Doing, now: number) {
  const { is, version, ticked } = doing
  if (is === 'past' && version !== null) return pastSays(m, version)
  if (is === 'checks') {
    const seen = `${String(ticked.length)} of ${String(m.lines.length)} seen. Press each one you see in it`
    const more = allTicked(m, doing) ? 'All of it. Approved, it is kept in Knowledge' : seen
    return { is: 'Is what was asked for there?', more, tone: 'soft' } as const
  }
  return { ...saysOf(m, now), more: moreOf(m, now) }
}
/** What it is and how it stands; and where that ends. */
function told(m: Making, { doing, now }: Shown, on: On): { words: Word[]; to: number } {
  const { s } = on
  const [x, w, says] = [LEFT.x * s, LEFT.w * s, toldOf(m, doing, now)]
  const called = { x, y: AT.title * s, w, size: 20 * s, weight: 600, ink: 'ink', most: 2 } as const
  const title = column('made title', m.title, called, on)
  const how = { x, y: title.to + 5 * s, w, size: 13.5 * s, ink: INKS[says.tone], most: 2 }
  const is = column('made is', says.is, how, on)
  if (!says.more) return { words: [...title.words, ...is.words], to: is.to }
  // While she works her light is over the step it is at, and that is where it always is (lightOn).
  const most = isUnderWay(m) ? 2 : 4
  const rest = { x, y: is.to + 3 * s, w, size: 12 * s, ink: 'soft', most } as const
  const more = column('made more', says.more, rest, on)
  return { words: [...title.words, ...is.words, ...more.words], to: more.to }
}

const FILLS: Readonly<Record<StepIs, NonNullable<Box['fill']>>> = {
  done: 'hers',
  now: 'track',
  next: 'track',
  broke: 'you',
  left: 'soft',
}

const stepBox = (i: number, s: number): Rect => {
  const w = (LEFT.w - TRACK.gap * 3) / 4
  return { x: (LEFT.x + i * (w + TRACK.gap)) * s, y: AT.track * s, w: w * s, h: TRACK.h * s }
}

/** Four steps: behind it, where it is, and to come. The one it is at isn't filled: her light goes over it (lightOn). */
function track(m: Making, { s }: On, down: number): Layer {
  const steps = stepsOf(m)
  return {
    rows: [],
    boxes: steps.map(({ step, is }, i): Box => {
      const at = stepBox(i, s)
      return { id: `step ${step}`, ...at, y: at.y + down, r: 3 * s, fill: FILLS[is] }
    }),
    words: steps.map(({ step, is }, i): Word => {
      const { x, y } = stepBox(i, s)
      const ink = is === 'broke' ? 'you' : is === 'now' ? 'ink' : 'soft'
      const at = { x, y: y + down + (TRACK.h + 14) * s, size: TRACK.label * s }
      return { id: `step ${step} name`, text: stepWord(m, step), ...at, weight: is === 'now' ? 600 : 500, ink }
    }),
  }
}

const lookFor = (key: string, over: string | null): Row['look'] => (key === over ? 'over' : 'rests')

/** What there is to press for what is done with it now. */
export function choices(m: Making, doing: Doing): readonly { act: string; label: string; first: boolean }[] {
  const { is } = doing
  if (is === 'rests' || is === 'writes') return pressesOf(m)
  const [done, now] = [{ act: 'rest', label: 'Done', first: true }, `version ${String(m.version ?? 1)}`]
  if (is === 'checks') {
    const later = { act: 'rest', label: 'Not now', first: false }
    return allTicked(m, doing) ? [{ act: 'approves', label: `Approve ${now}`, first: true }, later] : [later]
  }
  if (is !== 'past') return [done]
  return [
    { act: 'against', label: `Compare with ${now}`, first: true },
    { act: 'rest', label: `Back to ${now}`, first: false },
  ]
}
/** Round its words, and from each to the next: the longest two there are beside each other fit on one line, and all of them on two. */
const PRESS = { pad: 22, gap: 6 }
/** From its left; what the line has no room for is under the rest. */
function presses(m: Making, { doing, over }: Shown, { s, measure }: On, down: number): Layer {
  const size = 13.5 * s
  let [x, y] = [LEFT.x * s, AT.presses * s + down]
  return layers(
    // What changed is seen from the versions, on the sheet's own edge.
    choices(m, doing)
      .filter(({ act }) => act !== 'compare')
      .map(({ act, label, first }): Layer => {
        const w = measure(label, size, 500) + PRESS.pad * s
        if (x + w > (LEFT.x + LEFT.w) * s + 2) [x, y] = [LEFT.x * s, y + 38 * s]
        const look = lookFor(act, over)
        const at = { x, y, w, h: 32 * s }
        x += w + PRESS.gap * s
        const ink = first || look !== 'rests' ? 'on' : 'ink'
        const middle = { x: at.x + w / 2, y: y + 20.6 * s, from: 'middle' } as const
        return {
          boxes: [],
          rows: [{ key: act, ...at, kind: first ? 'first' : 'choice', look }],
          words: [{ id: `press ${act}`, text: label, ...middle, size, weight: 500, ink }],
        }
      }),
  )
}

/** The way back to all the room knows; and an invented run is called what it is. */
function head({ simulated }: Making, over: string | null, { s }: On): Layer {
  const ink = over === LIST ? 'ink' : 'soft'
  const back: Word = { id: 'made back', text: 'Back', x: LEFT.x * s, y: 35 * s, size: 13.5 * s, weight: 500, ink }
  const right = { x: (LEFT.x + LEFT.w) * s, y: 35 * s, from: 'end' } as const
  const is: Word = { id: 'made simulated', text: 'Simulated', ...right, size: 11.5 * s, weight: 500, ink: 'soft' }
  const row: Row = { key: LIST, x: 14 * s, y: 14 * s, w: 58 * s, h: 30 * s, kind: 'line', look: lookFor(LIST, over) }
  return { words: simulated ? [back, is] : [back], rows: [row], boxes: [] }
}

/** At the left: what it is, how it stands and what can be done. A phone has that on its page. Where a lot is said the steps are under it, and
 * what is pressed under those. */
function beside(m: Making, shown: Shown, on: On): Layer {
  const { words, to } = told(m, shown, on)
  const down = Math.max(0, to + 8 * on.s - AT.track * on.s)
  return layers([
    head(m, shown.over, on),
    { words, rows: [], boxes: [] },
    track(m, on, down),
    presses(m, shown, on, down),
  ])
}

/** While they can still be changed each line is pressed for that, and one more can be said. */
function lineRows(on: Sheet, words: readonly Word[]): Layer {
  const { m, doing, over, sheet, s } = on
  if (!canWrite(m)) return NOTHING
  const row = (id: string, y: number, h: number): Row => {
    const [key, written] = [lineKey(id), doing.is === 'writes' && doing.place === id]
    const at = { x: sheet.x + 14 * s, y, w: sheet.w - 22 * s, h }
    return { key, ...at, kind: 'line', look: written ? 'over' : lookFor(key, over) }
  }
  const rows = m.lines.flatMap((line): Row[] => {
    const own = words.filter((w) => w.id.startsWith(`asked ${line.id} `))
    const [first, last] = [own[0], own.at(-1)]
    return first && last ? [row(line.id, first.y - 23 * s, last.y - first.y + 33 * s)] : []
  })
  if (!canAdd(m)) return { words: [], rows, boxes: [] }
  const y = (words.at(-1)?.y ?? sheet.y) + 41 * s
  const ink = over === lineKey(NEW_LINE) ? 'ink' : 'soft'
  return {
    boxes: [],
    words: [{ id: 'asked more', text: 'Add a line', x: sheet.x + 26 * s, y, size: 14 * s, weight: 500, ink }],
    rows: [...rows, row(NEW_LINE, y - 20 * s, 30 * s)],
  }
}

/** How long it takes to come to be; what else is done with it goes as the rest of the board does. */
const BECOMES = 1700
/** The pages of a report are gathered into a book. */
const GATHERS = 900
function takesOf(m: Making, { is }: Doing): Pick<Page, 'takes'> {
  if (isUnderWay(m)) return { takes: BECOMES }
  return isBook(m) && is === 'rests' ? { takes: GATHERS } : {}
}

/** A version before is seen as that one was. */
function asSeen(m: Making, { is, version }: Doing): Making {
  const was = is === 'past' ? m.past.find((p) => p.version === version) : undefined
  return was ? { ...m, leaves: was.leaves, hands: [] } : m
}
/** What there is of it at this size, with what the person does. */
export function sheetFor(
  own: Making,
  { doing, over }: Pick<Shown, 'doing' | 'over'>,
  size: Size,
  measure: Measure,
): Sheet {
  const m = asSeen(own, doing)
  const sheet = sheetOn(size, doing.is === 'uses')
  return { m, doing, over, s: scaled(size), measure, sheet, laid: laidOn(m, doing, size), narrow: isNarrow(size) }
}

/** Over the sheet: what is pointed at or picked, what waits for a version, and who is at it; or the one before, and where that ends. */
function overIt(on: Sheet, at: Rect | null): Layer {
  const was = against(on.m, on.doing)
  if (on.doing.is === 'compares' && was && at) return wiped(on, at, was.version)
  return layers([picks(on), notes(on), comments(on), checks(on), ...(on.doing.is === 'checks' ? [] : [hands(on)])])
}

/** What is there besides the thing itself, on a board that has room for that, while it isn't used. */
function round(on: Sheet, shown: Shown, lines: readonly Word[]) {
  const { m, doing } = on
  if (doing.is === 'uses') return { left: NOTHING, tops: NOTHING, waits: others([], on) }
  return {
    left: layers([beside(m, shown, on), lineRows(on, lines)]),
    tops: layers([turning(on), versions(on)]),
    waits: others(shown.others, on),
  }
}
const written = (on: Sheet, lines: readonly Word[]): Layer => (on.doing.is === 'writes' ? lineRows(on, lines) : NOTHING)
const ALONE = { left: NOTHING, tops: NOTHING, waits: { words: [], rows: [], marks: [] } }

export function madeOn(own: Making, shown: Shown, size: Size, measure: Measure): Page {
  const on = sheetFor(own, shown, size, measure)
  const { m, doing, sheet } = on
  const was = against(m, doing)
  const at = wipes(on, was)
  const lines = asked(on)
  // On a phone the line that is written is marked on the board: that is all there is to see beside the field.
  const { left, tops, waits } = isNarrow(size) ? { ...ALONE, left: written(on, lines) } : round(on, shown, lines)
  const calls = { words: named(on) }
  const [ways, read, over] = [flow(on), readings(on), doing.is === 'uses' ? NOTHING : overIt(on, at)]
  return {
    words: [left, { words: lines }, calls, tops, ways, read, over, waits].flatMap((l) => l.words),
    marks: [...waits.marks, ...(over.marks ?? [])],
    // Who is on another page is pressed before the edge that turns it, and that before what is on the page.
    rows: [...left.rows, ...over.rows.filter(isTag), ...tops.rows, ...over.rows, ...waits.rows],
    boxes: [...tops.boxes, ...left.boxes, ...papers(on, lines)],
    pictures: pictures(on, was, at),
    strokes: ways.strokes,
    over: [...read.boxes, ...over.boxes],
    ...takesOf(m, doing),
    // Used, it is the page that turns them (Book.tsx).
    ...(isBook(m) &&
      doing.is !== 'uses' && { book: { at: on.laid.find((l) => l.open)?.nth ?? 0, spine: sheet.x + sheet.w / 2 } }),
  }
}
const isTag = ({ key }: Row) => /^(leaf|comment|tick):/u.test(key)

/** Where her light is on it while she works, as parts of the board: over the step it is at, and over the whole sheet, or only the
 * part a change was asked of. Null once she doesn't. */
export interface Lit {
  step: Rect
  sheet: Rect
}
const NOWHERE: Rect = { x: -2, y: -2, w: 0.01, h: 0.01 }
const unmeasured: Measure = () => 0
export function lightOn(m: Making, doing: Doing, size: Size): Lit | null {
  if (!isUnderWay(m) || m.standing === 'unknown') return null
  const i = stepsOf(m).findIndex((one) => one.is === 'now')
  if (i < 0) return null
  const on = sheetFor(m, { doing, over: null }, size, unmeasured)
  const [asks] = m.notes.filter((n) => n.done === null)
  const place = m.step === 'design' ? m.places?.find((p) => p.id === asks?.place) : undefined
  // On a phone the steps are on the page under it, with a light of their own.
  const step = isNarrow(size) ? NOWHERE : partOf(stepBox(i, scaled(size)), size)
  return { step, sheet: partOf((place && placed(on, place)) ?? on.sheet, size) }
}
