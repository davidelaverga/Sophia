// What is written on the model (docs/plans/project-map.md): each goal's name upright before its pieces, and a piece's own
// at its side, or lying on it, over the solids that scene/ draws. From afar a piece is its shape, and its goal says its name
// under the pointer; in its goal it can be read. Every one is a press, in the order a person reads them: the goal, its work, what came of it.
import { WAITS_ON_YOU, waitOnYou } from '../../app/yours.ts'
import type { CSSProperties, ReactNode } from 'react'
import { SHEET, type Land, type Spot } from './map-layout.ts'
import { WORDS, type Line } from './order-rows.ts'
import type { Goal } from '@sophia/contracts'
import { GOAL_STATUS } from '../work/labels.ts'
import { doneOf, islandNote, type Piece, type Standing } from './map-model.ts'
import { footOf, isPlace, tallOf, topOf, type Now } from './scene/solids.ts'
import { lying, placed, sized } from './words.ts'

const STANDING_WORDS: Readonly<Record<Standing, string>> = {
  done: 'Done',
  moving: 'Under way',
  waiting: 'Waiting',
  yours: WAITS_ON_YOU,
  stopped: 'Stopped',
  planned: 'Not started',
}

const KIND_WORDS: Readonly<Record<Piece['kind'], string>> = { task: 'Task', report: 'Report', making: 'Research' }

/** A piece as a screen reader hears it: what it is, its name, where it stands. */
export const pieceName = (piece: Piece): string =>
  [
    `${KIND_WORDS[piece.kind]}: ${piece.title}`,
    piece.kind === 'report' ? piece.note : STANDING_WORDS[piece.standing],
    piece.of,
  ]
    .filter(Boolean)
    .join('. ')

/** What is said under its name in this section: what changed, or, where it is asked of them, the question itself. */
const saidOf = ({ piece, says, h }: Spot) =>
  says ?? (piece.kind === 'task' && h > 80 && piece.asks ? piece.asks : piece.note)
/** With whose it is on the same line, where a card has no room for one more. */
const isLow = ({ piece, h }: Spot) => piece.kind === 'task' && h <= 80
const underOf = (spot: Spot) => {
  const [says, of] = [saidOf(spot), spot.piece.of]
  if (!of || !isLow(spot)) return says
  // Where it waits is what its column is called already.
  return says === WAITS_ON_YOU || says === '' ? of : `${says} · ${of}`
}

/** Whose it is, where what is seen is of all of their projects. */
const Of = ({ of }: { of: string | undefined }) => of !== undefined && <span className="piece-note piece-of">{of}</span>

const lies = ({ piece, w, h }: Spot) => piece.kind === 'task' || w > h

/** What is said under its name; nothing where all of it is seen already. */
const Under = ({ spot }: { spot: Spot }) =>
  underOf(spot) === '' ? null : <span className="piece-note">{underOf(spot)}</span>

function PieceFace({ spot }: { spot: Spot }) {
  const { piece } = spot
  if (lies(spot)) {
    return (
      <>
        <span className="piece-mark" data-standing={piece.standing} />
        <span className="piece-words">
          <span className="piece-title">{piece.title}</span>
          <Under spot={spot} />
          {!isLow(spot) && <Of of={piece.of} />}
        </span>
      </>
    )
  }
  return (
    <>
      <span className="piece-words">
        <span className="piece-title">{piece.title}</span>
        <Of of={piece.of} />
      </span>
      {piece.kind === 'making' ? (
        <span className="piece-writing">
          <i />
          <i />
          <i />
        </span>
      ) : (
        <Under spot={spot} />
      )}
    </>
  )
}

interface PieceProps {
  spot: Spot
  order: number
  near: boolean
  /** The goal it is of, said under its name while it is pointed at. */
  of: string | null
  now: Now
  onOpen: (piece: Piece) => void
  onPoint: (spot: Spot | null) => void
}

/** What it is for now: an outline on the floor, found, read, or gone down to make room. */
const nowOf = (spot: Spot, now: Now) => ({
  'data-place': isPlace(spot, now) || undefined,
  'data-found': now.found?.has(spot.piece.key) ?? undefined,
  'data-read': now.read.has(spot.piece.key) || undefined,
  'data-low': now.low.has(spot.piece.key) || undefined,
  'data-other': (now.kin && !now.kin.has(spot.piece.key)) || undefined,
})

/** Its name at its side: what it asks, where it waits on the person, and what it is under that. */
function SideWords({ spot: { piece, says }, of }: { spot: Spot; of: string | null }) {
  const asks = piece.kind === 'task' && piece.standing === 'yours' ? piece.asks : null
  return (
    <span className="piece-words">
      <span className="piece-title">{asks ?? piece.title}</span>
      <span className="piece-note">{of ?? says ?? (asks ? piece.title : piece.note)}</span>
      <Of of={piece.of} />
    </span>
  )
}

