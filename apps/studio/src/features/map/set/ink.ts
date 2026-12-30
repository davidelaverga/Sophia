// What is written on the board of the Studio's room (docs/plans/studio-room.md, room-knows.md), as ink on the board itself: where
// each word is on it, and the picture of that, which the room draws as part of its own wall (scene/hall-shader.ts). So whoever
// and whatever is before the board hides it, and it is in its place from any side. In the board's own pixels, as many as it
// has for someone at their seat. What it says next is drawn out of what it said: a line that is still there goes to its new
// place. The page says the same words to whoever can't see it, and has the same presses for whoever has no pointer.
import type { Asked } from './board.ts'
import { ROW } from './board.ts'
import type { Known, Why } from './knows.ts'

export interface Said {
  text: string
  /** How she is is said somewhere else: the board has what matters most in the call too. */
  rests?: boolean
  /** The lens bar is on the middle of the board's head. */
  bar?: boolean
  note: string | null
  /** When the next session is; and the same in few words. */
  session: string | null
  soon: string | null
  /** Only when that is, for where its name would leave no room to say it. */
  when?: string | null
}

/** A decision that is answered on the board. */
export interface Asking {
  question: string
  choices: readonly { key: string; label: string }[]
  /** The one that was pressed, while that stands; and what came of it. */
  chosen: string | null
  says: string
}

export interface Written {
  said: Said
  /** What matters most, before all the room knows; null while one talks: how the room is is said there. */
  head: string | null
  /** What there is besides, said at the other corner and gone to from there: how much is new, or the rest of it. */
  news: string | null
  asked: readonly Asked[]
  knows: readonly Known[]
  /** The questions that are still on their way: their lines are kept for them, with nothing in them. */
  coming: readonly string[]
  asking: Asking | null
  /** What the pointer is over, or the keyboard is at. */
  over: string | null
  /** Something Sophia makes has the board (make/make-ink.ts). */
  made?: ((size: Size, measure: Measure) => Page) | null
}

export interface Size {
  w: number
  h: number
}

export type Ink = 'ink' | 'soft' | 'you' | 'on' | 'hers' | 'good'
/** One line of it, from its left, about its middle or to its right end, by the line it stands on. */
export interface Word {
  /** The same from one page to the next for as long as it is the same word of the same thing. */
  id: string
  text: string
  x: number
  y: number
  size: number
  weight: 500 | 600
  ink: Ink
  from?: 'middle' | 'end'
  /** The question it is a line of; and it isn't there yet. */
  of?: string
  comes?: boolean
  there?: number
  /** It sets out after the first, by this part of the way; and is there after so much more of it, else with the rest. */
  late?: number
  lasts?: number
  /** It is one of several that go together: where the first of them stands. */
  with?: Out
  /** Where it comes from as it is new, and not from just under its own place. */
  out?: Out
}
interface Out {
  x: number
  y: number
}
/** A shape on the board: filled, outlined or both; and one that grows does so from its upper left, where its words are. */
export interface Box {
  id: string
  x: number
  y: number
  w: number
  h: number
  r: number
  fill?: 'paper' | 'track' | 'hers' | 'you' | 'soft' | 'ink'
  line?: 'thin' | 'dash' | 'hers' | 'strong' | 'you'
  there?: number
  late?: number
  grows?: boolean
  lasts?: number
  out?: Out
}
/** What something looks like, by its address: whole, or only as far across as `upTo`. */
export interface Picture {
  id: string
  of: string
  x: number
  y: number
  w: number
  h: number
  r: number
  there?: number
  upTo?: number
  /** It is under others that are open: only its edge is seen. */
  under?: boolean
}
/** The way from one thing to another, drawn from the one to the other as it is new. */
export interface Stroke {
  id: string
  from: Out
  to: Out
  /** How far it is drawn, 0…1. */
  far?: number
  there?: number
  late?: number
}
/** A leaf of a book on its way over the spine, 0…1: what is on the side one read, and on the one behind that. */
export interface Fold {
  front: string
  back: string
  t: number
  /** From the right to the left as one reads on, and else back. */
  on: boolean
  spine: number
  y: number
  w: number
  h: number
}
export interface Mark {
  id: string
  x: number
  y: number
  why: Why
  /** So many times as large as the others are; one, where it doesn't say. */
  k?: number
  there?: number
}
/** What of it is pressed: a line, or a choice. */
export interface Row {
  key: string
  x: number
  y: number
  w: number
  h: number
  kind: 'line' | 'choice' | 'first' | 'part'
  look: 'rests' | 'over' | 'chosen' | 'about'
}
export interface Page {
  words: readonly Word[]
  marks: readonly Mark[]
  rows: readonly Row[]
  /** Under the words, what something looks like over that, and over all of it what is pointed at. */
  boxes?: readonly Box[]
  pictures?: readonly Picture[]
  strokes?: readonly Stroke[]
  over?: readonly Box[]
  /** It is a book, open there: from one place to another a leaf of it is turned. */
  book?: { at: number; spine: number }
  fold?: Fold
  /** How long it takes to come, where that is longer than for the rest of the board. */
  takes?: number
}

