// What people say of something Sophia makes, on its sheet (docs/plans/made-on-the-board.md): what someone only said of a part, and, for whoever
// approves it, what was asked, each line at the part that answers it, to be ticked as it is seen there. Pure.
import type { Box, Mark, Word } from '../set/ink.ts'
import { column, tagWord } from './column.ts'
import { commentKey, tickKey } from './doing.ts'
import { type Rect } from './laid.ts'
import type { Line } from './making.ts'
import { placed, type Sheet } from './on-sheet.ts'
import { about, layers, NOTHING, type Layer } from './over-sheet.ts'

/** What someone only said of a part is there as their initial, on the version they said it of; and in their words while it is pointed at. */
const SAID = { d: 17, gap: 3 }
export function comments(on: Sheet): Layer {
  const { m, doing, over, s, sheet, measure } = on
  if (doing.is === 'checks') return NOTHING
  const at = doing.is === 'past' ? doing.version : m.version
  const all = m.notes.filter((n) => n.kind === 'comment' && n.on === at)
  const size = 11 * s
  return layers(
    all.map((note): Layer => {
      const place = m.places?.find((p) => p.id === note.place)
      const part = place && placed(on, place)
      if (!part) return NOTHING
      const nth = all.filter((n) => n.place === note.place).indexOf(note)
      const [key, d] = [commentKey(note.id), SAID.d * s]
      const disc = { x: part.x + part.w - d * 0.7 - nth * (d + SAID.gap * s), y: part.y - d * 0.3, w: d, h: d }
      const id = `note comment ${note.id}`
      const own: Layer = {
        boxes: [{ id, ...disc, r: d / 2, fill: 'ink' }],
        words: [tagWord(id, note.who.slice(0, 1), disc, size)],
        rows: [{ key, ...disc, kind: 'part', look: 'rests' }],
      }
      if (over !== key && doing.comment !== note.id) return own
      const said = { x: 0, y: 0, w: sheet.w * 0.72, size, weight: 600, ink: 'on', most: 1 } as const
      const [line = ''] = column('', `${note.who}: “${note.text}”`, said, on).words.map((w) => w.text)
      const w = measure(line, size, 600) + 14 * s
      const x = Math.max(sheet.x, Math.min(disc.x + d - w, sheet.x + sheet.w - w))
      // Over the part, and not on it: what they speak of is seen as it is read. Where there is no room there it is under it.
      const [above, below] = [part.y - 25 * s, part.y + part.h + 7 * s]
      const tag = { x, y: above > sheet.y - 12 * s ? above : below, w, h: 18 * s }
      return layers([
        own,
        {
          boxes: [{ id: `${id} said`, ...tag, r: 9 * s, fill: 'ink' }],
          words: [tagWord(`${id} said`, line, tag, size)],
          rows: [],
        },
      ])
    }),
  )
}

const TICK = { h: 20, mark: 10, words: 21, foot: 23 }
/** One of them: its tag over its part, or at the foot of the sheet, where that is said, with no part marked for it. */
function toTick(on: Sheet, line: Line, part: Rect | null, lost: number): Layer {
  const { doing, over, s, sheet, measure } = on
  const [key, ticked, size] = [tickKey(line.id), doing.ticked.includes(line.id), 11 * s]
  const text = part ? line.text : `${line.text} (no part is marked for it)`
  const said = { x: 0, y: 0, w: sheet.w * (part ? 0.6 : 0.94), size, weight: 600, ink: 'ink', most: 1 } as const
  const [words = ''] = column('', text, said, on).words.map((w) => w.text)
  const w = measure(words, size, 600) + (TICK.words + 9) * s
  const at = part
    ? // Over a small part it would be all there is to see of it.
      { x: Math.min(part.x - 3 * s, sheet.x + sheet.w + 4 * s - w), y: part.y - (part.h < 44 * s ? 25 : 11) * s }
    : { x: sheet.x + 8 * s, y: sheet.y + sheet.h - (26 + lost * TICK.foot) * s }
  const [id, tag] = [`pick tick ${line.id}`, { ...at, w, h: TICK.h * s }]
  const line0 = ticked ? 'hers' : over === key ? 'strong' : 'dash'
  const edge: Box[] = part ? [{ id: `${id} on`, ...about(part, 3 * s), r: 8 * s, line: line0 }] : []
  const word: Word = { id, text: words, x: at.x + TICK.words * s, y: at.y + 13.9 * s, size, weight: 600, ink: 'ink' }
  const why = ticked ? 'done' : 'rest'
  const mark: Mark = {
    id: `${id} ${why}`,
    x: at.x + TICK.mark * s,
    y: at.y + (TICK.h / 2) * s,
    why,
    k: Math.min(1, 1.3 * s),
  }
  const own: Box = { id, ...tag, r: 10 * s, fill: 'paper', line: 'thin' }
  return {
    boxes: [...edge, own],
    words: [word],
    marks: [mark],
    rows: [tag, ...(part ? [about(part, 3 * s)] : [])].map((is) => ({ key, ...is, kind: 'part', look: 'rests' })),
  }
}
/** All of them that are on what is open: one on another page is there as soon as those before it are ticked. */
export function checks(on: Sheet): Layer {
  const { m, doing } = on
  if (doing.is !== 'checks') return NOTHING
  const all = m.lines.map((line) => ({ line, place: m.places?.find((p) => p.line === line.id) }))
  const lost = all.filter((a) => !a.place)
  return layers(
    all.map(({ line, place }): Layer => {
      const part = place ? placed(on, place) : null
      if (place && !part) return NOTHING
      return toTick(
        on,
        line,
        part,
        lost.findIndex((a) => a.line === line),
      )
    }),
  )
}
