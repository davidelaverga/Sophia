// What is written on the model (docs/plans/project-map.md): each goal's name on its base, and on every piece its own words,
// lying on the solids that scene/ draws. From afar a piece is its shape and its mark, and says its name under the pointer;
// from near it can be read. Every one is a press, in the order a person reads them: the goal, its work, what came of it.
import type { CSSProperties } from 'react'
import { floorOf, SHEET, type Land, type Spot } from './map-layout.ts'
import { doneOf, islandNote, type Piece, type Standing } from './map-model.ts'
import { isPlace, topOf, type Now } from './scene/solids.ts'
import { lying } from './words.ts'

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
})

function PieceMark({ spot, order, near, now, onOpen, onPoint }: PieceProps) {
  const { piece } = spot
  const chosen = now.chosen === piece.key
  const low = now.low.has(piece.key)
  return (
    <button
      type="button"
      className="piece"
      {...lying(spot, topOf(spot, now), 'middle')}
      style={{
        width: spot.w,
        height: spot.h,
        ['--n' as string]: order,
        ['--z' as string]: lies(spot) ? 1 : spot.w / SHEET.w,
      }}
      data-kind={piece.kind}
      data-face={lies(spot) ? 'row' : 'sheet'}
      data-piled={spot.piled}
      data-called={(lies(spot) && spot.h > 80) || undefined}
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
      <PieceFace spot={spot} />
    </button>
  )
}

/** The goal's name, printed on its base: large from afar, where it is the way in, and its heading once inside. */
function Name(props: { land: Land; on: boolean; onEnter: () => void }) {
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

/** The name of what isn't a goal laid out: a stack one goes into, a group of pieces, a month. */
function Named({ land, on, onEnter }: { land: Land; on: boolean; onEnter: () => void }) {
  const { island, form, name, beyond } = land
  const place = { ...lying(name, floorOf(land)), style: { width: name.w } }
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
    <button type="button" className="land-name" {...place} data-island={island.id} aria-expanded={on} onClick={onEnter}>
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
      data-form={land.form}
      data-enters={land.enters}
      style={{ ['--l' as string]: order }}
    >
      <div
        className="land-base"
        {...lying(land, floorOf(land), 'middle')}
        style={sizeOf(land)}
        aria-hidden
        onClick={land.form && !land.enters ? undefined : onEnter}
      />
      <Name land={land} on={on} onEnter={onEnter} />
      <ul className="land-pieces" aria-label={land.island.title}>
        {land.spots.map((spot, i) => (
          <li key={spot.piece.key}>
            <PieceMark spot={spot} order={i} near={on || land.reads === true} {...{ now, onOpen, onPoint }} />
          </li>
        ))}
      </ul>
    </li>
  )
}
