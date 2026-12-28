// What is over something Sophia makes, on its sheet (docs/plans/made-on-the-board.md): the part that is pointed at or picked, what was asked of one
// and waits for a version, who is at which, where the one before ends, which pages are open and which versions there are. Pure.
import type { Box, Page, Row, Word } from '../set/ink.ts'
import type { Known } from '../set/knows.ts'
import { column, tagWord } from './column.ts'
import { commentKey, leafKey, placeKey, placeOf, SHEET_KEY, spreadOf, turnsTo, versionKey } from './doing.ts'
import { isBook, round, type Rect } from './laid.ts'
import { placed, type Sheet } from './on-sheet.ts'

export type Layer = Pick<Page, 'words' | 'rows'> & { boxes: readonly Box[]; marks?: Page['marks'] }
export const NOTHING: Layer = { words: [], rows: [], boxes: [] }
export const layers = (all: readonly Layer[]): Layer => ({
  words: all.flatMap((l) => l.words),
  rows: all.flatMap((l) => l.rows),
  boxes: all.flatMap((l) => l.boxes),
  marks: all.flatMap((l) => l.marks ?? []),
})

const lookFor = (key: string, over: string | null): Row['look'] => (key === over ? 'over' : 'rests')
export const about = ({ x, y, w, h }: Rect, by: number): Rect => ({
  x: x - by,
  y: y - by,
  w: w + by * 2,
  h: h + by * 2,
})

/** A small tag on the upper edge of a part. */
const tagAt = ({ x, y }: Rect, wide: number, s: number) => ({
  x: x - 3 * s,
  y: y - 19 * s,
  w: wide + 14 * s,
  h: 17 * s,
  r: 6 * s,
})

/** Each part, once there is something to say of it: pointed at it is outlined, and picked it stays so. */
export function picks(on: Sheet): Layer {
  const { m, doing, over, s, measure } = on
  if (m.standing !== 'ready' || !m.places || ['compares', 'uses', 'past', 'checks'].includes(doing.is)) return NOTHING
  const pointed = placeOf(over)
  const all = m.places.flatMap((p) => {
    const at = placed(on, p)
    return at ? [{ p, at, strong: p.id === doing.place || p.id === pointed }] : []
  })
  const name = all.find(({ p }) => p.id === (doing.place ?? pointed))
  const size = 11 * s
  const tag = name && tagAt(name.at, measure(name.p.label, size, 600), s)
  return {
    rows: all.map(({ p, at }): Row => ({ key: placeKey(p.id), ...at, kind: 'part', look: 'rests' })).toReversed(),
    boxes: [
      ...all
        .filter(({ strong }) => strong || doing.is === 'picks')
        .map(({ p, at, strong }): Box => {
          const line = strong ? 'strong' : 'dash'
          return { id: `pick ${p.id}`, ...about(at, 3 * s), r: 8 * s, line, there: strong ? 1 : 0.7 }
        }),
      ...(tag ? [{ id: 'pick name', ...tag, fill: 'hers' } as const] : []),
    ],
    words: name && tag ? [tagWord('pick name', name.p.label, tag, size)] : [],
  }
}

/** What was asked of a part stays pinned to it, in its own words, until a version has it. Of one before, where that was asked: what it was is
 * said at the left, whole. */
export function notes(on: Sheet): Layer {
  const { m, doing, s, sheet, measure } = on
  const size = 11 * s
  const past = doing.is === 'past'
  return layers(
    m.notes
      .filter((n) => n.kind === 'change' && (past ? n.on === doing.version : n.done === null))
      .map((note): Layer => {
        const place = m.places?.find((p) => p.id === note.place)
        const at = place && placed(on, place)
        if (!at) return NOTHING
        const text = past ? `${note.who} asked here` : `${note.who}: “${note.text}”`
        const said = { x: 0, y: 0, w: sheet.w * 0.72, size, weight: 600, ink: 'on', most: 1 } as const
        const [line = ''] = column('', text, said, on).words.map((w) => w.text)
        const w = measure(line, size, 600) + 14 * s
        const x = Math.min(Math.max(at.x - 3 * s, at.x + at.w - w + 5 * s), sheet.x + sheet.w + 6 * s - w)
        const y = past ? at.y + at.h - 6 * s : at.y - 10 * s
        const id = `note ${note.id}`
        const box: Box = { id, x, y, w, h: 18 * s, r: 9 * s, fill: 'you' }
        return { boxes: [box], words: [tagWord(id, line, box, size)], rows: [] }
      }),
  )
}

/** Under the book, at the one side of what is said there and then at the other: past the arrow that turns it. */
const PAST = 54
const elsewhereAt = ({ x, w }: Rect, wide: number, nth: number, s: number) =>
  nth % 2 === 0 ? x + w / 2 + PAST * s : x + w / 2 - PAST * s - wide
/** Their words on that part are read just now, with their name: that they are at it isn’t said again. */
const speaks = ({ m, over, doing }: Sheet, name: string, place: string): boolean =>
  m.notes.some(
    (n) =>
      n.kind === 'comment' &&
      n.who === name &&
      n.place === place &&
      (over === commentKey(n.id) || doing.comment === n.id),
  )
