// All of a person's projects in the one room (docs/plans/navigation.md): the tasks of every one on its board, what came of them on its shelves, and what
// is new by its window. It is the project's own page of the same (ProjectMap.tsx) with nothing in it that is only one's: a piece says whose it is, and is
// pressed to be there.
import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Snapshot } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import type { AllView } from '../../app/route.ts'
import { readsNow } from '../light/her/reads.ts'
import { ProjectMap, type OfAll } from './ProjectMap.tsx'
import { placeOf } from './of-all.ts'
import { hashOf } from './use-where.ts'
import { useAll, useNewInAll, useSeenAll, type Named } from './use-all.ts'
import './section-stage.css'
import './all-map.css'

export interface AllMapProps {
  all: AllView
  identity: Identity
  projects: readonly Named[]
  /** Into a project, at a piece of it. */
  onPiece: (projectId: string, view: 'work' | 'knowledge', hash: string) => void
  /** Out to the list of them. */
  onProjects: () => void
}

/** No project's: what is seen comes with `all`. */
const NONE: Snapshot = {
  projectId: '',
  title: 'all projects',
  cursor: '',
  missionRevision: 0,
  audienceRevision: 0,
  eligibilityRevision: 0,
  goals: [],
  resources: [],
  humanActions: [],
  artifacts: [],
  sharedFocus: null,
  room: {
    id: '',
    revision: 0,
    inputActorId: null,
    mode: 'invoked',
    sophia: {
      exchangeId: null,
      exchange: 'none',
      pauseReason: null,
      voice: 'not_connected',
      inputActorId: null,
      inputEpoch: null,
      playbackEpoch: null,
      observationEpoch: null,
      allowVision: false,
      looking: null,
      reason: null,
      reportedAt: null,
    },
  },
  lobby: [],
  sessions: [],
  discussion: [],
  work: [],
}
const NOBODY = { participants: [], voiceLevel: () => 0, sophia: null }
const nothing = () => undefined

function useOfAll({ all, identity, projects, onPiece }: AllMapProps): Omit<OfAll, 'flat'> {
  const client = useQueryClient()
  const { each, islands, state } = useAll(projects, identity)
  const news = useNewInAll(each, identity, all === 'updates')
  const onSeen = useSeenAll(each, identity)
  const goesTo = useCallback(
    (key: string) => {
      const to = placeOf(each, key)
      if (to) onPiece(to.projectId, to.view, hashOf({ at: 'piece', key }))
      return to !== null
    },
    [each, onPiece],
  )
  return { ...news, islands, state, retry: () => void readsNow(client), goesTo, onSeen }
}

export function AllMap(props: AllMapProps) {
  const [flat, setFlat] = useState(false)
  const all = useOfAll(props)
  const onFlat = useCallback(() => setFlat(true), [])
  return (
    <main className="page mapped" id="all-projects" tabIndex={-1}>
      <ProjectMap
        order={props.all}
        all={{ ...all, flat }}
        projectId=""
        identity={props.identity}
        snapshot={NONE}
        board={undefined}
        boardReading={all.state === 'reading'}
        boardFailed={all.state === 'failed'}
        retryBoard={all.retry}
        room={NOBODY}
        canAct={false}
        admin={false}
        onProjects={props.onProjects}
        onFlat={onFlat}
        onTask={nothing}
        onRoom={nothing}
        onAskInRoom={nothing}
      />
    </main>
  )
}
