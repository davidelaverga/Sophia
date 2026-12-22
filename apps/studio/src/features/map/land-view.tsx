// What is written on the model (docs/plans/project-map.md): each goal's name on its base, and on every piece its own words,
// lying on the solids that scene/ draws. From afar a piece is its shape and its mark, and says its name under the pointer;
// from near it can be read. Every one is a press, in the order a person reads them: the goal, its work, what came of it.
import type { CSSProperties } from 'react'
import { floorOf, SHEET, type Land, type Spot } from './map-layout.ts'
import { doneOf, islandNote, type Piece, type Standing } from './map-model.ts'
import { footOf, isPlace, tallOf, topOf, type Now } from './scene/solids.ts'
import { lying, placed } from './words.ts'

const STANDING_WORDS: Readonly<Record<Standing, string>> = {
  done: 'Done',
  moving: 'Under way',
  waiting: 'Waiting',
  yours: 'Waits on you',
  stopped: 'Stopped',
  planned: 'Not started',
}

const KIND_WORDS: Readonly<Record<Piece['kind'], string>> = { task: 'Task', report: 'Report', making: 'Research' }

/** A piece as a screen reader hears it: what it is, its name, where it stands. */
export const pieceName = (piece: Piece): string =>
  `${KIND_WORDS[piece.kind]}: ${piece.title}. ${piece.kind === 'report' ? piece.note : STANDING_WORDS[piece.standing]}`

/** What is said under its name in this section: what changed, or, where it is asked of them, the question itself. */
const underOf = ({ piece, says, h }: Spot) =>
  says ?? (piece.kind === 'task' && h > 80 && piece.asks ? piece.asks : piece.note)

const lies = ({ piece, w, h }: Spot) => piece.kind === 'task' || w > h