/** How wide some words are, in pixels. */
export type Measure = (text: string, size: number, weight: Word['weight']) => number

const SIDE = 26
const HEAD = { y: 80, size: 12 }
const LIST = { from: 91, words: 18, who: 16, gap: 8, between: 28, mark: 24 }
/** With nothing asked: where the lines begin, and how much of a line is for what is said of it. */
const ALL = { from: 72, says: 0.34 }
/** The lens bar is on the middle of the board's head: how the room is has what is beside it. */
const BAR = 76
/** Without it the two of them share all of the head, in parts of its width. */
const ALONE = { head: 0.56, aside: 0.34 }
/** How far under the line's top its letters stand, as parts of their size. */
const STANDS = 0.96
/** The way back from a decision, by the name its press has. */
export const BACK = 'back'
/** And to all that is new. */
export const NEWS = 'news'

/** In as many lines as it takes, and no more than `most`: what doesn't fit is said to be more. */
export function lined(text: string, width: number, most: number, wide: (text: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line === '' ? word : `${line} ${word}`
    if (line !== '' && wide(next) > width) {
      lines.push(line)
      line = word
    } else line = next
  }
  lines.push(line)
  if (lines.length <= most && lines.every((l) => wide(l) <= width)) return lines
  const kept = lines.slice(0, most)
  let last = lines.slice(most - 1).join(' ')
  while (last !== '' && wide(`${last}…`) > width) last = last.slice(0, -1).trimEnd()
  return [...kept.slice(0, most - 1), `${last}…`]
}

/** In as many lines as `lined` has it, and about as long as each other: none is a word by itself. */
function evenly(text: string, width: number, most: number, wide: (text: string) => number): string[] {
  let lines = lined(text, width, most, wide)
  if (lines.length === 1 || lines.at(-1)?.endsWith('…')) return lines
  for (let less = width - EVEN; less > width / 2; less -= EVEN) {
    const next = lined(text, less, most, wide)
    if (next.length > lines.length || next.at(-1)?.endsWith('…')) return lines
    lines = next
  }
  return lines
}
const EVEN = 10

/** Nothing else is on it: how the room is has the middle of the board. */
function aloneOn({ text, note, session }: Said, { w, h }: Size, measure: Measure): Page {
  const words: Word[] = []
  let y = h * 0.4
  const say = (what: string | null, size: number, ink: Ink, most: number) => {
    if (!what) return
    lined(what, w - SIDE * 4, most, (t) => measure(t, size, 500)).forEach((line, i) => {
      words.push({
        id: `alone ${what} ${String(i)}`,
        text: line,
        x: w / 2,
        y: y + size * STANDS,
        size,
        weight: 500,
        ink,
        from: 'middle',
      })
      y += size * 1.3
    })
    y += 7
  }
  say(text, 22, 'ink', 2)
  say(note, 14, 'soft', 2)
  say(session, 13, 'soft', 1)
  return { words, marks: [], rows: [] }
}

/** What stands at the board's upper corner, beside the lens bar: what matters most, or how the room is. */
function headed(text: string, large: boolean, { w }: Size, bar: boolean, measure: Measure): Word[] {
  const size = large ? 19 : 15
  return lined(text, bar ? w / 2 - BAR - SIDE : w * ALONE.head, 2, (t) => measure(t, size, 600)).map((line, i) => ({
    id: `head ${text} ${String(i)}`,
    text: line,
    x: SIDE,
    y: 22 + size * STANDS + i * size * 1.2,
    size,
    weight: 600,
    ink: 'ink',
  }))
}