/** A row of a list: its name, and after it, each under the others' own, where it is from, who has it and how it stands. */
const LineWords = ({ piece, line }: { piece: Piece; line: Line }) => (
  <>
    <span className="line-name">
      <span className="piece-title">{piece.title}</span>
      {line.asks && <span className="line-asks">{line.asks}</span>}
    </span>
    <span className="line-from">{line.from}</span>
    <span className="line-who">{line.who}</span>
    <span className="line-state">
      <span className="piece-mark" data-standing={piece.standing} />
      {line.state}
    </span>
  </>
)

/** How far up the screen something this deep and this tall reaches, in the map's units. */
const reachOf = (deep: number, tall: number) => deep * 0.7 + tall * 0.72

/** Where its words are: on it, as it lies; or upright, at its side half way up, or before it from its left. */
function placeOf(spot: Spot, now: Now, order: number) {
  const size = { width: spot.w, height: spot.h, ['--n' as string]: order }
  if (!isNamedBy(spot, now))
    return {
      ...lying(spot, topOf(spot, now), 'middle'),
      style: { ...size, ['--z' as string]: lies(spot) ? 1 : spot.w / SHEET.w },
      'data-face': lies(spot) ? 'row' : 'sheet',
      'data-called': (lies(spot) && spot.h > 80 && spot.piece.standing === 'yours' && !spot.says) || undefined,
    }
  if (spot.line)
    return {
      ...placed({ x: WORDS, y: spot.y }),
      style: { ['--n' as string]: Math.min(order, 12), ['--name' as string]: spot.named, height: spot.line.tall },
      'data-face': 'line',
    }
  const tall = tallOf(spot, now)
  const own = { ['--n' as string]: order, ['--w' as string]: spot.w, ['--name' as string]: spot.named }
  if (spot.under)
    return {
      ...placed({ x: spot.x - spot.w / 2, y: spot.y + spot.h / 2 + 10 }, footOf(spot, now)),
      style: { ...own, ['--rise' as string]: reachOf(spot.h + 10, tall) },
      'data-face': 'under',
      'data-called': spot.called,
    }
  return {
    ...placed({ x: spot.x + spot.w / 2, y: spot.y }, topOf(spot, now) - tall / 2),
    style: own,
    'data-face': 'side',
    'data-called': asksOn(spot),
  }
}
/** What waits on the person is said in full, where it is larger than the rest. */
const asksOn = ({ piece, w, called }: Spot): true | undefined =>
  called || (piece.standing === 'yours' && w > 65) ? true : undefined

/** Its name is beside it, but for the report one is at: that is a page, with its name on it. */
const isNamedBy = ({ piece, named, page }: Spot, { chosen }: Now): boolean =>
  named !== undefined && !page && (piece.kind === 'task' || chosen !== piece.key)

/** A row as a screen reader hears it: all that is on its line. */
const heardLine = (piece: Piece, { from, who, state, asks }: Line): string =>
  [`${KIND_WORDS[piece.kind]}: ${piece.title}`, asks, state, who, from].filter(Boolean).join('. ')

/** What of it is written, and how. */
function Written({ spot, of, now }: { spot: Spot; of: string | null; now: Now }) {
  if (!isNamedBy(spot, now)) return <PieceFace spot={spot} />
  return spot.line ? <LineWords piece={spot.piece} line={spot.line} /> : <SideWords {...{ spot, of }} />
}

function PieceMark({ spot, order, near, of, now, onOpen, onPoint }: PieceProps) {
  const { piece } = spot
  const chosen = now.chosen === piece.key
  const low = now.low.has(piece.key)
  return (
    <button
      type="button"
      className="piece"
      {...placeOf(spot, now, order)}
      {...sized(spot)}
      data-kind={piece.kind}
      data-piled={spot.piled}
      data-page={spot.page}
      data-standing={piece.standing}
      data-key={piece.key}
      data-chosen={chosen || undefined}
      {...nowOf(spot, now)}
      aria-label={spot.line ? heardLine(piece, spot.line) : pieceName(piece)}
      aria-pressed={chosen}
      // From afar only the goals are stops for the keyboard; inside one, its pieces, but for those that made room.
      tabIndex={near && !low && !spot.page && !spot.piled ? 0 : -1}
      aria-hidden={low || spot.page}
      onClick={() => onOpen(piece)}
      onPointerEnter={() => onPoint(spot)}
      onPointerLeave={() => onPoint(null)}
    >
      <Written {...{ spot, of, now }} />
    </button>
  )
}

