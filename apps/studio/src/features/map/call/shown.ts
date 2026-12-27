// What is shared with everyone, on the wall of the room (docs/plans/call-thread.md): the one this person looks at has the board, with who shows
// it and what waits under it at its left; and each other hangs beside the board, as large as the wall has room for. All of it in parts of the
// board, and what is written in the board's own pixels. Pure.
import type { Mark, Measure, Page, Row, Size, Word } from '../set/ink.ts'
import type { Point } from '../../voice/point-signal.ts'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import { BOARD } from '../set/place.ts'
import { column, type On } from '../make/column.ts'
import { isNarrow, OWN, scaled, type Rect } from '../make/laid.ts'

/** How this person looks at it: from before the board, opened, or put aside for what the board says. */
export type Looks = 'near' | 'open' | 'aside'

/** Between these a picture has the shape it comes with: a phone's screen is tall, and two monitors are very wide. */
const SHAPE = { least: 0.5, most: 2.6 }
export const shapeOf = (w: number, h: number): number =>
  w > 0 && h > 0 ? Math.min(SHAPE.most, Math.max(SHAPE.least, w / h)) : 16 / 9

/** The board's own parts, in the pixels it was laid out for (make/laid.ts): the words at its left, and the rest for the screen. */
const WORDS = { x: 26, w: 172 }
const SCREEN = { x: 212, right: 12, y: 12 }
/** On a phone the board is nearer than the window is wide: so much of it is in sight. */
const NARROW = 0.72

/** Where on the board it stands, as parts of that. */
export function onBoardAt(shape: number, size: Size): Rect {
  const across = BOARD.w / BOARD.h
  if (isNarrow(size)) {
    const w = Math.min(NARROW, (0.94 * shape) / across)
    const h = (w * across) / shape
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }
  }
  const [most, tall] = [(OWN.w - SCREEN.x - SCREEN.right) / OWN.w, 1 - (2 * SCREEN.y) / OWN.h]
  const h = Math.min(tall, (most * across) / shape)
  const w = (h * shape) / across
  return { x: 1 - SCREEN.right / OWN.w - w, y: (1 - h) / 2, w, h }
}

/** Beside the board, on the wall at its left, one under the other: what one doesn't look at now. */
const BESIDE = { x: -0.186, w: 0.162, y: 0.1, tall: 0.36, gap: 0.12 }
export function besideAt(shape: number, nth: number): Rect {
  const across = BOARD.w / BOARD.h
  const [cell, y] = [BESIDE.tall, BESIDE.y + nth * (BESIDE.tall + BESIDE.gap)]
  const h = Math.min(cell, (BESIDE.w * across) / shape)
  const w = (h * shape) / across
  return { x: BESIDE.x + (BESIDE.w - w) / 2, y: y + (cell - h) / 2, w, h }
}

/** Someone points at a place of it. */
export interface Pointed {
  who: string
  mine: boolean
  x: number
  y: number
}
/** Who points at that screen, by their names; whoever left points no more. */
export const pointsOn = (
  points: ReadonlyMap<string, Point>,
  people: readonly RoomParticipant[],
  screen: string,
): readonly Pointed[] =>
  [...points].flatMap(([id, { on, x, y }]) => {
    const person = people.find((p) => p.identity === id)
    return person && on === screen ? [{ who: shortName(person.name), mine: person.local, x, y }] : []
  })

/** What waits under what is shared: what the board had, in a line that goes on being true. */
export interface Under {
  text: string
  says: string | null
  why: Mark['why']
}
export interface Showing {
  /** Who: «Marco is presenting». */
  head: string
  /** The one who looks shares it themselves. */
  mine: boolean
  /** They can keep the call in a small window over their own: there they see who points. */
  keeps: boolean
  /** Whether Sophia sees it; and that their connection is weak. */
  sees: boolean
  weak: string | null
  /** It is opened: all of the window is for it, and nothing of what is written beside it. */
  opened: boolean
  under: Under | null
  over: string | null
}

export const KEYS = { open: 'shown open', stop: 'shown stop', keep: 'shown keep', under: 'shown under' } as const
/** Whether Sophia sees what is shared: said wherever that is told. */
export const [SEES, SEES_NOT] = ['Sophia sees it too', 'Sophia can’t see it'] as const
const PRIVATE = 'Everyone here sees what you picked, and nothing else of yours'

interface Layer {
  words: Word[]
  rows: Row[]
  marks: Mark[]
}

const look = (key: string, over: string | null): Row['look'] => (key === over ? 'over' : 'rests')