/** What stands at the other corner: when they meet next, and how much is new. */
function aside({ said, news, over }: Written, { w }: Size, measure: Measure): Pick<Page, 'words' | 'rows'> {
  const [x, size] = [w - SIDE, 13]
  const wide = said.bar === false ? w * ALONE.aside : w / 2 - BAR - SIDE
  const fits = said.soon === null || !said.when || measure(said.soon, size, 500) <= wide
  const all = [
    { text: fits ? said.soon : (said.when ?? null), key: 'soon' },
    { text: news, key: NEWS },
  ].filter((one): one is { text: string; key: string } => one.text !== null)
  const lines = all.map(({ text, key }, i): Word => {
    const [line = ''] = lined(text, wide, 1, (t) => measure(t, size, 500))
    const ink = key === NEWS && over === NEWS ? 'ink' : 'soft'
    return { id: `${key} ${line}`, text: line, x, y: 26 + size * STANDS + i * 20, size, weight: 500, ink, from: 'end' }
  })
  const rows = lines.flatMap(({ text, y }, i): Row[] => {
    if (all[i]?.key !== NEWS) return []
    const long = measure(text, size, 500)
    return [{ key: NEWS, x: x - long - 10, y: y - 17, w: long + 20, h: 25, kind: 'line', look: lookOf(NEWS, over) }]
  })
  return { words: lines, rows }
}

const OUT = 12
/** From one line of it to the next; and so much of the board's foot is behind her light and the heads before it. */
const SECOND = 19
const HERS = 46
/** Room for the mark at the end of a line that is pressed. */
const GOES_ON = 16
const lookOf = (key: string, over: string | null, about = false): Row['look'] =>
  key === over ? 'over' : about ? 'about' : 'rests'

/** On a low board they stand closer rather than one of them being left out. */
const CLOSE = { from: 65, row: 26 }
const spaced = (n: number, tall: number) =>
  ALL.from + n * ROW + SECOND > tall - HERS ? CLOSE : { from: ALL.from, row: ROW }

const goesOn = (key: string, at: { x: number; y: number }, over: string | null): Word => ({
  id: `${key} goes on`,
  text: '›',
  ...at,
  size: 15,
  weight: 500,
  ink: over === key ? 'ink' : 'soft',
  from: 'end',
})

/** Beside each other: what waits on whoever looks, large, and at the other side of her light what else goes on in the project. Under this
 * width there is only room for one of them, over the other. */
const SIDES = {
  least: 540,
  between: 44,
  left: 0.52,
  from: 63,
  large: 16,
  lines: 20.5,
  row: 31,
  says: 17,
  gap: 13,
  head: 40,
  under: 26,
} as const
const isYours = ({ why }: Known) => why === 'yours'
/** What waits on them is told from the rest only where there are both, and what is being talked of is no other's line. */
const hasSides = ({ knows, news, said }: Written, { w }: Size) =>
  w >= SIDES.least && news === null && said.bar === false && knows.some(isYours) && !knows.every(isYours)

/** What waits on them: under the head, that says so of all of it. The first is what matters most, and is read whole. */
function waiting({ knows, over }: Written, { x, w }: Column, foot: number, measure: Measure): Page {
  const words: Word[] = []
  const [marks, rows]: [Mark[], Row[]] = [[], []]
  const yours = knows.filter(isYours)
  let top: number = SIDES.from
  yours.forEach(({ key, text, about }, i) => {
    const left = foot - top - (yours.length - 1 - i) * SIDES.row
    const most = i > 0 ? 1 : Math.min(3, Math.max(1, Math.floor((left - SIDES.gap) / SIDES.lines)))
    const lines = evenly(text, w - LIST.mark, most, (t) => measure(t, SIDES.large, 500))
    const h = SIDES.row + (lines.length - 1) * SIDES.lines
    if (top + h > foot + 1) return
    const y = top + SIDES.row / 2
    rows.push({ key, x: x - OUT, y: top, w: w + OUT * 2, h, kind: 'line', look: lookOf(key, over, about) })
    marks.push({ id: `${key} mark yours`, x: x + 6, y, why: 'yours' })
    words.push(
      ...lines.map((line, nth): Word => ({
        id: `${key} text${nth === 0 ? '' : ` ${String(nth)}`}`,
        text: line,
        x: x + LIST.mark,
        y: y + SIDES.large * 0.35 + nth * SIDES.lines,
        size: SIDES.large,
        weight: 500,
        ink: 'ink',
      })),
    )
    top += h
  })
  return { words, marks, rows }
}