/** Whoever is at it has their name at what they point at; at another page, under the book, and a press goes there. */
export function hands(on: Sheet): Layer {
  const { m, s, measure, laid } = on
  const size = 11 * s
  const open = round(laid.filter((l) => l.open).map((l) => l.at))
  let nth = 0
  return layers(
    m.hands.map(({ actor, name, place: id }): Layer => {
      const place = m.places?.find((p) => p.id === id)
      if (!place || !open) return NOTHING
      const at = placed(on, place)
      const leaf = m.leaves?.findIndex((l) => l.id === place.leaf) ?? -1
      const says = at ? `${name} points here` : `${name} is on page ${String(leaf + 1)}${on.narrow ? '' : ' ›'}`
      const wide = measure(says, size, 600) + 14 * s
      const tag = at
        ? { x: at.x + at.w - wide + 5 * s, y: at.y + at.h - 6 * s, w: wide, h: 18 * s }
        : { x: elsewhereAt(open, wide, nth++, s), y: open.y + open.h + 1.5 * s, w: wide, h: 18 * s }
      const own: readonly Box[] = at ? [{ id: `hand ${actor} on`, ...about(at, 2.5 * s), r: 8 * s, line: 'you' }] : []
      if (speaks(on, name, id)) return { boxes: own, words: [], rows: [] }
      const box: Box = { id: `hand ${actor}`, ...tag, r: 9 * s, fill: 'you' }
      const word = tagWord(`hand ${actor}`, says, tag, size)
      if (!at)
        return { boxes: [box], words: [word], rows: [{ key: leafKey(leaf), ...tag, kind: 'part', look: 'rests' }] }
      return {
        boxes: [...own, box],
        words: [word],
        rows: [],
      }
    }),
  )
}

/** Between the one before and this one: which is which, at each side of where the hand has the edge; and the part that is otherwise. */
export function wiped(on: Sheet, at: Rect, version: number): Layer {
  const { s, measure, doing, m } = on
  const x = at.x + at.w * doing.wipe
  const size = 11 * s
  const tag = (id: string, text: string, right: boolean) => {
    const w = measure(text, size, 600) + 14 * s
    // A screen has nothing at its head, and a page nothing at its foot.
    const y = m.kind === 'prototype' ? at.y + 5 * s : at.y + at.h - 25 * s
    const by = Math.min(8 * s, at.w * 0.04)
    const is = { x: right ? at.x + at.w - w - by : at.x + by, y, w, h: 17 * s }
    const box: Box = { id, ...is, r: 6 * s, fill: right ? 'hers' : 'ink' }
    return { box, word: tagWord(id, text, is, size) }
  }
  // On a phone's screen there is room for one word at each side.
  const [was, is] = [
    tag('was', at.w < 200 * s ? 'Before' : `Version ${String(version)}`, false),
    tag('is', 'Now', true),
  ]
  // It is taken by the hand from side to side: that is what is on it.
  const held = { x: x - 13 * s, y: at.y + at.h / 2 - 9 * s, w: 26 * s, h: 18 * s }
  const other = (m.places ?? []).filter((p) =>
    m.notes.some((n) => n.place === p.id && n.done !== null && n.on >= version),
  )
  const parts = other.flatMap((p): Box[] => {
    const part = placed(on, p)
    return part ? [{ id: `other ${p.id}`, ...about(part, 3 * s), r: 8 * s, line: 'dash' }] : []
  })
  return {
    boxes: [
      ...parts,
      { id: 'edge', x: x - s, y: at.y, w: 2 * s, h: at.h, r: s, fill: 'hers' },
      { id: 'edge held', ...held, r: held.h / 2, fill: 'hers' },
      was.box,
      is.box,
    ],
    words: [was.word, is.word, { ...tagWord('is held', '‹ ›', held, 12 * s), y: held.y + held.h / 2 + 3.6 * s }],
    rows: [{ key: SHEET_KEY, ...at, kind: 'part', look: 'rests' }],
  }
}

/** Under a book, which of its pages are open, with the way to the ones beside those; and its outer edges are pressed to turn it. */
export function turning(on: Sheet): Layer {
  const { m, doing, over, s, laid } = on
  if (!isBook(m) || !m.leaves) return NOTHING
  const open = round(laid.filter((l) => l.open).map((l) => l.at))
  if (!open) return NOTHING
  const [first, many, { back, on: next }] = [spreadOf(doing.leaf), m.leaves.length, turnsTo(m, doing.leaf)]
  const [mid, y] = [open.x + open.w / 2, open.y + open.h + 14.5 * s]
  const text = `${String(first + 1)}–${String(Math.min(many, first + 2))} of ${String(many)}`
  const arrow = (to: number | null, right: boolean): Layer => {
    if (to === null) return NOTHING
    const key = leafKey(to)
    const x = mid + (right ? 38 : -38) * s
    const word: Word = {
      id: `turn ${right ? 'on' : 'back'}`,
      text: right ? '›' : '‹',
      x,
      y: y + s,
      size: 17 * s,
      weight: 600,
      ink: over === key ? 'hers' : 'ink',
      from: 'middle',
    }
    const edge = { x: right ? open.x + open.w - 15 * s : open.x - 9 * s, y: open.y, w: 24 * s, h: open.h }
    const rows: Row[] = [
      { key, x: x - 15 * s, y: y - 15 * s, w: 30 * s, h: 22 * s, kind: 'line', look: lookFor(key, over) },
      { key, ...edge, kind: 'part', look: 'rests' },
    ]
    return { words: [word], rows, boxes: [] }
  }
  const pages: Word = { id: 'pages', text, x: mid, y, size: 11.5 * s, weight: 500, ink: 'soft', from: 'middle' }
  return layers([arrow(back, false), arrow(next, true), { words: [pages], rows: [], boxes: [] }])
}

