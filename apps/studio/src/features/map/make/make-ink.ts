// Something Sophia makes, on the board of the room (docs/plans/made-on-the-board.md): at the left what it is, how it stands and what can be
// done; at the right what was asked, which becomes the thing. Each line goes to the part that answers it, and that part grows round
// it; what it looks like comes up in them once there is a picture of it. Nothing is drawn that nobody has told: with no parts
// known the lines stay as they were asked. In the board's own pixels. Pure.
import { lined, type Box, type Measure, type Page, type Picture, type Row, type Size, type Word } from '../set/ink.ts'
import {
  isUnderWay,
  moreOf,
  pressesOf,
  saysOf,
  STEP_WORDS,
  stepsOf,
  type Hand,
  type Making,
  type Note,
  type Place,
  type StepIs,
  type Tone,
} from './making.ts'

/** What the person does with it now: nothing, looking for the part to change, seeing what is otherwise, using it, or writing a line
 * of what is asked. */
export interface Doing {
  is: 'rests' | 'picks' | 'compares' | 'uses' | 'writes'
  /** The part that was picked, or the line that is written. */
  place: string | null
  /** How far across the one before is shown, 0…1. */
  wipe: number
}
export const RESTS: Doing = { is: 'rests', place: null, wipe: 0.5 }

/** The names of what is pressed on it. */
export const LIST = 'made back'
export const placeKey = (id: string) => `place:${id}`
export const placeOf = (key: string | null): string | null => (key?.startsWith('place:') ? key.slice(6) : null)
export const SHEET_KEY = 'sheet'
/** A line of what is asked, while that is all there is; and the one that isn't there yet. */
export const lineKey = (id: string) => `line:${id}`
export const lineOfKey = (key: string): string | null => (key.startsWith('line:') ? key.slice(5) : null)
export const NEW_LINE = 'new'
/** The sheet has room for no more of them. */
const MOST_LINES = 5

/** The board it was laid out for; it is drawn as much larger or smaller. */
const OWN = { w: 674, h: 279 }
const LEFT = { x: 26, w: 232 }
const SHEET = { x: 290, y: 18, w: 358, h: 224 }
const AT = { title: 52, track: 170, presses: 202 }
const TRACK = { gap: 5, h: 5, label: 11.5 }

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
/** On a phone the board has the thing alone, as large as it can be: what is said of it is on the page (OnPage.tsx). */
const NARROW = 340
export const isNarrow = ({ w }: Size) => w < NARROW
const scaled = ({ w, h }: Size) => (w < NARROW ? (h * 0.92) / SHEET.h : Math.min(w / OWN.w, h / OWN.h))

/** The sheet itself, in the board's pixels: where the live one stands once it is opened. */
export function sheetOn(size: Size): Rect {
  const s = scaled(size)
  if (size.w < NARROW)
    return { x: (size.w - SHEET.w * s) / 2, y: (size.h - SHEET.h * s) / 2, w: SHEET.w * s, h: SHEET.h * s }
  return { x: size.w - (OWN.w - SHEET.x) * s, y: SHEET.y * s, w: SHEET.w * s, h: SHEET.h * s }
}
/** The sheet as parts of the board. */
export function sheetPart(size: Size): Rect {
  const { x, y, w, h } = sheetOn(size)
  return { x: x / size.w, y: y / size.h, w: w / size.w, h: h / size.h }
}
/** How far across the sheet a place of the board is, 0…1. */
export function acrossSheet(x: number, size: Size): number {
  const sheet = sheetOn(size)
  return (x - sheet.x) / sheet.w
}
const partOn = (sheet: Rect, { x, y, w, h }: Place): Rect => ({
  x: sheet.x + x * sheet.w,
  y: sheet.y + y * sheet.h,
  w: w * sheet.w,
  h: h * sheet.h,
})

const INKS: Readonly<Record<Tone, Word['ink']>> = { soft: 'soft', hers: 'hers', good: 'good', warm: 'you' }

interface On {
  s: number
  measure: Measure
}

/** Some lines of the same size, from a corner down; and where they end. */
function column(
  id: string,
  text: string,
  at: { x: number; y: number; w: number; size: number; weight?: 500 | 600; ink: Word['ink']; most: number },
  { measure }: On,
): { words: Word[]; to: number } {
  const { x, y, w, size, weight = 500, ink, most } = at
  const lines = lined(text, w, most, (t) => measure(t, size, weight))
  const words = lines.map((line, i): Word => ({
    id: `${id} ${String(i)}`,
    text: line,
    x,
    y: y + size * 0.96 + i * size * 1.28,
    size,
    weight,
    ink,
  }))
  return { words, to: y + lines.length * size * 1.28 }
}