/** What else goes on, each with how it stands right under it. */
function goingOn(
  { knows, over }: Written,
  { x, w }: Column,
  at: { from: number; foot: number },
  measure: Measure,
): Page {
  const words: Word[] = []
  const [marks, rows]: [Mark[], Row[]] = [[], []]
  const [least, room] = [SIDES.row + SIDES.says, at.foot - at.from + SIDES.gap]
  const others = knows.filter((one) => !isYours(one)).slice(0, Math.floor(room / least))
  // Read whole wherever there is the height for it.
  const most = room >= others.length * (least + SECOND) ? 2 : 1
  let top = at.from
  for (const { key, text, says, why, about } of others) {
    const [wide, y] = [w - LIST.mark, top + SIDES.row / 2]
    const lines = evenly(text, wide, most, (t) => measure(t, 15, 500))
    const more = (lines.length - 1) * SECOND
    const look = lookOf(key, over, about)
    rows.push({ key, x: x - OUT, y: top, w: w + OUT * 2, h: least + more - 2, kind: 'line', look })
    marks.push({ id: `${key} mark ${why}`, x: x + 7, y, why })
    words.push(
      ...lines.map((line, nth): Word => ({
        id: `${key} text${nth === 0 ? '' : ` ${String(nth)}`}`,
        text: line,
        x: x + LIST.mark,
        y: y + 5 + nth * SECOND,
        size: 15,
        weight: 500,
        ink: 'ink',
      })),
      under(`${key} says`, says, { x: x + LIST.mark, y: y + 11 + more, w: wide }, measure),
    )
    top += least + more
  }
  return { words, marks, rows }
}

function beheld(written: Written, { w, h }: Size, measure: Measure): Page {
  const all = w - SIDE * 2 - SIDES.between
  const left = { x: SIDE, w: all * SIDES.left }
  const right = { x: SIDE + left.w + SIDES.between, w: all - left.w }
  // When they meet next has the corner: what goes on is under that.
  const down = written.said.soon === null ? 0 : SIDES.under
  const [mine, others] = [
    waiting(written, left, h - HERS, measure),
    goingOn(written, right, { from: SIDES.from + down, foot: h - HERS }, measure),
  ]
  const head = { ...headAt('In the project', right.x), y: SIDES.head + down, size: 13 }
  return {
    words: [head, ...mine.words, ...others.words],
    marks: [...mine.marks, ...others.marks],
    rows: [...mine.rows, ...others.rows],
  }
}

/** All the room knows, a line each across the board. */
function listed({ head, knows, over }: Written, { w, h: tall }: Size, measure: Measure): Page {
  const words: Word[] = []
  const [marks, rows]: [Mark[], Row[]] = [[], []]
  // Each goes somewhere, and says so at its end.
  const [end, right] = [w - SIDE, w - SIDE - GOES_ON]
  const { from, row } = spaced(knows.length, tall)
  let next = from
  let seconds = 0
  knows.forEach(({ key, text, says: how, why, about }, i) => {
    const top = next
    // Under a head that says they wait on one, none of them says it again.
    const says = why === 'yours' && head !== null ? '' : how
    // A first line that took two leaves room for one less: none is behind her light.
    if (seconds > 0 && top + row > tall - HERS) return
    const [said = ''] = lined(says, (w - SIDE * 2) * ALL.says, 1, (t) => measure(t, 13, 500))
    const room = right - SIDE - LIST.mark - measure(said, 13, 500) - 18
    // What matters most is read whole, as far as two lines go.
    const lines = lined(text, room, i === 0 ? 2 : 1, (t) => measure(t, 15, 500))
    const h = row + (lines.length - 1) * SECOND
    next = top + h
    seconds += lines.length - 1
    const y = top + row / 2 + 5
    rows.push({
      key,
      x: SIDE - OUT,
      y: top,
      w: end - SIDE + OUT * 2,
      h,
      kind: 'line',
      look: lookOf(key, over, about),
    })
    marks.push({ id: `${key} mark ${why}`, x: SIDE + 7, y: top + row / 2, why })
    words.push(
      ...lines.map((line, nth): Word => ({
        id: `${key} text${nth === 0 ? '' : ` ${String(nth)}`}`,
        text: line,
        x: SIDE + LIST.mark,
        y: y + nth * SECOND,
        size: 15,
        weight: 500,
        ink: 'ink',
      })),
      {
        id: `${key} says ${said}`,
        text: said,
        x: right,
        y,
        size: 13,
        weight: 500,
        ink: why === 'yours' ? 'you' : 'soft',
        from: 'end',
      },
      goesOn(key, { x: end, y }, over),
    )
  })
  return { words, marks, rows }
}

