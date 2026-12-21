// What is written on the model (docs/plans/project-map.md): each goal's name on its base, and on every piece its own words,
// lying on the solids that scene/ draws. From afar a piece is its shape and its mark, and says its name under the pointer;
// from near it can be read. Every one is a press, in the order a person reads them: the goal, its work, what came of it.
import type { CSSProperties } from 'react'
import type { Land, Point, Spot } from './map-layout.ts'
import { doneOf, islandNote, type Piece, type Standing } from './map-model.ts'
import { TOP, topOf, type Now } from './scene/solids.ts'

/** Where something stands, in the map's own units and how high over its ground: map.css places it by the camera. */
export const placeAt = ({ x, y }: Point, z = 0): CSSProperties => ({
  ['--x' as string]: x,
  ['--y' as string]: y,
  ['--z' as string]: z,
})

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

function PieceFace({ piece }: { piece: Piece }) {
  if (piece.kind === 'task') {
    return (
      <>
        <span className="piece-mark" data-standing={piece.standing} />
        <span className="piece-words">
          <span className="piece-title">{piece.title}</span>
          <span className="piece-note">{piece.note}</span>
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
        <span className="piece-note">{piece.note}</span>
      )}
    </>
  )
}

interface PieceProps {
  spot: Spot
  order: number
  near: boolean
  now: Now
  onOpen: (piece: Piece) => void
  onPoint: (spot: Spot | null) => void
}

function PieceMark({ spot, order, near, now, onOpen, onPoint }: PieceProps) {
  const { piece } = spot
  const chosen = now.chosen === piece.key
  return (
    <button
      type="button"
      className="piece"
      style={{ ...placeAt(spot, topOf(piece, now)), ['--n' as string]: order }}
      data-kind={piece.kind}
      data-standing={piece.standing}
      data-key={piece.key}
      data-chosen={chosen || undefined}
      data-found={now.found?.has(piece.key) ?? undefined}
      data-read={now.read.has(piece.key) || undefined}
      data-low={now.low.has(piece.key) || undefined}
      aria-label={pieceName(piece)}
      aria-pressed={chosen}
      // From afar only the goals are stops for the keyboard; inside one, its pieces.
      tabIndex={near ? 0 : -1}
      onClick={() => onOpen(piece)}
      onPointerEnter={() => onPoint(spot)}
      onPointerLeave={() => onPoint(null)}
    >
      <PieceFace piece={piece} />
    </button>
  )
}

/** The goal's name, printed on its base: large from afar, where it is the way in, and its heading once inside. */
function Name({ land, on, onEnter }: { land: Land; on: boolean; onEnter: () => void }) {
  const { island } = land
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
        style={placeAt(land.name, TOP)}
        data-island={island.id}
        aria-label={said}
        tabIndex={on ? -1 : 0}
        aria-hidden={on}
        onClick={onEnter}
      >
        <span className="land-title">{island.title}</span>
      </button>
      <span className="land-note" style={placeAt(land.aim, TOP)} aria-hidden>
        {far}
        {yours > 0 && <b>{`${String(yours)} for you`}</b>}
      </span>
      <div className="land-heart" style={placeAt(land.aim, TOP)} data-heart={island.id} tabIndex={-1} aria-hidden={!on}>
        <h2 className="sr-only">{island.title}</h2>
        {island.outcome && <p>{island.outcome}</p>}
        <Progress done={island.done} total={island.total} />
        {land.beyond > 0 && <span className="land-beyond">{`${String(land.beyond)} more in the list`}</span>}
      </div>
    </>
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
  now: Now
  onEnter: () => void
  onOpen: (piece: Piece) => void
  onPoint: (spot: Spot | null) => void
}

/** The base's own size, for the press that goes in anywhere on it. */
const sizeOf = ({ box }: Land): CSSProperties => ({ width: box.right - box.left, height: box.bottom - box.top })

/** Whether its name is there to be read beside the goal one is in: Sophia reads something on it. */
const isNamed = ({ spots }: Land, { read }: Now): boolean => spots.some((s) => read.has(s.piece.key))

export function LandView({ land, order, on, aside, now, onEnter, onOpen, onPoint }: LandProps) {
  return (
    <li
      className="land"
      data-on={on || undefined}
      data-aside={aside || undefined}
      data-named={isNamed(land, now) || undefined}
      style={{ ['--l' as string]: order }}
    >
      <div className="land-base" style={{ ...placeAt(land, TOP), ...sizeOf(land) }} aria-hidden onClick={onEnter} />
      <Name land={land} on={on} onEnter={onEnter} />
      <ul className="land-pieces" aria-label={land.island.title}>
        {land.spots.map((spot, i) => (
          <li key={spot.piece.key}>
            <PieceMark spot={spot} order={i} near={on} {...{ now, onOpen, onPoint }} />
          </li>
        ))}
      </ul>
    </li>
  )
}
