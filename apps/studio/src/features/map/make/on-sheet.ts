// What is on the sheet of something Sophia makes (docs/plans/made-on-the-board.md, laid.ts): what was asked, which goes to the part that answers
// it; the leaves of it, and what they look like once there is a picture of them; what she read for a report, which goes to the page that
// cites it; and the ways from one screen to the next. Nothing is drawn that nobody has told. Pure.
import type { Box, Picture, Stroke, Word } from '../set/ink.ts'
import type { Doing } from './doing.ts'
import { column, tagWord, type On } from './column.ts'
import { inParts, isBook, PAGES, partOn, wipedOn, type Laid, type Rect } from './laid.ts'
import { isSeen, type Kind, type Making, type Past, type Place } from './making.ts'

export interface Sheet extends On {
  m: Making
  doing: Doing
  over: string | null
  sheet: Rect
  laid: readonly Laid[]
  /** On a phone nothing is pressed on the board itself. */
  narrow: boolean
}

/** The place of a part on the board, where its leaf is there to be seen. */
export function placed({ laid }: Pick<Sheet, 'laid'>, place: Place): Rect | null {
  const on = laid.find((l) => l.open && l.leaf.id === place.leaf)
  return on ? partOn(on.at, place) : null
}

/** Whether there is something of that leaf to look at: until then it has the words it was asked in. */
const isShown = ({ m, laid }: Pick<Sheet, 'm' | 'laid'>, leaf: string): boolean =>
  m.standing !== 'failed' && laid.some((l) => l.leaf.id === leaf && l.leaf.picture !== null)

/** How long one line takes on its way, as a part of all of it; the last sets out in time to be there with the rest. */
const LASTS = 0.55
const setsOut = (nth: number, many: number) => ({
  late: many < 2 ? 0 : (nth * (1 - LASTS)) / (many - 1),
  lasts: LASTS,
})

/** Each word of a line by itself: there it may have other rows, and they are the same words. */
function apart(rows: readonly Word[], id: string, { measure }: On): Word[] {
  const first = rows[0] ?? { x: 0, y: 0 }
  let nth = 0
  return rows.flatMap((row) => {
    let before = ''
    return row.text.split(' ').map((text): Word => {
      const x = row.x + (before === '' ? 0 : measure(`${before} `, row.size, row.weight))
      before = before === '' ? text : `${before} ${text}`
      return { ...row, id: `${id} ${String(nth++)}`, text, x, with: { x: first.x, y: first.y } }
    })
  })
}

const SMALL: Readonly<Record<Kind, number>> = { page: 10.5, report: 9.2, prototype: 9.6 }
/** What was asked, a line each: large while that is all there is, and within the part that answers it once there are parts. */
export function asked(on: Sheet): Word[] {
  const { m, s, sheet } = on
  const within = inParts(m)
  // What she reads comes in beside what was asked.
  const wide = sheet.w * (m.kind === 'report' ? PAGES : 1) - 34 * s
  let y = sheet.y + 26 * s
  return m.lines.flatMap((line, i): Word[] => {
    const [id, goes] = [`asked ${line.id}`, setsOut(i, m.lines.length)]
    if (within) {
      const place = m.places?.find((p) => p.line === line.id)
      const at = place && placed(on, place)
      if (!at || isShown(on, place.leaf)) return []
      const size = SMALL[m.kind] * s
      // As many lines as the part has room for.
      const most = Math.max(1, Math.min(4, Math.floor((at.h - 6 * s) / (size * 1.28))))
      const small = { x: at.x + 7 * s, y: at.y + 6 * s, w: at.w - 11 * s, size, ink: 'ink' as const, most }
      return apart(column(id, line.text, small, on).words, id, on).map((word) => ({ ...word, ...goes }))
    }
    const large = { x: sheet.x + 26 * s, y, w: wide, size: 18 * s, ink: 'ink' as const, most: 2 }
    const { words, to } = column(id, line.text, large, on)
    y = to + 20 * s
    return apart(words, id, on).map((word) => ({ ...word, ...goes }))
  })
}