interface Column {
  x: number
  w: number
}
const headAt = (text: string, x: number): Word => ({
  id: `head ${text}`,
  text,
  x,
  y: HEAD.y,
  size: HEAD.size,
  weight: 500,
  ink: 'soft',
})
/** Under a line: of whom it is, or how it stands. */
function under(id: string, text: string, at: { x: number; y: number; w: number; ink?: Ink }, measure: Measure): Word {
  const [line = ''] = lined(text, at.w, 1, (t) => measure(t, 12, 500))
  const { x, y, ink = 'soft' } = at
  return { id: `${id} ${line}`, text: line, x, y: y + 12 * STANDS, size: 12, weight: 500, ink }
}

function questions({ asked, coming }: Written, { x, w }: Column, measure: Measure): Word[] {
  const words: Word[] = []
  let y = LIST.from
  for (const one of asked) {
    const comes = coming.includes(one.id)
    lined(one.text, w, 2, (t) => measure(t, 14, 500)).forEach((text, i) => {
      const id = `asked ${one.id} ${String(i)}`
      words.push({ id, text, x, y: y + 14 * STANDS, size: 14, weight: 500, ink: 'ink', of: one.id, comes })
      y += LIST.words
    })
    words.push(under(`asked ${one.id} who`, one.toSophia ? `${one.who}, to Sophia` : one.who, { x, y, w }, measure))
    y += LIST.who + LIST.gap
  }
  return words
}

/** What the room knows, in half of the board: how each stands is under it. */
function beside({ knows, over }: Written, { x, w }: Column, measure: Measure): Page {
  const words: Word[] = []
  const [marks, rows]: [Mark[], Row[]] = [[], []]
  const tall = LIST.words + LIST.who + LIST.gap
  knows.forEach(({ key, text, says, why, about }, i) => {
    const top = LIST.from + i * tall
    const at = {
      x: x + LIST.mark,
      y: top + LIST.words,
      w: w - LIST.mark,
      ink: why === 'yours' ? 'you' : 'soft',
    } as const
    const [line = ''] = lined(text, at.w, 1, (t) => measure(t, 14, 500))
    const look = lookOf(key, over, about)
    rows.push({ key, x: x - OUT + 2, y: top - 5, w: w + OUT, h: tall - 1, kind: 'line', look })
    marks.push({ id: `${key} mark ${why}`, x: x + 7, y: top + 9, why })
    words.push(
      { id: `${key} text`, text: line, x: at.x, y: top + 14 * STANDS, size: 14, weight: 500, ink: 'ink' },
      under(`${key} says`, says, at, measure),
    )
  })
  return { words, marks, rows }
}

/** What was asked at the left, and what the room knows beside it. */
function talked(written: Written, size: Size, measure: Measure): Page {
  const all = size.w - SIDE * 2 - LIST.between
  // What is asked has the shorter lines, and the work the longer names.
  const left = { x: SIDE, w: (all * 5) / 11 }
  const right = { x: SIDE + left.w + LIST.between, w: all - left.w }
  const known = beside(written, right, measure)
  const heads = [headAt('Asked', left.x), ...(written.knows.length > 0 ? [headAt('In the project', right.x)] : [])]
  return { ...known, words: [...heads, ...questions(written, left, measure), ...known.words] }
}

