// The map in words (docs/plans/project-map.md): the same goals and pieces, in the same order, as a list. For whoever
// reads better in lines, or moves by keyboard or screen reader; every row opens what its piece on the map opens.
import type { Island, Piece } from './map-model.ts'
import { islandNote, piecesOf } from './map-model.ts'
import { pieceName } from './land-view.tsx'

/** What of a goal the words leave: all of it when they find the goal itself. */
const rowsOf = (island: Island, found: ReadonlySet<string> | null) =>
  found && !found.has(island.id) ? piecesOf(island).filter((p) => found.has(p.key)) : piecesOf(island)

export function MapList({
  islands,
  chosen,
  found,
  onOpen,
}: {
  islands: readonly Island[]
  chosen: string | null
  found: ReadonlySet<string> | null
  onOpen: (piece: Piece, island: Island) => void
}) {
  const left = found ? islands.filter((i) => found.has(i.id) || rowsOf(i, found).length > 0) : islands
  return (
    <div className="map-list" data-own>
      {left.map((island) => (
        <section key={island.id} aria-label={island.title}>
          <h2>
            {island.title}
            <span>{islandNote(island)}</span>
          </h2>
          <ul>
            {rowsOf(island, found).map((piece) => (
              <li key={piece.key}>
                <button
                  type="button"
                  data-key={piece.key}
                  aria-pressed={chosen === piece.key}
                  aria-label={pieceName(piece)}
                  onClick={() => onOpen(piece, island)}
                >
                  <span className="piece-mark" data-standing={piece.standing} data-kind={piece.kind} />
                  <span className="map-list-title">{piece.title}</span>
                  <span className="map-list-note">{piece.note}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