function PieceFace({ spot }: { spot: Spot }) {
  const { piece } = spot
  if (lies(spot)) {
    return (
      <>
        <span className="piece-mark" data-standing={piece.standing} />
        <span className="piece-words">
          <span className="piece-title">{piece.title}</span>
          <span className="piece-note">{underOf(spot)}</span>
        </span>
      </>
    )
  }
  return (
    <>
      <span className="piece-words">
        <span className="piece-title">{piece.title}</span>
      </span>
      {piece.kind === 'making' ? (
        <span className="piece-writing">
          <i />
          <i />
          <i />
        </span>
      ) : (
        <span className="piece-note">{underOf(spot)}</span>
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

/** What it is for now: a place cut in its base, found, read, or gone down to make room. */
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
    </span>
  )
}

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
      'data-called': (lies(spot) && spot.h > 80) || undefined,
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
const isNamedBy = ({ piece, named }: Spot, { chosen }: Now): boolean =>
  named !== undefined && (piece.kind === 'task' || chosen !== piece.key)

function PieceMark({ spot, order, near, of, now, onOpen, onPoint }: PieceProps) {
  const { piece } = spot
  const chosen = now.chosen === piece.key
  const low = now.low.has(piece.key)
  return (
    <button
      type="button"
      className="piece"
      {...placeOf(spot, now, order)}
      data-kind={piece.kind}
      data-piled={spot.piled}
      data-standing={piece.standing}
      data-key={piece.key}
      data-chosen={chosen || undefined}
      {...nowOf(spot, now)}
      aria-label={pieceName(piece)}
      aria-pressed={chosen}
      // From afar only the goals are stops for the keyboard; inside one, its pieces, but for those that made room.
      tabIndex={near && !low ? 0 : -1}
      aria-hidden={low}
      onClick={() => onOpen(piece)}
      onPointerEnter={() => onPoint(spot)}
      onPointerLeave={() => onPoint(null)}
    >
      {isNamedBy(spot, now) ? <SideWords {...{ spot, of }} /> : <PieceFace spot={spot} />}
    </button>
  )
}

/** The goal's name, printed on its base: large from afar, where it is the way in, and its heading once inside. */
interface NameProps {
  land: Land
  on: boolean
  onEnter: () => void
  /** The pointer or the focus is on it, or no longer. */
  onOver: (land: Land | null) => void
}

function Name(props: NameProps) {
  const { land, on, onEnter } = props
  const { island } = land
  if (land.form) return <Named {...props} />
  const note = islandNote(island)
  // From afar what came of it is there to be seen beside its work, so the base says how far it is.
  const far = island.total > 0 ? doneOf(island) : note
  const yours = island.tasks.filter((t) => t.standing === 'yours').length
  const said = [island.title, note, yours > 0 ? `${String(yours)} for you` : ''].filter(Boolean).join(', ')
  return (
    <>
      <button
        type="button"
        className="land-name"
        {...lying(land.name, floorOf(land), 'name')}
        data-island={island.id}
        aria-label={said}
        tabIndex={on ? -1 : 0}
        aria-hidden={on}
        onClick={onEnter}
      >
        <span className="land-title">{island.title}</span>
      </button>
      <span className="land-note" {...lying(land.aim, floorOf(land))} aria-hidden>
        {far}
        {yours > 0 && <b>{`${String(yours)} for you`}</b>}
      </span>
      <div
        className="land-heart"
        {...lying(land.aim, floorOf(land))}
        data-heart={island.id}
        tabIndex={-1}
        aria-hidden={!on}
      >
        <h2 className="sr-only">{island.title}</h2>
        {island.outcome && <p>{island.outcome}</p>}
        <Progress done={island.done} total={island.total} />
        {land.beyond > 0 && <span className="land-beyond">{`${String(land.beyond)} more in the list`}</span>}
      </div>
    </>
  )
}

/** How many stand in a group; for a goal that is stacked, how far it is and what of it waits on this person. */
function Count({ land: { island, form, spots, beyond } }: { land: Land }) {
  if (form !== 'tower') return <span className="land-count">{spots.length + beyond}</span>
  const yours = island.tasks.filter((t) => t.standing === 'yours').length
  return (
    <span className="land-count">
      {island.total > 0 ? doneOf(island) : islandNote(island)}
      {yours > 0 && <b>{`${String(yours)} for you`}</b>}
    </span>
  )
}

/** How far up the screen what stands behind its name reaches, in the map's units: a press anywhere on it is one on that. */
const riseOf = ({ name, spots }: Land): number =>
  Math.max(0, ...spots.map((s) => (name.y - s.y + s.h / 2) * 0.54 + ((s.foot ?? 0) + (s.tall ?? 0)) * 0.84))

/** The name of what isn't a goal laid out: a stack one goes into, a group of pieces, a month. */
function Named({ land, on, onEnter, onOver }: NameProps) {
  const { island, form, name, beyond } = land
  const place = land.bare
    ? { ...placed(name, 0), style: { ['--wide' as string]: name.w, ['--rise' as string]: riseOf(land) } }
    : { ...lying(name, floorOf(land)), style: { width: name.w } }
  const words = (
    <>
      <span className="land-title">{island.title}</span>
      {form !== 'far' && <Count land={land} />}
    </>
  )
  if (!land.enters)
    return (
      <h2 className="land-name" {...place} aria-hidden={form === 'far'}>
        {words}
        {beyond > 0 && <span className="land-beyond">{`${String(beyond)} more in the list`}</span>}
      </h2>
    )
  return (
    <button
      type="button"
      className="land-name"
      {...place}
      data-island={island.id}
      aria-expanded={on}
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

function Progress({ done, total }: { done: number; total: number }) {
  if (total === 0) return null
  return (
    <span className="land-progress">
      <span aria-hidden>
        <i style={{ scale: `${String(done / total)} 1` }} />
      </span>
      {doneOf({ done, total })}
    </span>
  )
}

export interface LandProps {
  land: Land
  order: number
  on: boolean
  aside: boolean
  /** The name of a piece's own goal. */
  goalOf: (spot: Spot) => string | null
  now: Now
  onEnter: () => void
  onOpen: (piece: Piece) => void
  onPoint: (spot: Spot | null) => void
  onOver: (land: Land | null) => void
}

/** The base's own size, for the press that goes in anywhere on it. */
const sizeOf = ({ box }: Land): CSSProperties => ({ width: box.right - box.left, height: box.bottom - box.top })

/** Whether its name is there to be read beside the goal one is in: Sophia reads something on it. */
const isNamed = ({ spots }: Land, { read }: Now): boolean => spots.some((s) => read.has(s.piece.key))

export function LandView({ land, order, on, aside, goalOf, now, onEnter, onOpen, onPoint, onOver }: LandProps) {
  return (
    <li
      className="land"
      data-on={on || undefined}
      data-aside={aside || undefined}
      data-named={isNamed(land, now) || undefined}
      data-form={land.form}
      data-enters={land.enters}
      data-bare={land.bare}
      style={{ ['--l' as string]: order }}
    >
      {!land.bare && (
        <div
          className="land-base"
          {...lying(land, floorOf(land), 'middle')}
          style={sizeOf(land)}
          aria-hidden
          onClick={land.form && !land.enters ? undefined : onEnter}
        />
      )}
      <Name {...{ land, on, onEnter, onOver }} />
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
              {...{ now, onOpen, onPoint }}
            />
          </li>
        ))}
      </ul>
    </li>
  )
}