const CHOICE = { h: 40, gap: 10 }
/** Where each choice is: beside each other where each is said whole on its own, else one under the other. */
function choicesAt({ choices, chosen }: Asking, over: string | null, top: number, w: number, measure: Measure): Row[] {
  const all = w - SIDE * 2
  const half = (all - CHOICE.gap) / 2
  const across = choices.length > 1 && choices.every(({ label }) => measure(label, 15, 500) < half - 32) ? 2 : 1
  return choices.map(({ key }, i) => ({
    key,
    x: SIDE + (i % across) * (half + CHOICE.gap),
    y: top + Math.floor(i / across) * (CHOICE.h + CHOICE.gap),
    w: across === 2 ? half : all,
    h: CHOICE.h,
    kind: 'choice',
    look: key === chosen ? 'chosen' : chosen === null ? lookOf(key, over) : 'rests',
  }))
}

function choiceWord({ key, x, y, w, h, look }: Row, label: string, measure: Measure): Word {
  const [text = ''] = lined(label, w - 24, 1, (t) => measure(t, 15, 500))
  const ink = look === 'rests' ? 'ink' : 'on'
  const at = { x: x + w / 2, y: y + h / 2 + 5 }
  return { id: `choice ${key} ${look}`, text, ...at, size: 15, weight: 500, ink, from: 'middle' }
}

/** The decision has the board: its question, its choices under it, and what came of one. */
function decided(asking: Asking, over: string | null, { w, h }: Size, measure: Measure): Page {
  const large = h < 230 ? 17 : 21
  const lines = lined(asking.question, w - SIDE * 2, 3, (t) => measure(t, large, 600))
  const question = lines.map((text, i): Word => {
    const y = 64 + i * large * 1.24 + large * STANDS
    return { id: `question ${String(i)}`, text, x: SIDE, y, size: large, weight: 600, ink: 'ink' }
  })
  const rows = choicesAt(asking, over, 64 + lines.length * large * 1.24 + 14, w, measure)
  const choices = rows.map((row, i) => choiceWord(row, asking.choices[i]?.label ?? '', measure))
  const [says = ''] = lined(asking.says, w - SIDE * 2, 1, (t) => measure(t, 13, 500))
  const y = (rows.at(-1)?.y ?? 0) + CHOICE.h + 20
  const came: Word[] = says ? [{ id: `came ${says}`, text: says, x: SIDE, y, size: 13, weight: 500, ink: 'soft' }] : []
  const ink = over === BACK ? 'ink' : 'soft'
  const back: Word = { id: 'back', text: 'Back', x: SIDE, y: 22 + 14 * STANDS, size: 14, weight: 500, ink }
  const way: Row = { key: BACK, x: SIDE - OUT, y: 14, w: 58, h: 30, kind: 'line', look: lookOf(BACK, over) }
  return { words: [back, ...question, ...choices, ...came], marks: [], rows: [way, ...rows] }
}

/** Where all of it goes. */
/** On a phone there is only room for what matters most, as large as it is read from there. */
function short({ head, said }: Written, { w, h }: Size, measure: Measure): Page {
  const lines = lined(head ?? said.text, w - SIDE, 2, (t) => measure(t, SHORT, 600))
  const from = h / 2 - ((lines.length - 1) * SHORT * 1.25) / 2 + SHORT * 0.36
  return {
    words: lines.map((text, i) => ({
      id: `short ${text} ${String(i)}`,
      text,
      x: w / 2,
      y: from + i * SHORT * 1.25,
      size: SHORT,
      weight: 600,
      ink: 'ink',
      from: 'middle',
    })),
    marks: [],
    rows: [],
  }
}
/** A board this narrow has room for no more; and so large is what is on it. */
const NARROW = 340
const SHORT = 18