/** One thing at a time has the board: what else she makes waits under it, with how each stands, and a press has that there instead. */
/** The same as its mark says, in a word or two. */
const STANDS: Partial<Record<Known['why'], string>> = {
  new: 'to be made',
  moving: 'under way',
  done: 'ready',
  held: 'stopped',
}
const OTHERS = { y: 251, h: 23, most: 3, gap: 6, size: 11.5 }
export function others(all: readonly Known[], on: Sheet): Pick<Page, 'words' | 'rows' | 'marks'> {
  const { sheet, s, over } = on
  const some = all.slice(0, OTHERS.most)
  const w = Math.min(172 * s, (sheet.w + OTHERS.gap * s) / Math.max(1, some.length) - OTHERS.gap * s)
  const [y, h] = [OTHERS.y * s, OTHERS.h * s]
  const at = some.map((one, i) => ({ one, x: sheet.x + i * (w + OTHERS.gap * s) }))
  return {
    rows: at.map(({ one: { key }, x }) => ({ key, x, y, w, h, kind: 'line', look: lookFor(key, over) })),
    marks: at.map(({ one: { key, why }, x }) => ({ id: `${key} beside ${why}`, x: x + 12 * s, y: y + h / 2, why })),
    words: at.flatMap(({ one: { key, text, why }, x }): Word[] => {
      const size = OTHERS.size * s
      const room = w - 30 * s
      const is = { x: x + 24 * s, y: y + 3.4 * s, w: room, size, ink: 'ink', most: 1 } as const
      const { words } = column(`${key} beside`, text, is, on)
      const [says, from] = [STANDS[why], on.measure(text, size, 500) + 7 * s]
      // Its name comes first: how it stands is said after that where there is room for all of it.
      if (!says || from + on.measure(says, size, 500) > room) return words
      return [...words, ...column(`${key} beside says`, says, { ...is, x: is.x + from, ink: 'soft' }, on).words]
    }),
  }
}

/** Every version there is, on the upper edge of the sheet as the tabs of a file are: a press has that one there. */
const TAB = { w: 21, h: 17, gap: 3 }
export function versions(on: Sheet): Layer {
  const { m, doing, over, s, sheet } = on
  if (m.past.length === 0 || m.version === null || m.standing !== 'ready') return NOTHING
  const all = [...m.past.map((p) => p.version), m.version]
  const at = doing.is === 'past' ? doing.version : m.version
  const from = sheet.x + sheet.w - all.length * (TAB.w + TAB.gap) * s - 6 * s
  const y = sheet.y - TAB.h * s + 2 * s
  const label: Word = {
    id: 'versions',
    text: 'Versions',
    x: from - 7 * s,
    y: y + 11.6 * s,
    size: 11 * s,
    weight: 500,
    ink: 'soft',
    from: 'end',
  }
  const tabs = all.map((version, i): Layer => {
    const [key, is] = [versionKey(version), { x: from + i * (TAB.w + TAB.gap) * s, y, w: TAB.w * s, h: TAB.h * s }]
    const here = version === at
    const ink = here ? 'on' : over === key ? 'ink' : 'soft'
    return {
      boxes: [{ id: `tab ${String(version)}`, ...is, r: 5 * s, fill: here ? 'ink' : 'track' }],
      words: [{ ...tagWord(`tab ${String(version)}`, String(version), is, 11 * s), y: y + 11.6 * s, ink }],
      rows: [{ key, ...is, kind: 'part', look: 'rests' }],
    }
  })
  return layers([{ words: [label], rows: [], boxes: [] }, ...tabs, whatChanged(on, label)])
}
/** Before them, the way to see what is otherwise than in the one before. */
function whatChanged({ m, doing, over, s, measure }: Sheet, { x: to, y, size, text }: Word): Layer {
  if (m.past.length === 0 || !['rests', 'picks'].includes(doing.is)) return NOTHING
  const words = 'See what changed'
  const [x, wide] = [to - measure(text, size, 500) - 16 * s, measure(words, size, 500)]
  const ink = over === 'compare' ? 'hers' : 'ink'
  return {
    boxes: [],
    words: [{ id: 'tab compare', text: words, x, y, size, weight: 500, ink, from: 'end' }],
    rows: [
      { key: 'compare', x: x - wide - 6 * s, y: y - 12 * s, w: wide + 12 * s, h: 17 * s, kind: 'part', look: 'rests' },
    ],
  }
}
