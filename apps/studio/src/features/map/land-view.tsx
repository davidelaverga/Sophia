// What stands on the islands (docs/plans/project-map.md): each goal's name at its heart, and its pieces around it. From
// afar a piece is a small sheet or slip with its mark, and says its name under the pointer; from near it can be read.
// Every one is a press, in the order a person reads them: the goal, its work, what came of it.
import type { CSSProperties } from 'react'
import type { Land, Point, Spot } from './map-layout.ts'
import { islandNote, type Piece, type Standing } from './map-model.ts'

/** Where something stands, in the map's own units: map.css places it by the camera. */
export const placeAt = ({ x, y }: Point): CSSProperties => ({ ['--x' as string]: x, ['--y' as string]: y })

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

const MOST_DOTS = 8

/** A report's sources, one dot each: how much it rests on, seen before it is opened. */
function Dots({ cited }: { cited: number }) {
  if (cited === 0) return null
  return (
    <span className="piece-dots">
      {Array.from({ length: Math.min(cited, MOST_DOTS) }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  )
}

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
        <span className="piece-foot">
          <span className="piece-note">{piece.note}</span>
          <Dots cited={piece.cited} />
        </span>
      )}
    </>
  )
}

export interface Lit {
  /** What the field's words find; null while nothing is looked for. */
  found: ReadonlySet<string> | null
  /** What Sophia is reading, or has read, for the research followed now. */
  read: ReadonlySet<string>
}

interface PieceProps {
  spot: Spot
  order: number
  near: boolean
  chosen: boolean
  lit: Lit
  onOpen: (piece: Piece) => void
  onPoint: (spot: Spot | null) => void
}

function PieceMark({ spot, order, near, chosen, lit, onOpen, onPoint }: PieceProps) {
  const { piece } = spot
  const found = lit.found ? lit.found.has(piece.key) : null
  return (
    <button
      type="button"
      className="piece"
      style={{ ...placeAt(spot), ['--n' as string]: order }}
      data-kind={piece.kind}
      data-standing={piece.standing}
      data-key={piece.key}
      data-chosen={chosen || undefined}
      data-found={found ?? undefined}
      data-read={lit.read.has(piece.key) || undefined}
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

/** The goal's name: a label from afar; from near, its outcome and how far it is. */
function Heart({ land, on, found, onEnter }: { land: Land; on: boolean; found: boolean | null; onEnter: () => void }) {
  const { island } = land
  const note = islandNote(island)
  const yours = island.tasks.filter((t) => t.standing === 'yours').length
  const said = [island.title, note, yours > 0 ? `${String(yours)} for you` : ''].filter(Boolean).join(', ')
  return (
    <>
      <button
        type="button"
        className="land-name"
        style={placeAt(land)}
        data-found={found ?? undefined}
        data-island={island.id}
        aria-label={said}
        tabIndex={on ? -1 : 0}
        aria-hidden={on}
        onClick={onEnter}
      >
        <span className="land-title">{island.title}</span>
        <span className="land-note">
          {note}
          {yours > 0 && <b>{`${String(yours)} for you`}</b>}
        </span>
      </button>
      <div className="land-heart" style={placeAt(land)} data-heart={island.id} tabIndex={-1} aria-hidden={!on}>
        <h2>{island.title}</h2>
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
      {`${String(done)} of ${String(total)} done`}
    </span>
  )
}

export interface LandProps {
  land: Land
  order: number
  on: boolean
  aside: boolean
  chosen: string | null
  lit: Lit
  onEnter: () => void
  onOpen: (piece: Piece) => void
  onPoint: (spot: Spot | null) => void
}

export function LandView({ land, order, on, aside, chosen, lit, onEnter, onOpen, onPoint }: LandProps) {
  return (
    <li className="land" data-on={on || undefined} data-aside={aside || undefined} style={{ ['--l' as string]: order }}>
      <Heart land={land} on={on} found={lit.found ? lit.found.has(land.island.id) : null} onEnter={onEnter} />
      <ul className="land-pieces" aria-label={land.island.title}>
        {land.spots.map((spot, i) => (
          <li key={spot.piece.key}>
            <PieceMark
              spot={spot}
              order={i}
              near={on}
              chosen={chosen === spot.piece.key}
              {...{ lit, onOpen, onPoint }}
            />
          </li>
        ))}
      </ul>
    </li>
  )
}