export function pageOf(written: Written, size: Size, measure: Measure): Page {
  const { said, head, asked, knows, asking, over, made } = written
  if (made) return made(size, measure)
  if (size.w < NARROW) return short(written, size, measure)
  if (asking) return decided(asking, over, size, measure)
  if (asked.length + knows.length === 0) {
    const [alone, other] = [
      aloneOn(said, size, measure),
      aside({ ...written, said: { ...said, soon: null } }, size, measure),
    ]
    return { ...alone, words: [...alone.words, ...other.words], rows: other.rows }
  }
  const lays = asked.length > 0 ? talked : hasSides(written, size) ? beheld : listed
  const page = lays(written, size, measure)
  const other = aside(written, size, measure)
  return {
    ...page,
    words: [
      ...headed(head ?? said.text, head !== null, size, said.bar !== false, measure),
      ...other.words,
      ...page.words,
    ],
    rows: [...other.rows, ...page.rows],
  }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** How far down from its place what is new comes, in pixels; and what goes is gone by this part of the way. */
const COMES = 9
const GOES = 0.4

type Placed = Pick<Word, 'id' | 'x' | 'y' | 'there' | 'late' | 'lasts' | 'out' | 'with'>
/** Its own part of the way: what sets out later is there with the rest. */
function ownPart({ late = 0, lasts }: Placed, t: number): number {
  const part = Math.min(1, Math.max(0, (t - late) / (lasts ?? Math.max(0.4, 1 - late))))
  return lasts === undefined ? part : smooth(part)
}
/** What sets out by itself goes across first and then up or down, so that none is over another on the way (laid.test.ts). */
const CROSSES = 1.6
const smooth = (t: number) => t * t * (3 - 2 * t)
function onWay(from: Placed, one: Placed, own: number): { x: number; y: number } {
  if (one.lasts === undefined) return { x: mix(from.x, one.x, own), y: mix(from.y, one.y, own) }
  const [across, along] = [Math.min(1, own * CROSSES), Math.max(0, own * CROSSES - (CROSSES - 1))]
  return { x: mix(from.x, one.x, smooth(across)), y: mix(from.y, one.y, smooth(along)) }
}
/** What stays goes to where it is next, what is new comes a little after, and what isn't there any more goes first. `on`: what else
 * of one changes on the way. */
function going<T extends Placed>(
  was: readonly T[],
  is: readonly T[],
  t: number,
  on: (one: T, from: T | undefined, t: number) => T = (one) => one,
): T[] {
  const had = new Map(was.map((one) => [one.id, one]))
  const has = new Set(is.map((one) => one.id))
  const fades = Math.max(0, 1 - t / GOES)
  return [
    ...was.filter((one) => !has.has(one.id) && fades > 0).map((one) => ({ ...one, there: (one.there ?? 1) * fades })),
    ...is.map((one) => {
      const [from, own] = [had.get(one.id), ownPart(one, t)]
      if (!from) {
        const comes = Math.min(1, Math.max(0, (own - GOES * 0.5) / (1 - GOES * 0.5)))
        const at = one.out
          ? { x: mix(one.out.x, one.x, own), y: mix(one.out.y, one.y, own) }
          : { x: one.x, y: one.y + (1 - comes) * COMES }
        return on({ ...one, ...at, there: (one.there ?? 1) * comes }, undefined, own)
      }
      // What goes with others is put with them (`together`).
      const at = one.with ? {} : onWay(from, one, own)
      return on({ ...one, ...at, there: mix(from.there ?? 1, one.there ?? 1, own) }, from, own)
    }),
  ]
}

/** A word is as large as it is on its way, and a shape as wide and tall; one that grows does so out of where its words are. */
function wordOn(one: Word, from: Word | undefined, t: number): Word {
  if (!from) return one
  if (!one.with) return { ...one, size: mix(from.size, one.size, t) }
  return together(one, from, { is: one.with, was: from.with ?? from }, t)
}
/** The words of one line go together, and it is small from early on. Where it has other rows there, a word first goes down to its own and then
 * along that: none is on another, and none is ever missing. */
const ROWS = 0.3
function together(one: Word, from: Word, by: { is: Out; was: Out }, t: number): Word {
  const size = mix(from.size, one.size, Math.min(1, t * 2.5))
  const at = onWay({ ...by.was, id: '' }, { ...by.is, id: '', lasts: 1 }, t)
  const [down, along] = [smooth(Math.min(1, t / ROWS)), smooth(Math.min(1, Math.max(0, t / ROWS - 1)))]
  const [x, y] = [
    mix((from.x - by.was.x) / from.size, (one.x - by.is.x) / one.size, along),
    mix((from.y - by.was.y) / from.size, (one.y - by.is.y) / one.size, down),
  ]
  return { ...one, size, x: at.x + x * size, y: at.y + y * size }
}
function boxOn(one: Box, from: Box | undefined, t: number): Box {
  if (from) return { ...one, w: mix(from.w, one.w, t), h: mix(from.h, one.h, t) }
  return one.grows ? { ...one, w: one.w * mix(0.3, 1, t), h: one.h * mix(0.2, 1, t) } : one
}

const pictureOn = (one: Picture, from: Picture | undefined, t: number): Picture =>
  from ? { ...one, w: mix(from.w, one.w, t), h: mix(from.h, one.h, t) } : one

const betweenOf = (a: Out, b: Out, t: number): Out => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) })
const strokesOn = (was: readonly Stroke[], is: readonly Stroke[], t: number): Stroke[] =>
  is.map((one) => {
    const had = was.find((w) => w.id === one.id)
    if (had) return { ...one, from: betweenOf(had.from, one.from, t), to: betweenOf(had.to, one.to, t) }
    const { late = 0 } = one
    return { ...one, far: Math.min(1, Math.max(0, (t - late) / Math.max(0.3, 1 - late))) }
  })