/** What nobody asked for is on it too: until there is a picture of that it says what it is. */
export function named(on: Sheet): Word[] {
  const { m, s, laid } = on
  if (!inParts(m)) return []
  const size = SMALL[m.kind] * s
  const places = m.places ?? []
  const own = places.flatMap((p) => {
    const at = p.line === null && !isShown(on, p.leaf) ? placed(on, p) : null
    return at ? [{ id: p.id, text: p.label, at }] : []
  })
  const rest = laid.flatMap(({ leaf, at }) =>
    places.some((p) => p.leaf === leaf.id) || isShown(on, leaf.id) ? [] : [{ id: leaf.id, text: leaf.label, at }],
  )
  return [...own, ...rest].flatMap(({ id, text, at }) => {
    const is = {
      x: at.x + 7 * s,
      y: at.y + 5 * s,
      w: at.w - 11 * s,
      size,
      ink: 'soft' as const,
      most: at.h > 34 * s ? 3 : 1,
    }
    return column(`named ${id}`, text, is, on).words
  })
}

const ROUND: Readonly<Record<Kind, number>> = { page: 9, report: 3, prototype: 12 }
/** The page has one leaf, and it is there from the first. */
const paperId = ({ kind }: Making, id: string) => (kind === 'page' ? 'sheet' : `leaf ${id}`)

/** The leaves themselves, and the parts of them, each grown round the line it answers; one that answers none is only its place. */
export function papers(on: Sheet, words: readonly Word[]): Box[] {
  const { m, s, sheet, laid } = on
  if (m.standing === 'asked') return []
  const r = ROUND[m.kind] * s
  const own = laid.map(({ leaf, at, nth }): Box => ({
    id: paperId(m, leaf.id),
    ...at,
    r,
    fill: 'paper',
    line: 'thin',
    late: m.kind === 'page' ? 0 : nth * 0.05,
  }))
  const all: Box[] =
    own.length > 0 || m.kind !== 'page' ? own : [{ id: 'sheet', ...sheet, r, fill: 'paper', line: 'thin' }]
  return [...all, ...parts(on, words)]
}
function parts(on: Sheet, words: readonly Word[]): Box[] {
  const { m, s } = on
  return (m.places ?? []).flatMap((place): Box[] => {
    const at = placed(on, place)
    if (!at) return []
    const nth = m.lines.findIndex((l) => l.id === place.line)
    const goes = setsOut(Math.max(0, nth), m.lines.length)
    const from = words.some((w) => w.id === `asked ${place.line ?? ''} 0`)
    return [
      {
        id: `part ${place.id}`,
        ...at,
        r: 6 * s,
        line: place.line === null ? 'dash' : 'hers',
        there: isShown(on, place.leaf) ? 0 : place.line === null ? 0.5 : 1,
        late: Math.min(0.75, goes.late + 0.2),
        ...(from && { grows: true }),
      },
    ]
  })
}

/** What each leaf looks like; and over those that are open, as far as the hand has it, what they looked like before. */
export function pictures(on: Sheet, was: Past | undefined, wiped: Rect | null): Picture[] {
  const { m, doing, s, laid } = on
  if (m.standing === 'asked') return []
  const r = ROUND[m.kind] * s
  const there = m.standing === 'failed' || m.standing === 'stopped' ? 0.4 : 1
  const is = laid.flatMap(({ leaf, at, open }): Picture[] =>
    leaf.picture === null
      ? []
      : [{ id: `looks ${leaf.id} ${leaf.picture}`, of: leaf.picture, ...at, r, there, under: !open }],
  )
  if (doing.is !== 'compares' || !was || !wiped) return is
  const edge = wiped.x + wiped.w * doing.wipe
  const before = laid.flatMap(({ leaf, at, open }): Picture[] => {
    const of = was.leaves.find((l) => l.id === leaf.id)?.picture
    const upTo = Math.min(1, Math.max(0, (edge - at.x) / at.w))
    return open && of && upTo > 0 ? [{ id: `was ${leaf.id} ${of}`, of, ...at, r, there: 1, upTo }] : []
  })
  return [...is, ...before]
}
export const wipes = ({ m, laid }: Sheet, was: Past | undefined): Rect | null =>
  was ? wipedOn(m, was.leaves, laid) : null

