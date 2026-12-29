// Over the map, all in one place: the way back out, step by step; what waits on this person, one press at a time; and,
// while the tasks aren't on the map, that they are on their way or could not be read.
import { waitOnYou } from '../../app/yours.ts'
import type { Order } from '../../app/map.ts'
import { useId } from 'react'
import { Icon, Tip } from '@sophia/ui'
import type { Identity } from '../../app/dev-identity.ts'
import { HerLamp } from './HerLamp.tsx'
import { haveHead } from './foot.ts'
import { changesWords } from './map-changes.ts'
import type { Land } from './map-layout.ts'
import { yoursOn, type Island, type TaskPiece } from './map-model.ts'
import type { Changes } from './use-changes.ts'
import { HeadAbove, HeadNear } from './AboveView.tsx'
import type { GoalNow } from './held-up.ts'
import type { At } from './use-chart.ts'
import { SEEN_HELP, seenWords, useMarkSeen, type UpTo } from '../updates/mark-seen.ts'
import { ALL, type Where } from './use-where.ts'
import { useLampOf } from './world/lamp.ts'

export interface TasksRead {
  state: 'here' | 'reading' | 'failed'
  retry: (() => void) | undefined
  /** What is read is all of their projects. */
  ofAll: boolean
}

interface TopProps {
  order: Order
  at: At
  islands: readonly Island[]
  press: (to: Where) => void
  /** Back to seeing all of it, once the person moved it by hand; null while all of it is in sight. */
  whole: (() => void) | null
  tasks: TasksRead
  changes: Changes
  /** From over the room, what it says in place of the section's name, and how many goals its table has no room for. */
  says: { says: string; beyond: number; news: string | null } | null
  /** What waits on the person is before them already: the room is seen from over it. */
  inFront: boolean
  /** The goal whose pile one has gone down to. */
  near: GoalNow | null
  /** What Updates has: how much is new, and up to where the project has it. */
  news: { count: number; upTo: readonly UpTo[] }
  /** That nothing is new is said where the last of it stands. */
  last: boolean
  identity: Identity
}

/** As the bar has them. */
export const NAMES: Readonly<Record<Order, string>> = {
  map: 'Map',
  goals: 'Goals',
  work: 'Tasks',
  knowledge: 'Knowledge',
  updates: 'Updates',
}

/**
 * The goal or the group the person is in, to come out of. A piece of a group that is read from afar is looked at where it
 * is, and there is nothing to come out of; a report is gone to, and its month is.
 */
const inOf = ({ land, spot }: At, order: Order) =>
  land && (land.enters || !land.form || (spot && order === 'knowledge')) ? land : null

export function MapTop({
  order,
  at,
  islands,
  press,
  whole,
  tasks,
  changes,
  news,
  last,
  inFront,
  near,
  says,
  ...who
}: TopProps) {
  const land = inOf(at, order)
  useLampOf('.map-lamp')
  return (
    <div className="map-top" data-own>
      <HerLamp className="map-lamp" />
      {near ? (
        <HeadNear goal={near} onOut={() => press(ALL)} />
      ) : (
        <Path {...{ order, land, whole, press, says }} open={at.spot !== null} />
      )}
      <span className="map-her" ref={haveHead} />
      {/* The other sections have what waits on them in front of them already, or are about something else. */}
      {order === 'map' && !inFront && <Yours {...{ press }} yours={yoursOn(islands)} at={at.spot?.piece.key ?? null} />}
      <TasksSaid {...tasks} />
      {order === 'map' && !land && !whole && <Changed {...changes} />}
      {order === 'updates' && !land && <News {...news} {...who} last={last} onSeen={changes.seen} />}
    </div>
  )
}

interface PathProps extends Pick<TopProps, 'order' | 'whole' | 'press' | 'says'> {
  land: Land | null
  /** Whether a piece is open beside the map. */
  open: boolean
}

/** The section's name where every section's is; further in, the way back out. */
function Path({ order, land, whole, press, open, says }: PathProps) {
  if (!land && !whole)
    return says ? (
      <HeadAbove {...says} />
    ) : (
      <h2 key={order} className="map-title">
        {NAMES[order]}
      </h2>
    )
  return (
    <>
      {whole && (
        <div className="map-path">
          <button type="button" onClick={whole}>
            {order === 'map' ? 'See the whole map' : 'All'}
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
            // What is open beside the map says its own name: the path is only the way out of it.
            aria-current={open ? undefined : 'location'}
            onClick={() => press({ at: 'island', id: land.island.id })}
          >
            {land.island.title}
          </button>
        </nav>
      )}
    </>
  )
}

interface NewsProps extends Pick<TopProps, 'identity'> {
  count: number
  /** Nothing where no record is kept of it, or it isn't read. */
  upTo: readonly UpTo[]
  /** The last that came stand there instead. */
  last: boolean
  /** What this device saw change is seen too. */
  onSeen: () => void
}

/** What is new, once it is seen, goes back to its place; and where nothing is, that is said. */
function News({ count, upTo, identity, last, onSeen }: NewsProps) {
  const seen = useMarkSeen(identity)
  const help = useId()
  if (count === 0)
    return (
      <div className="map-news">
        <p className="map-new">{`Nothing new since you last looked${last ? '. These came last' : ''}`}</p>
      </div>
    )
  // Where the project keeps no record of it there is only what this device saw.
  const mark = () => (upTo.length === 0 ? onSeen() : seen.mutate(upTo, { onSuccess: onSeen }))
  return (
    <div className="map-news">
      <p className="map-new">{`${String(count)} new since you last looked`}</p>
      <button
        type="button"
        className="pill has-tip"
        aria-describedby={help}
        aria-disabled={seen.isPending || undefined}
        onClick={() => !seen.isPending && mark()}
      >
        Mark as seen
        <Tip label={SEEN_HELP} side="bottom" align="start" />
      </button>
      <span id={help} className="sr-only">
        {SEEN_HELP}
      </span>
      <span className="map-seen-said" role="status">
        {seen.isError ? seenWords(seen.error) : ''}
      </span>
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
      {at ? 'Next one that waits on you' : waitOnYou(yours.length)}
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
const SAID = {
  one: { reading: 'Reading the tasks…', failed: 'The tasks couldn’t be read, so they’re not on the map.' },
  all: {
    reading: 'Reading your projects…',
    failed: 'Not all of your projects could be read, so some of this is missing.',
  },
}
function TasksSaid({ state, retry, ofAll }: TasksRead) {
  const says = SAID[ofAll ? 'all' : 'one']
  if (state === 'here') return null
  return (
    <p className="map-tasks" role="status" data-state={state}>
      {state === 'reading' ? (
        says.reading
      ) : (
        <span>
          {says.failed}{' '}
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