/** The leaf that is turned from the pages that were open to those that are: beside it is what stays, and what it uncovers. */
function turned(was: Page, is: Page, t: number): Pick<Page, 'pictures' | 'fold'> | null {
  if (!was.book || !is.book || was.book.at === is.book.at) return null
  const { spine } = is.book
  const on = is.book.at > was.book.at
  const open = ({ pictures = [] }: Page, right: boolean) =>
    pictures.find((p) => !p.under && p.x + p.w / 2 > spine === right)
  const [front, back, stays] = [open(was, on), open(is, !on), open(was, !on)]
  if (!front || !back) return null
  const lies = (is.pictures ?? []).filter((p) => p.id !== back.id)
  const { y, w, h } = back
  return {
    pictures: stays ? [...lies, stays] : lies,
    fold: { front: front.of, back: back.of, t, on, spine, y, w, h },
  }
}

/** What is pointed at is so at once; what she read goes to where it is next. */
const GOES_TOO = /^read /u
const overOn = (was: readonly Box[], is: readonly Box[], t: number): Box[] => {
  const goes = (all: readonly Box[]) => all.filter((one) => GOES_TOO.test(one.id))
  return [...going(goes(was), goes(is), t, boxOn), ...is.filter((one) => !GOES_TOO.test(one.id))]
}

/** What is said over the thing itself is said once it lies still. */
const OVER_IT = /^(hand|note|pick|was|is) /u

/** A press and a tag are there at once, and what they say with them: never one without its words, nor these without it. */
const PRESSED = /^(press|choice) /u
const isRead = ({ id }: Word) => !PRESSED.test(id) && !OVER_IT.test(id)

/** The board on its way from one page to the next, 0…1. What is pressed is where it is going from the first. */
export function between(was: Page, is: Page, t: number): Page {
  const words = [
    ...going(was.words.filter(isRead), is.words.filter(isRead), t, wordOn),
    ...is.words.filter((w) => !isRead(w)),
  ]
  const turns = turned(was, is, t)
  return {
    words: turns ? words.filter((w) => !OVER_IT.test(w.id)) : words,
    marks: going(was.marks, is.marks, t),
    rows: is.rows,
    boxes: going(was.boxes ?? [], is.boxes ?? [], t, boxOn),
    pictures: going(was.pictures ?? [], is.pictures ?? [], t, pictureOn),
    strokes: strokesOn(was.strokes ?? [], is.strokes ?? [], t),
    over: turns ? [] : overOn(was.over ?? [], is.over ?? [], t),
    ...turns,
  }
}

const placesOf = ({ words, marks, boxes = [], pictures = [], strokes = [], over = [] }: Page) => [
  ...words,
  ...marks,
  ...boxes,
  ...pictures,
  ...over.filter((one) => GOES_TOO.test(one.id)),
  ...strokes.map(({ id, to, there }) => ({ id, ...to, there: there ?? 1 })),
]

const said = ({ x, y, there = 1 }: Placed) => `${String(x)} ${String(y)} ${String(there)}`
/** What is pressed or pointed at is so at once. */
const AT_ONCE = /^(choice|pick|press|tab|turn) /u
/** Whether anything of it is elsewhere than it was: what the pointer is over isn't gone to, it is there. */
export const moves = (was: Page, is: Page): boolean => {
  const own = (page: Page) => placesOf(page).filter(({ id }) => !AT_ONCE.test(id))
  const [had, has] = [own(was), own(is)]
  const at = new Map(had.map((one) => [one.id, said(one)]))
  return has.length !== had.length || has.some((one) => at.get(one.id) !== said(one))
}