/** What it is and how it stands. */
function told(m: Making, now: number, on: On): Word[] {
  const { s } = on
  const [x, w] = [LEFT.x * s, LEFT.w * s]
  const says = saysOf(m, now)
  const title = column(
    'made title',
    m.title,
    { x, y: AT.title * s, w, size: 20 * s, weight: 600, ink: 'ink', most: 2 },
    on,
  )
  const is = column(
    'made is',
    says.is,
    { x, y: title.to + 5 * s, w, size: 13.5 * s, ink: INKS[says.tone], most: 2 },
    on,
  )
  const more = moreOf(m, now)
  const rest = more
    ? column('made more', more, { x, y: is.to + 3 * s, w, size: 12 * s, ink: 'soft', most: 4 }, on)
    : null
  return [...title.words, ...is.words, ...(rest?.words ?? [])]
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
function track(m: Making, { s }: On): Pick<Page, 'words'> & { boxes: Box[] } {
  const steps = stepsOf(m)
  return {
    boxes: steps.map(({ step, is }, i): Box => ({ id: `step ${step}`, ...stepBox(i, s), r: 3 * s, fill: FILLS[is] })),
    words: steps.map(({ step, is }, i): Word => {
      const { x, y } = stepBox(i, s)
      const ink = is === 'broke' ? 'you' : is === 'now' ? 'ink' : 'soft'
      const at = { x, y: y + (TRACK.h + 14) * s, size: TRACK.label * s }
      return { id: `step ${step} name`, text: STEP_WORDS[step], ...at, weight: is === 'now' ? 600 : 500, ink }
    }),
  }
}

const lookFor = (key: string, over: string | null): Row['look'] => (key === over ? 'over' : 'rests')

/** What can be pressed, from its left; one that is said in few words of its own is under the rest. */
function presses(m: Making, doing: Doing, over: string | null, { s, measure }: On): { rows: Row[]; words: Word[] } {
  const size = 13.5 * s
  let x = LEFT.x * s
  const all =
    doing.is === 'rests' || doing.is === 'writes' ? pressesOf(m) : [{ act: 'rest', label: 'Done', first: true }]
  const rows: Row[] = []
  const words: Word[] = []
  let y = AT.presses * s
  for (const { act, label, first } of all) {
    const w = measure(label, size, 500) + 26 * s
    if (x + w > (LEFT.x + LEFT.w) * s + 2) [x, y] = [LEFT.x * s, y + 38 * s]
    const look = lookFor(act, over)
    rows.push({ key: act, x, y, w, h: 32 * s, kind: first ? 'first' : 'choice', look })
    const ink = first || look !== 'rests' ? 'on' : 'ink'
    words.push({
      id: `press ${act}`,
      text: label,
      x: x + w / 2,
      y: y + 20.6 * s,
      size,
      weight: 500,
      ink,
      from: 'middle',
    })
    x += w + 8 * s
  }
  return { rows, words }
}

/** An invented run is called what it is. */
const simulated = ({ s }: On): Word => ({
  id: 'made simulated',
  text: 'Simulated',
  x: (LEFT.x + LEFT.w) * s,
  y: 35 * s,
  size: 11.5 * s,
  weight: 500,
  ink: 'soft',
  from: 'end',
})

/** The way back to all the room knows. */
function wayBack(over: string | null, { s }: On): { word: Word; row: Row } {
  const ink = over === LIST ? 'ink' : 'soft'
  return {
    word: { id: 'made back', text: 'Back', x: LEFT.x * s, y: 35 * s, size: 13.5 * s, weight: 500, ink },
    row: { key: LIST, x: 14 * s, y: 14 * s, w: 58 * s, h: 30 * s, kind: 'line', look: lookFor(LIST, over) },
  }
}

/** One sets out so long after the one before: where their ways cross they aren't on each other. */
const EACH = 0.15
/** What was asked, a line each: large while that is all there is, and within the part that answers it once there are parts. */
function asked(m: Making, sheet: Rect, on: On): Word[] {
  const { s } = on
  const inParts = m.standing !== 'asked' && m.places !== null
  let y = sheet.y + 26 * s
  return m.lines.flatMap((line, i): Word[] => {
    const place = inParts ? m.places?.find((p) => p.line === line.id) : undefined
    const id = `asked ${line.id}`
    const late = i * EACH
    if (inParts) {
      if (!place) return []
      const { x, y: top, w, h } = partOn(sheet, place)
      // As many lines as the part has room for.
      const most = h > 34 * s ? 2 : 1
      const small = { x: x + 8 * s, y: top + 6 * s, w: w - 14 * s, size: 10.5 * s, ink: 'ink' as const, most }
      return column(id, line.text, small, on).words.map((word) => ({ ...word, late }))
    }
    const { words, to } = column(
      id,
      line.text,
      { x: sheet.x + 26 * s, y, w: sheet.w - 34 * s, size: 18 * s, ink: 'ink', most: 2 },
      on,
    )
    y = to + 20 * s
    return words.map((word) => ({ ...word, late }))
  })
}

/** While they can still be changed each line is pressed to change it, and one more can be said. */
export const canWrite = (m: Making) => m.standing === 'asked'
export const canAdd = (m: Making) => canWrite(m) && m.lines.length < MOST_LINES
function lineRows(
  m: Making,
  words: readonly Word[],
  { doing, over }: Shown,
  sheet: Rect,
  { s }: On,
): Pick<Page, 'words' | 'rows'> {
  if (!canWrite(m)) return { words: [], rows: [] }
  const row = (id: string, top: number, h: number): Row => {
    const [key, written] = [lineKey(id), doing.is === 'writes' && doing.place === id]
    return {
      key,
      x: sheet.x + 14 * s,
      y: top,
      w: sheet.w - 22 * s,
      h,
      kind: 'line',
      look: written ? 'over' : lookFor(key, over),
    }
  }
  const rows = m.lines.flatMap((line): Row[] => {
    const own = words.filter((w) => w.id.startsWith(`asked ${line.id} `))
    const [first, last] = [own[0], own.at(-1)]
    return first && last ? [row(line.id, first.y - 23 * s, last.y - first.y + 33 * s)] : []
  })
  if (!canAdd(m)) return { words: [], rows }
  const y = (words.at(-1)?.y ?? sheet.y) + 41 * s
  const ink = over === lineKey(NEW_LINE) ? 'ink' : 'soft'
  return {
    words: [{ id: 'asked more', text: 'Add a line', x: sheet.x + 26 * s, y, size: 14 * s, weight: 500, ink }],
    rows: [...rows, row(NEW_LINE, y - 20 * s, 30 * s)],
  }
}

/** Its parts, each grown round the line it answers; one that answers none is only its place. */
function parts(m: Making, sheet: Rect, words: readonly Word[], { s }: On): Box[] {
  if (m.standing === 'asked') return []
  const paper: Box = { id: 'sheet', ...sheet, r: 9 * s, fill: 'paper', line: 'thin' }
  const seen = m.picture !== null && m.standing !== 'failed'
  const places = m.places ?? []
  return [
    paper,
    ...places.map((place): Box => {
      const nth = m.lines.findIndex((l) => l.id === place.line)
      const from = words.find((w) => w.id === `asked ${place.line ?? ''} 0`)
      return {
        id: `part ${place.id}`,
        ...partOn(sheet, place),
        r: 6 * s,
        line: place.line === null ? 'dash' : 'hers',
        there: seen ? 0 : place.line === null ? 0.5 : 1,
        late: Math.max(0, nth) * EACH + 0.12,
        ...(from && { grows: true }),
      }
    }),
  ]
}

function pictures(m: Making, doing: Doing, sheet: Rect, { s }: On): Picture[] {
  if (!m.picture || m.standing === 'asked') return []
  const at = { ...sheet, r: 9 * s }
  const there = m.standing === 'failed' || m.standing === 'stopped' ? 0.4 : 1
  const is: Picture = { id: `looks ${m.picture}`, of: m.picture, ...at, there }
  if (doing.is !== 'compares' || !m.before) return [is]
  return [is, { id: `looks ${m.before}`, of: m.before, ...at, there: 1, upTo: doing.wipe }]
}

/** Each part, once there is something to say of it: pointed at it is outlined, and picked it stays so. */
function picks(
  m: Making,
  doing: Doing,
  over: string | null,
  sheet: Rect,
  on: On,
): { rows: Row[]; boxes: Box[]; words: Word[] } {
  const { s, measure } = on
  if (m.standing !== 'ready' || !m.places || doing.is === 'compares' || doing.is === 'uses')
    return { rows: [], boxes: [], words: [] }
  const pointed = placeOf(over)
  const rows = m.places.map((p): Row => ({ key: placeKey(p.id), ...partOn(sheet, p), kind: 'part', look: 'rests' }))
  const lit = m.places.filter((p) => p.id === doing.place || p.id === pointed || doing.is === 'picks')
  const name = m.places.find((p) => p.id === (doing.place ?? pointed))
  const at = name && partOn(sheet, name)
  const size = 11 * s
  return {
    rows: rows.toReversed(),
    boxes: [
      ...lit.map((p): Box => {
        const is = partOn(sheet, p)
        const strong = p.id === doing.place || p.id === pointed
        const by = 3 * s
        const round = { x: is.x - by, y: is.y - by, w: is.w + by * 2, h: is.h + by * 2, r: 8 * s }
        return { id: `pick ${p.id}`, ...round, line: strong ? 'strong' : 'dash', there: strong ? 1 : 0.7 }
      }),
      ...(name && at
        ? [{ id: 'pick name', ...tagAt(at, measure(name.label, size, 600), s), fill: 'hers' } as const]
        : []),
    ],
    words: name && at ? [tagWord('pick name', name.label, tagAt(at, measure(name.label, size, 600), s), size)] : [],
  }
}
/** A small tag on the upper edge of a part. */
const tagAt = ({ x, y }: Rect, wide: number, s: number) => ({
  x: x - 3 * s,
  y: y - 19 * s,
  w: wide + 14 * s,
  h: 17 * s,
  r: 6 * s,
})
const tagWord = (id: string, text: string, { x, y, w, h }: Rect, size: number): Word => ({
  id,
  text,
  x: x + w / 2,
  y: y + h / 2 + size * 0.35,
  size,
  weight: 600,
  ink: 'on',
  from: 'middle',
})

/** What was asked of a part stays pinned to it, in its own words, until a version has it. */
function notes(
  all: readonly Note[],
  places: readonly Place[],
  sheet: Rect,
  { s, measure }: On,
): { boxes: Box[]; words: Word[] } {
  const size = 11 * s
  const at = all.flatMap((note) => {
    const place = note.done === null ? places.find((p) => p.id === note.place) : undefined
    if (!place) return []
    const { x, y, w } = partOn(sheet, place)
    const [line = ''] = lined(`“${note.text}”`, Math.max(w, 110 * s) - 14 * s, 1, (t) => measure(t, size, 600))
    const wide = measure(line, size, 600) + 14 * s
    const id = `note ${note.id}`
    const box: Box = { id, x: x + w - wide + 5 * s, y: y - 10 * s, w: wide, h: 18 * s, r: 9 * s, fill: 'you' }
    return [{ box, word: tagWord(id, line, box, size) }]
  })
  return { boxes: at.map((a) => a.box), words: at.map((a) => a.word) }
}

/** Whoever is at it has their name at what they point at. */
function hands(
  all: readonly Hand[],
  places: readonly Place[],
  sheet: Rect,
  { s, measure }: On,
): { boxes: Box[]; words: Word[] } {
  const size = 11 * s
  const at = all.flatMap(({ actor, name, place: id }) => {
    const place = places.find((p) => p.id === id)
    if (!place) return []
    const { x, y, w, h } = partOn(sheet, place)
    const says = `${name} points here`
    const wide = measure(says, size, 600) + 14 * s
    const tag = {
      x: x + w - wide + 5 * s,
      y: y + h - 6 * s,
      w: wide,
      h: 18 * s,
    }
    const by = 2.5 * s
    const round: Box = {
      id: `hand ${actor} on`,
      x: x - by,
      y: y - by,
      w: w + by * 2,
      h: h + by * 2,
      r: 8 * s,
      line: 'you',
    }
    return [
      {
        boxes: [round, { id: `hand ${actor}`, ...tag, r: 9 * s, fill: 'you' as const }],
        word: tagWord(`hand ${actor}`, says, tag, size),
      },
    ]
  })
  return { boxes: at.flatMap((a) => a.boxes), words: at.map((a) => a.word) }
}

/** How long its lines take to become it; anything else of it goes as the rest of the board does. */
const BECOMES = 1500

export interface Shown {
  now: number
  doing: Doing
  /** What the pointer is over, or the keyboard is at. */
  over: string | null
}

type Layer = Pick<Page, 'words' | 'rows'> & { boxes: readonly Box[] }

/** At the left: what it is, how it stands and what can be done. A phone has that on its page. */
function beside(m: Making, { now, doing, over }: Shown, on: On): Layer {
  const [back, steps, press] = [wayBack(over, on), track(m, on), presses(m, doing, over, on)]
  const head = m.simulated ? [back.word, simulated(on)] : [back.word]
  return {
    words: [...head, ...told(m, now, on), ...steps.words, ...press.words],
    rows: [back.row, ...press.rows],
    boxes: steps.boxes,
  }
}

/** Over the sheet: what is pointed at or picked, what waits for a version, and who is at it; or the one before, and where that ends. */
function overIt(m: Making, { doing, over }: Shown, sheet: Rect, on: On): Layer {
  if (doing.is === 'compares' && m.before) {
    const row = { key: SHEET_KEY, ...sheet, kind: 'part', look: 'rests' } as const
    return { ...wiped(doing.wipe, sheet, on), rows: [row] }
  }
  const places = m.places ?? []
  const pick = picks(m, doing, over, sheet, on)
  const [note, hand] = [notes(m.notes, places, sheet, on), hands(m.hands, places, sheet, on)]
  return {
    words: [...pick.words, ...note.words, ...hand.words],
    rows: pick.rows,
    boxes: [...pick.boxes, ...note.boxes, ...hand.boxes],
  }
}
const NOTHING: Layer = { words: [], rows: [], boxes: [] }

export function madeOn(m: Making, shown: Shown, size: Size, measure: Measure): Page {
  const on: On = { s: scaled(size), measure }
  const sheet = sheetOn(size)
  const seen = m.picture !== null && m.standing !== 'failed'
  const lines = seen ? [] : asked(m, sheet, on)
  const [left, over] = [size.w < NARROW ? NOTHING : beside(m, shown, on), overIt(m, shown, sheet, on)]
  const more = size.w < NARROW ? NOTHING : lineRows(m, lines, shown, sheet, on)
  return {
    words: [...left.words, ...lines, ...more.words, ...over.words],
    marks: [],
    rows: [...left.rows, ...more.rows, ...over.rows],
    boxes: [...left.boxes, ...parts(m, sheet, lines, on)],
    pictures: pictures(m, shown.doing, sheet, on),
    over: over.boxes,
    takes: BECOMES,
  }
}

/** Between the one before and this one: which is which, at each side of where the hand has the edge. */
function wiped(wipe: number, sheet: Rect, { s, measure }: On): { boxes: Box[]; words: Word[] } {
  const x = sheet.x + sheet.w * wipe
  const size = 11 * s
  const tag = (id: string, text: string, right: boolean) => {
    const w = measure(text, size, 600) + 14 * s
    const at = {
      x: right ? sheet.x + sheet.w - w - 8 * s : sheet.x + 8 * s,
      y: sheet.y + sheet.h - 25 * s,
      w,
      h: 17 * s,
    }
    return {
      box: { id, ...at, r: 6 * s, fill: right ? ('hers' as const) : ('ink' as const) },
      word: tagWord(id, text, at, size),
    }
  }
  const [was, is] = [tag('was', 'Before', false), tag('is', 'Now', true)]
  return {
    boxes: [{ id: 'edge', x: x - 1 * s, y: sheet.y, w: 2 * s, h: sheet.h, r: 1 * s, fill: 'hers' }, was.box, is.box],
    words: [was.word, is.word],
  }
}

/** Where her light is on it while she works, as parts of the board: over the step it is at, and over the whole sheet, or only the
 * part a change was asked of. Null once she doesn't. */
export interface Lit {
  step: Rect
  sheet: Rect
}
const NOWHERE: Rect = { x: -2, y: -2, w: 0.01, h: 0.01 }
export function lightOn(m: Making, size: Size): Lit | null {
  if (!isUnderWay(m) || m.standing === 'unknown') return null
  const s = scaled(size)
  const i = stepsOf(m).findIndex((one) => one.is === 'now')
  if (i < 0) return null
  const sheet = sheetOn(size)
  const asks = m.notes.filter((n) => n.done === null)
  const only = asks.length > 0 && m.step === 'design' ? m.places?.find((p) => p.id === asks[0]?.place) : undefined
  const part = ({ x, y, w, h }: Rect): Rect => ({ x: x / size.w, y: y / size.h, w: w / size.w, h: h / size.h })
  // On a phone the steps are on the page under it, with a light of their own.
  const step = isNarrow(size) ? NOWHERE : part(stepBox(i, s))
  return { step, sheet: part(only ? partOn(sheet, only) : sheet) }
}
