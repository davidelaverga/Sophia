// The one model behind every view of a project but the map (docs/plans/project-map.md, room-stage.tsx). It is read once, from
// where Home and the map read it, so going from one view to the next is going round the same thing.
import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Snapshot } from '@sophia/contracts'
import { readBoard } from '../../api/work.ts'
import { accountOf, tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { View as ProjectView } from '../../app/route.ts'
import { boardKey, projectBoard } from '../work/planning/project-board.ts'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import { BARE, DEEP, LONG, LONGER, type Chart, type Setting } from './map-layout.ts'
import { Lamp, RoomStage } from './room-stage.tsx'
import { inMeeting } from './room-view.ts'
import { useChart } from './use-chart.ts'
import { useForYouTold } from './use-for-you.ts'
import { useIn } from './set/now-in.ts'
import { useSetPlace } from './set/now.ts'
import { useSetAhead } from './set/use-set.ts'
import type { Section } from './world/sections.ts'

export interface SectionStageProps {
  /** The view is the canvas itself (ProjectMap.tsx), which stands in the room by itself. */
  drawn: boolean
  view: ProjectView
  projectId: string
  identity: Identity
  snapshot: Snapshot | undefined
  /** The board where the view itself reads it; elsewhere the model reads it, so it is the same one in every section. */
  board: ReadBoard | undefined
  /** The room has people in it: they have the Studio to themselves, and the model leaves it. */
  inCall: boolean
  /** Opens the map, at a place of it when one is named. */
  onMap: (hash: string) => void
}

const PACE = 60_000

/** Set out for the room each section gives it: one table, whose goals make way as the eye goes round it. */
const SETTINGS: Partial<Record<Section, Setting>> = {
  studio: LONGER,
  goals: { ...DEEP, goals: true },
  work: { ...LONGER, goals: true },
  knowledge: LONGER,
  resources: LONGER,
  conversations: LONGER,
  updates: DEEP,
}

type StageProps = Omit<SectionStageProps, 'view' | 'drawn' | 'snapshot'> & { section: Section; snapshot: Snapshot }

/** The project as the map lays it, whichever view is open; nothing of it in the Studio while people are there with no table. */
function useModel({ section, snapshot, board, inCall, projectId, identity }: StageProps): Chart {
  const { name, token } = identity
  const { data, dataUpdatedAt } = useQuery({
    queryKey: boardKey(projectId, name),
    queryFn: ({ signal }) => readBoard(token, projectId, projectBoard(projectId), signal),
    enabled: board === undefined,
    refetchInterval: PACE,
  })
  const own = useMemo(
    () => data && { goals: data.goals, viewerId: tokenSubject(token), now: new Date(dataUpdatedAt) },
    [data, dataUpdatedAt, token],
  )
  const { chart, islands } = useChart(snapshot, board ?? own, SETTINGS[section] ?? LONG)
  useForYouTold(projectId, identity, islands)
  // Where the room is drawn round it what the project is lies on its table, and the people sit at that (set/).
  const roomed = useSetPlace() !== null
  return section === 'studio' && inCall && !roomed ? BARE : chart
}

function Stage(props: StageProps) {
  useSetAhead(props.section !== 'studio')
  useIn(props.projectId, accountOf(props.identity))
  return <RoomStage section={props.section} chart={useModel(props)} open={props.onMap} />
}

export function SectionStage({ drawn, view, snapshot, ...rest }: SectionStageProps) {
  // In the call it is an office wherever in the project one goes, unless the person has it clear (room-view.ts).
  useEffect(() => {
    inMeeting(rest.inCall)
    return () => inMeeting(false)
  }, [rest.inCall])
  if (drawn || view === 'map') return null
  return (
    <div className="ws" data-section={view} aria-hidden>
      {/* Until it is open she is where that is said (Opens.tsx). */}
      {snapshot && <Lamp section={view} />}
      {snapshot && <Stage {...rest} {...{ section: view, snapshot }} />}
    </div>
  )
}