/** What a goal says for a moment in place of how far it is: a piece of it, by its name and how it stands. */
export interface Said {
  key: string
  /** None where it is the goal itself that is new. */
  title: string | null
  says: string
  mark: Standing | null
}

interface NameProps {
  land: Land
  on: boolean
  /** What it holds is laid out where it is, among the rest. */
  opened: boolean
  said: Said | null
  /** What can be done to the goal one is in. */
  acts: ReactNode
  onEnter: () => void
  /** The pointer or the focus is on it, or no longer. */
  onOver: (land: Land | null) => void
}

/** What of a goal's own standing its pieces don't say: that it was held, or stopped. */
const STANDS_APART: ReadonlySet<Goal['status']> = new Set(['holding', 'held', 'stopping', 'stopped'])

/** How far a goal is and what of it waits on this person; of anything else, how many there are. `stands`: whether how the
 * goal itself stands is said here, and not beside it with what can be done to it. */
function Count({ land, stands }: { land: Land; stands: boolean }) {
  const { island, form, spots, beyond, lines = [], next } = land
  if (form !== 'tower' && form !== 'goal')
    return <span className="land-count">{spots.length + lines.length + beyond}</span>
  const yours = island.tasks.filter((t) => t.standing === 'yours').length
  return (
    <span className="land-count">
      {island.total > 0 ? doneOf(island) : islandNote(island)}
      {yours > (next ? 1 : 0) && <b>{waitOnYou(yours)}</b>}
      {stands && island.goal && STANDS_APART.has(island.goal.status) && <i>{GOAL_STATUS[island.goal.status].label}</i>}
    </span>
  )
}

/** What comes first of it, by its name: whose it is to do says whether that is this person. */
const FIRST: Partial<Record<Standing, string>> = {
  yours: WAITS_ON_YOU,
  moving: 'Under way',
  waiting: 'Waiting',
  planned: 'Up next',
}
const Next = ({ piece: { standing, title } }: { piece: Piece }) => (
  <span className="land-next" data-standing={standing}>
    <b>{FIRST[standing]}</b> {title}
  </span>
)

const SaidOf = ({ said: { key, title, says, mark } }: { said: Said }) => (
  <span key={key} className="land-said" data-standing={mark ?? undefined}>
    {title && <span>{title}</span>}
    <b>
      {mark && <span className="piece-mark" data-standing={mark} />}
      <span>{says}</span>
    </b>
  </span>
)

/** How far up the screen what stands behind its name reaches, in the map's units: a press anywhere on it is one on that. */
const riseOf = ({ name, spots }: Land): number =>
  Math.max(0, ...spots.map((s) => (name.y - s.y + s.h / 2) * 0.54 + ((s.foot ?? 0) + (s.tall ?? 0)) * 0.84))

/** How far it is, and what comes first of it; from afar neither, nor of what only came last. */
const HowFar = (is: { land: Land; stands: boolean }) =>
  is.land.form === 'far' || is.land.last ? null : (
    <>
      <Count {...is} />
      {is.land.next && <Next piece={is.land.next} />}
    </>
  )

/** The name of what stands together, before it: a goal, a group of pieces, a month. */
function Name({ land, on, opened, said, acts, onEnter, onOver }: NameProps) {
  const { island, form, name, beyond, lines } = land
  const place = { ...placed(name), style: { ['--wide' as string]: name.w, ['--rise' as string]: riseOf(land) } }
  const words = (
    <>
      <span className="land-title">{island.title}</span>
      {said ? <SaidOf said={said} /> : <HowFar land={land} stands={!acts} />}
    </>
  )
  if (on && form === 'goal') return <Heart {...{ land, place, acts }} />
  if (!land.enters)
    return (
      <h2 className="land-name" {...place} aria-hidden={form === 'far'}>
        {words}
        {beyond > 0 && <span className="land-beyond">{`${String(beyond)} more in the full view`}</span>}
        {lines && lines.length > 0 && !land.note && <Lines lines={lines} />}
      </h2>
    )
  return (
    <button
      type="button"
      className="land-name"
      {...place}
      data-island={island.id}
      aria-expanded={on || opened}
      aria-label={form === 'goal' ? heardOf(land) : undefined}
      onClick={onEnter}
      onPointerEnter={() => onOver(land)}
      onPointerLeave={() => onOver(null)}
      onFocus={() => onOver(land)}
      onBlur={() => onOver(null)}
    >
      {words}
    </button>
  )
}