/** A prototype's screens have their names under them, and the way from each to the next is drawn from where it is pressed. */
export function flow({ m, s, measure, laid, doing }: Sheet): { words: Word[]; strokes: Stroke[] } {
  if (m.kind !== 'prototype' || m.standing === 'asked') return { words: [], strokes: [] }
  const at = new Map(laid.map((l) => [l.leaf.id, l]))
  const used = doing.is === 'uses'
  // Used it is seen from nearer.
  const size = (used ? 7.5 : 11) * s
  return {
    words: laid.flatMap(({ leaf, at: is, open }): Word[] => {
      if (used && open) return []
      const [text = ''] = column(
        '',
        leaf.label,
        { x: 0, y: 0, w: is.w + 20 * s, size, ink: 'soft', most: 1 },
        { s, measure },
      ).words.map((w) => w.text)
      const under = { x: is.x + is.w / 2, y: is.y + is.h + size + 6 * s }
      return [{ id: `name ${leaf.id}`, text, ...under, size, weight: 500, ink: 'soft', from: 'middle' }]
    }),
    strokes: m.ways.flatMap((way, i): Stroke[] => {
      const [from, to] = [at.get(way.from), at.get(way.to)]
      // A way back is taken by pressing it, and not drawn over what is between.
      if (!from || !to || to.nth !== from.nth + 1) return []
      const spot = partOn(from.at, way)
      const [y, gap] = [spot.y + spot.h / 2, 5 * s]
      return [
        {
          id: `way ${way.id}`,
          from: { x: from.at.x + from.at.w + gap, y },
          to: { x: to.at.x - gap, y: to.at.y + to.at.h * 0.3 },
          late: Math.min(0.7, 0.25 + i * 0.2),
        },
      ]
    }),
  }
}

/** What she reads comes in from where she is, one under the other, and goes to the page that cites it once that is written. */
const SLIP = { h: 17, gap: 4, size: 9.6, most: 9 }
export function readings(on: Sheet): { words: Word[]; boxes: Box[] } {
  const { m, sheet, s } = on
  if (m.kind !== 'report' || m.standing === 'asked' || isBook(m)) return { words: [], boxes: [] }
  const written = isSeen(m)
  const all = m.reads.map((read, i) => (written ? cited(on, read.leaf, i) : slip(on, read.name, i)))
  const x = sheet.x + sheet.w * PAGES + 14 * s
  const head: Word[] =
    m.reads.length > 0 && !written
      ? [{ id: 'reads', text: 'What she has read', x, y: sheet.y + 10 * s, size: 10.5 * s, weight: 500, ink: 'soft' }]
      : []
  return {
    words: [...head, ...all.flatMap((a) => (a ? [a.word] : []))],
    boxes: all.flatMap((a) => (a ? [a.box] : [])),
  }
}
interface Slip {
  word: Word
  box: Box
}
const slipAt = (i: number, sheet: Rect, s: number) => sheet.y + 18 * s + i * (SLIP.h + SLIP.gap) * s
const readId = (i: number) => `read ${String(i)}`
function slip({ m, sheet, s, measure }: Sheet, name: string, i: number): Slip | null {
  const more = m.reads.length - SLIP.most
  if (i > SLIP.most || (i === SLIP.most && more <= 0)) return null
  const at = {
    x: sheet.x + sheet.w * PAGES + 12 * s,
    y: slipAt(i, sheet, s),
    w: sheet.w * (1 - PAGES) - 12 * s,
    h: SLIP.h * s,
  }
  const text = i === SLIP.most ? `And ${String(more)} more` : name
  const size = SLIP.size * s
  const [line = ''] = column(
    '',
    text,
    { x: 0, y: 0, w: at.w - 14 * s, size, ink: 'ink', most: 1 },
    { s, measure },
  ).words.map((w) => w.text)
  // From her side of the board, and out of her light.
  const out = { x: sheet.x + sheet.w + 34 * s, y: sheet.y + 40 * s }
  return {
    box: { id: readId(i), ...at, r: 5 * s, fill: 'paper', line: 'thin', out },
    word: {
      id: `${readId(i)} name`,
      text: line,
      x: at.x + 7 * s,
      y: at.y + at.h / 2 + size * 0.35,
      size,
      weight: 500,
      ink: 'ink',
      out: { x: out.x + 7 * s, y: out.y + 12 * s },
    },
  }
}
function cited({ m, laid, sheet, s }: Sheet, leaf: string | null, i: number): Slip | null {
  const on = laid.find((l) => l.leaf.id === leaf)
  if (!on) return null
  const nth = m.reads.slice(0, i).filter((r) => r.leaf === leaf).length
  const d = 12 * s
  const at = { x: on.at.x + 6 * s + nth * (d + 3 * s), y: on.at.y + on.at.h - d / 2, w: d, h: d }
  const from = { x: sheet.x + sheet.w * PAGES + 18 * s, y: slipAt(i, sheet, s) + 3 * s }
  const goes = { ...setsOut(i, m.reads.length), out: from }
  const box: Box = { id: `${readId(i)} on`, ...at, r: d / 2, fill: 'hers', ...goes }
  const nthOf = tagWord(`${readId(i)} nth`, String(i + 1), box, 8 * s)
  return { box, word: { ...nthOf, ...goes, out: { x: from.x + d / 2, y: from.y + d / 2 + 2.8 * s } } }
}
