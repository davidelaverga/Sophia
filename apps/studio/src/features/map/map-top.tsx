// Over the map: the way back out, step by step; what waits on this person, one press at a time; and, when the tasks could
// not be read, that they are missing.
import { Icon } from '@sophia/ui'
import { pieceName } from './land-view.tsx'
import { yoursOn, type Island, type TaskPiece } from './map-model.ts'
import type { At } from './use-chart.ts'
import { ALL, type Where } from './use-where.ts'

interface TopProps {
  at: At
  islands: readonly Island[]
  press: (to: Where) => void
  /** Back to seeing all of it, once the person moved it by hand; null while all of it is in sight. */
  whole: (() => void) | null
}

export function MapTop({ at, islands, press, whole }: TopProps) {
  const yours = yoursOn(islands)
  const { land, spot } = at
  return (
    <div className="map-top" data-own>
      {whole && (
        <div className="map-path">
          <button type="button" onClick={whole}>
            See the whole map
          </button>
        </div>
      )}
      {land && (
        <nav className="map-path" aria-label="Where you are on the map">
          <button type="button" onClick={() => press(ALL)}>
            All
          </button>
          <Icon name="chevron" size={12} />
          <button
            type="button"
            aria-current={spot ? undefined : 'location'}
            onClick={() => press({ at: 'island', id: land.island.id })}
          >
            {land.island.title}
          </button>
          {spot && (
            <>
              <Icon name="chevron" size={12} />
              <span aria-current="location" title={pieceName(spot.piece)}>
                {spot.piece.title}
              </span>
            </>
          )}
        </nav>
      )}
      <Yours yours={yours} at={spot?.piece.key ?? null} press={press} />
    </div>
  )
}

function Yours({
  yours,
  at,
  press,
}: {
  yours: readonly { piece: TaskPiece }[]
  at: string | null
  press: TopProps['press']
}) {
  if (yours.length === 0) return null
  const next = yours[(yours.findIndex((y) => y.piece.key === at) + 1) % yours.length]
  const only = yours.length === 1 && next?.piece.key === at
  if (!next || only) return null
  return (
    <button type="button" className="map-yours" onClick={() => press({ at: 'piece', key: next.piece.key })}>
      <span className="piece-mark" data-standing="yours" />
      {at ? 'Next one for you' : `${String(yours.length)} ${yours.length === 1 ? 'waits' : 'wait'} on you`}
    </button>
  )
}

export function TasksMissing({ failed, retry }: { failed: boolean; retry: (() => void) | undefined }) {
  if (!failed) return null
  return (
    <p className="map-missing" role="status" data-own>
      The tasks couldn’t be read, so they’re not on the map.{' '}
      {retry && (
        <button type="button" className="text-button" onClick={retry}>
          Try again
        </button>
      )}
    </p>
  )
}
