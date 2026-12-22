// Over the map, all in one place: the way back out, step by step; what waits on this person, one press at a time; and,
// while the tasks aren't on the map, that they are on their way or could not be read.
import { Icon } from '@sophia/ui'
import { pieceName } from './land-view.tsx'
import { changesWords } from './map-changes.ts'
import { yoursOn, type Island, type TaskPiece } from './map-model.ts'
import type { Changes } from './use-changes.ts'
import type { At } from './use-chart.ts'
import { ALL, type Where } from './use-where.ts'

export interface TasksRead {
  state: 'here' | 'reading' | 'failed'
  retry: (() => void) | undefined
}

interface TopProps {
  at: At
  islands: readonly Island[]
  press: (to: Where) => void
  /** Back to seeing all of it, once the person moved it by hand; null while all of it is in sight. */
  whole: (() => void) | null
  tasks: TasksRead
  changes: Changes
}

export function MapTop({ at, islands, press, whole, tasks, changes }: TopProps) {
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
      <TasksSaid {...tasks} />
      {!land && !whole && <Changed {...changes} />}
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

/** How much changed since this person was here: while it is told, which one and the way to the end; then, again. */
function Changed({ back, again, end }: Changes) {
  if (back.count === 0) return null
  const telling = back.at !== null
  return (
    <button type="button" className="map-since" onClick={telling ? end : again}>
      <span
        className="map-since-at"
        style={{ scale: `${String(telling ? ((back.at ?? 0) + 1) / back.count : 1)} 1` }}
      />
      {changesWords(back.count)}
      <b>{telling ? 'Skip' : 'Show me again'}</b>
    </button>
  )
}

/** Without its tasks a goal looks as if it had none: while they aren't here, that is said where what waits would be. */
function TasksSaid({ state, retry }: TasksRead) {
  if (state === 'here') return null
  return (
    <p className="map-tasks" role="status" data-state={state}>
      {state === 'reading' ? (
        <>
          <span className="piece-mark" data-standing="moving" aria-hidden />
          Reading tasks…
        </>
      ) : (
        <span>
          The tasks couldn’t be read, so they’re not on the map.{' '}
          {retry && (
            <button type="button" className="text-button" onClick={retry}>
              Try again
            </button>
          )}
        </span>
      )}
    </p>
  )
}