function press(
  key: string,
  label: string,
  at: { y: number; first: boolean; over: string | null },
  { s, measure }: On,
): Layer {
  const size = 13.5 * s
  const [x, y, w] = [WORDS.x * s, at.y, measure(label, size, 500) + 26 * s]
  const is = look(key, at.over)
  return {
    marks: [],
    rows: [{ key, x, y, w, h: 32 * s, kind: at.first ? 'first' : 'choice', look: is }],
    words: [
      {
        id: `press ${key}`,
        text: label,
        x: x + w / 2,
        y: y + 20.6 * s,
        size,
        weight: 500,
        ink: at.first || is !== 'rests' ? 'on' : 'ink',
        from: 'middle',
      },
    ],
  }
}

/** At the foot of the words: what the board had goes on there, and a press has it back. */
function waits(under: Under, over: string | null, tall: number, on: On): Layer {
  const { s } = on
  const [x, w] = [WORDS.x * s, WORDS.w * s]
  const at = { x: x + 17 * s, w: w - 17 * s, ink: 'ink' } as const
  const told = column('under text', under.text, { ...at, y: 0, size: 12.5 * s, most: 2 }, on)
  const says =
    under.says === null
      ? null
      : column('under says', under.says, { ...at, y: told.to + 1, size: 11.5 * s, ink: 'soft', most: 1 }, on)
  const h = says?.to ?? told.to
  const y = tall - 20 * s - h
  const words = [...told.words, ...(says?.words ?? [])].map((word) => ({ ...word, y: word.y + y }))
  return {
    words,
    marks: [{ id: 'under mark', x: x + 5 * s, y: y + 8 * s, why: under.why }],
    rows: [
      {
        key: KEYS.under,
        x: x - 10 * s,
        y: y - 8 * s,
        w: w + 14 * s,
        h: h + 16 * s,
        kind: 'line',
        look: look(KEYS.under, over),
      },
    ],
  }
}

/** What the board says beside it. On a phone the page says that, and the board has the screen alone. */
export function shownOn(
  { head, mine, keeps, sees, weak, opened, under, over }: Showing,
  size: Size,
  measure: Measure,
): Page {
  if (opened || isNarrow(size)) return { words: [], marks: [], rows: [] }
  const on: On = { s: scaled(size), measure }
  const { s } = on
  const [x, w] = [WORDS.x * s, WORDS.w * s]
  const title = column('shown head', head, { x, w, y: 24 * s, size: 18 * s, weight: 600, ink: 'ink', most: 3 }, on)
  let y = title.to + 6 * s
  const words = [...title.words]
  const say = (id: string, text: string, ink: Word['ink'], most: number) => {
    const said = column(id, text, { x, w, y, size: 12.5 * s, ink, most }, on)
    words.push(...said.words)
    y = said.to + 4 * s
  }
  if (mine) say('shown private', PRIVATE, 'soft', 3)
  say(`shown hers ${String(sees)}`, sees ? SEES : SEES_NOT, sees ? 'hers' : 'soft', 2)
  if (weak !== null) say('shown weak', weak, 'you', 3)
  const at = { y: y + 8 * s, first: true, over }
  const next = { ...at, y: at.y + 40 * s, first: false }
  const presses = mine
    ? [press(KEYS.stop, 'Stop presenting', at, on), ...(keeps ? [press(KEYS.keep, 'See who points', next, on)] : [])]
    : [press(KEYS.open, 'Open it', at, on)]
  const rest = under ? waits(under, over, size.h, on) : { words: [], rows: [], marks: [] }
  return {
    words: [...words, ...presses.flatMap((p) => p.words), ...rest.words],
    rows: [...presses.flatMap((p) => p.rows), ...rest.rows],
    marks: rest.marks,
    takes: 620,
  }
}

/** On its way from where it comes from to where it goes, 0…1: up from their seat, and slower as it comes to the wall. */
export const eased = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3

type Corners = readonly [Spot, Spot, Spot, Spot]
interface Spot {
  x: number
  y: number
}
/** Between where they sit and where it hangs; it goes a little over the straight way there. */
export function between(from: Corners, to: Corners, t: number, lift: number): Corners {
  const [by, up] = [eased(t), Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * lift]
  const at = (a: Spot, b: Spot): Spot => ({ x: a.x + (b.x - a.x) * by, y: a.y + (b.y - a.y) * by - up })
  return [at(from[0], to[0]), at(from[1], to[1]), at(from[2], to[2]), at(from[3], to[3])]
}
/** The four corners of a box, from its upper left round. */
export const cornersOf = ({ x, y, w, h }: Rect): Corners => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
]