/** What is new and is no piece: a note, a proposal, something decided. */
const Lines = ({ lines }: { lines: NonNullable<Land['lines']> }) => (
  <span className="land-lines">
    {lines.map(({ key, text, by }) => (
      <span key={key}>
        {text}
        {by && <i>{by}</i>}
      </span>
    ))}
  </span>
)

/** On a sheet that stands with what is new. */
const Note = ({ note, lines }: Pick<Land, 'note' | 'lines'>) =>
  note &&
  lines && (
    <div className="land-note" {...placed(note)} style={{ ['--wide' as string]: note.w, ['--high' as string]: note.h }}>
      <Lines lines={lines} />
    </div>
  )

interface HeartProps {
  land: Land
  place: ReturnType<typeof placed> & { style: CSSProperties }
  acts: ReactNode
}

/** The goal one is in: its name, what it is for, how far it is, and what can be done to it. */
function Heart({ land, place, acts }: HeartProps) {
  const { island } = land
  return (
    <div className="land-heart" {...place} data-heart={island.id} tabIndex={-1}>
      <h2>{island.title}</h2>
      {island.outcome && <p>{island.outcome}</p>}
      <Count land={land} stands={!acts} />
      {acts}
    </div>
  )
}

/** The same of a goal that is open in a list: beside its name, where the work of the others is; under it on a phone. */
function ActsBeside({ land: { acts: at }, acts }: { land: Land; acts: ReactNode }) {
  return (
    at && (
      <div className="land-acts" {...placed(at)}>
        {acts}
      </div>
    )
  )
}

/** A goal as a screen reader hears it: all it holds, whatever its name says at the moment. */
function heardOf({ island }: Land): string {
  const yours = island.tasks.filter((t) => t.standing === 'yours').length
  return [island.title, islandNote(island), yours > 0 ? waitOnYou(yours) : ''].filter(Boolean).join(', ')
}

export interface LandProps {
  land: Land
  order: number
  on: boolean
  opened: boolean
  aside: boolean
  /** The name of a piece's own goal. */
  goalOf: (spot: Spot) => string | null
  now: Now
  onEnter: () => void
  onOpen: (piece: Piece) => void
  onPoint: (spot: Spot | null) => void
  onOver: (land: Land | null) => void
  said: Said | null
  /** What can be done to it, while one is in it. */
  acts: ReactNode
  /** The picked row of what was found is this. */
  picked: boolean
}

/** Whether its name is there to be read beside the goal one is in: Sophia reads something on it. */
const isNamed = ({ spots }: Land, { read }: Now): boolean => spots.some((s) => read.has(s.piece.key))
/** While something is looked for: whether it, or any of it, is what was found. */
const holds = ({ island, spots }: Land, { found }: Now): boolean =>
  found !== null && (found.has(island.id) || spots.some((s) => found.has(s.piece.key)))

/** How many more there are than are seen, and the way to all of them. */
const More = ({ land: { more, beyond, island }, onEnter }: Pick<NameProps, 'land' | 'onEnter'>) =>
  more && (
    <button
      type="button"
      className="land-more"
      {...placed(more)}
      aria-label={`All of ${island.title}`}
      onClick={onEnter}
    >
      {`+${String(beyond)}`}
    </button>
  )

export function LandView({
  land,
  order,
  on,
  opened,
  aside,
  goalOf,
  now,
  onEnter,
  onOpen,
  onPoint,
  onOver,
  said,
  acts,
  picked,
}: LandProps) {
  // On the map a piece is of its goal: under the pointer both come forward.
  const point = (spot: Spot | null) => {
    onPoint(spot)
    if (land.form === 'goal') onOver(spot && land)
  }
  return (
    <li
      className="land"
      data-on={on || undefined}
      data-aside={aside || undefined}
      data-named={isNamed(land, now) || undefined}
      data-holds={holds(land, now) || undefined}
      data-picked={picked || undefined}
      data-form={land.form}
      data-enters={land.enters}
      style={{ ['--l' as string]: order }}
    >
      <Name {...{ land, on, opened, said, acts, onEnter, onOver }} />
      <ActsBeside {...{ land, acts }} />
      <Note {...land} />
      <ul className="land-pieces" aria-label={land.island.title}>
        {land.spots.map((spot, i) => (
          <li key={spot.piece.key}>
            {/* Named at its side it is another thing than printed on: neither keeps where the other's words were. */}
            <PieceMark
              key={isNamedBy(spot, now) ? 'side' : 'on'}
              spot={spot}
              order={i}
              near={on || land.reads === true}
              of={spot.named !== undefined && now.pointed === spot.piece.key ? goalOf(spot) : null}
              {...{ now, onOpen }}
              onPoint={point}
            />
          </li>
        ))}
      </ul>
      <More {...{ land, onEnter }} />
    </li>
  )
}
