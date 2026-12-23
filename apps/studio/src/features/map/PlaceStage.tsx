// The two places outside a project in the one room (docs/plans/project-map.md, room-stage.tsx). A person's projects are the
// canvas there too: each is its goals on the floor (shelf.ts), and the list's own rows are the names before them, so what a
// row says and does is said and done there. Its order is the list's, and what the list finds is what stands there.
// Where there is no room for that, on a phone or with very many, the list stands beside the model of the one it points at.
// In a person's own space nothing of a team's stands: only the room, and her light.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { getSnapshot } from '../../api/client.ts'
import { readBoard } from '../../api/work.ts'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import { boardKey, projectBoard } from '../work/planning/project-board.ts'
import { onStage, type Camera, type View } from './camera.ts'
import { BARE, DEEP, type Chart, type Land } from './map-layout.ts'
import { islandsOf } from './map-model.ts'
import { Lamp, RoomStage } from './room-stage.tsx'
import { useClear } from './room-view.ts'
import { METRE, PITCH, roomsOf } from './rooms.ts'
import { ViewTurn } from './set/ViewTurn.tsx'
import { MOST, shelfOf, type Shelved } from './shelf.ts'
import { useRooms, useRoomsHere, type Lived } from './use-rooms.ts'
import { useMedia } from '../../app/useMedia.ts'
import { useProjectModel } from './use-project.ts'
import { placed, wordsOn, type Words } from './words.ts'
import { noRoom, useWorld } from './world/world.ts'

export interface PlaceStageProps {
  place: 'personal' | 'work'
  identity: Identity
  /** The projects in the list, in its order. */
  projects: readonly (Lived & { title: string })[]
  /** Opens a project's map, at a place of it when one is named. */
  onMap: (projectId: string, hash: string) => void
  onHome: () => void
  /** The project whose call this person is in. */
  calls: string | null
}

/** How long a project is pointed at before the model is its own: passing over the list changes nothing. */
const DWELLS = 140

/** The project pointed at in the list, by the pointer or the focus; it stays once they leave. */
function usePointedProject(): string | null {
  const [on, setOn] = useState<string | null>(null)
  useEffect(() => {
    let dwell: ReturnType<typeof setTimeout> | undefined
    const point = (e: Event) => {
      clearTimeout(dwell)
      const id = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-project]')?.dataset.project : null
      if (id) dwell = setTimeout(() => setOn(id), DWELLS)
    }
    document.addEventListener('pointerover', point)
    document.addEventListener('focusin', point)
    return () => {
      clearTimeout(dwell)
      document.removeEventListener('pointerover', point)
      document.removeEventListener('focusin', point)
    }
  }, [])
  return on
}

function Beside({ identity, projects, onMap }: PlaceStageProps) {
  const pointed = usePointedProject()
  const projectId = projects.find((p) => p.projectId === pointed)?.projectId ?? projects[0]?.projectId
  const chart = useProjectModel(projectId, identity, DEEP)
  return (
    <RoomStage
      section="projects"
      chart={chart ?? BARE}
      open={(hash) => projectId !== undefined && onMap(projectId, hash)}
    />
  )
}

/** As fresh as they were when the person came: each is read from where its own screen reads it, and that one follows it. */
const FRESH = 60_000

/** Every project's goals, by its place in the list; none for one that isn't read yet. */
function useShelved(projects: PlaceStageProps['projects'], { name, token }: Identity): readonly Shelved[] {
  const goals = useQueries({
    queries: projects.map(({ projectId: id }) => ({
      queryKey: boardKey(id, name),
      queryFn: ({ signal }: { signal: AbortSignal }) => readBoard(token, id, projectBoard(id), signal),
      staleTime: FRESH,
    })),
    combine: listed,
  })
  const snapshots = useQueries({
    queries: projects.map(({ projectId: id }) => ({
      queryKey: snapshotKey(id, name),
      queryFn: ({ signal }: { signal: AbortSignal }) => getSnapshot(token, id, signal),
      staleTime: FRESH,
    })),
    combine: listed,
  })
  return useMemo(
    () =>
      projects.map(({ projectId, title }, i) => {
        const [snapshot, board] = [snapshots[i]?.data, goals[i]]
        const islands =
          snapshot && board?.data ? islandsOf(snapshot, board.data.goals, tokenSubject(token), board.at) : []
        return { id: projectId, title, islands }
      }),
    [projects, snapshots, goals, token],
  )
}
const listed = <T,>(all: readonly { data: T | undefined; dataUpdatedAt: number }[]) =>
  all.map(({ data, dataUpdatedAt: at }) => ({ data, at }))

/** The list's rows, each the name before its project: it goes with it. */
function useRows({ lands }: Chart) {
  const words = useRef<Words | null>(null)
  useLayoutEffect(() => {
    const list = document.querySelector<HTMLElement>('.c3-space.job .c3-projects')
    if (!list) return
    for (const land of lands) {
      const row = land.form === 'ground' && land.of ? rowOf(land.of) : null
      if (!row) continue
      row.dataset.key = land.island.id
      for (const [name, value] of Object.entries(placed(land.name))) row.setAttribute(name, value)
    }
    words.current ??= wordsOn(list)
    words.current.follow()
  })
  useEffect(
    () => () => {
      words.current?.stop()
      words.current = null
    },
    [],
  )
  return useCallback((c: Camera, view: View) => {
    words.current?.look(c, view)
    fitNames(c, view)
  }, [])
}

/** Before a room its name is no wider than that is; and small rooms say only that until they are pointed at. */
const NARROW = 230
function fitNames(c: Camera, view: View) {
  const list = document.querySelector<HTMLElement>('.places:has(.ws[data-rooms]) .c3-space.job .c3-projects')
  if (!list) return
  const [from, to] = [onStage(c, view, c), onStage(c, view, { x: c.x + PITCH.x * METRE, y: c.y })]
  const wide = Math.round(to.x - from.x) - 12
  list.style.setProperty('--room-w', `${String(Math.min(300, wide))}px`)
  list.toggleAttribute('data-narrow', wide < NARROW)
}
const rowOf = (projectId: string) =>
  document.querySelector<HTMLElement>(`.c3-space.job .c3-proj[data-project="${CSS.escape(projectId)}"]`)

/** The name of the project under the pointer offers what it does. */
function pointAt(land: Land | null) {
  for (const row of document.querySelectorAll('.c3-proj[data-on]')) row.removeAttribute('data-on')
  if (land?.of) rowOf(land.of)?.setAttribute('data-on', '')
}

/** Each in its room; or, with those open and clear, on the floor. */
function useSetOut({ projects, identity, calls }: PlaceStageProps, on: string | null) {
  const shelved = useShelved(projects, identity)
  const here = useRoomsHere(!useClear(), projects)
  const rooms = useMemo(() => roomsOf(shelved), [shelved])
  const shelf = useMemo(() => shelfOf(shelved), [shelved])
  useRooms(here, rooms.rooms, projects, { on, calls })
  return { chart: here ? rooms.chart : shelf, here }
}

function Shelf(props: PlaceStageProps) {
  const { onMap, onHome } = props
  const [on, setOn] = useState<string | null>(null)
  const { chart, here } = useSetOut(props, on)
  const told = useRows(chart)
  const over = useCallback((land: Land | null) => {
    pointAt(land)
    setOn(land?.of ?? null)
  }, [])
  return (
    <div className="ws" data-section="projects" data-shelf data-rooms={here || undefined} aria-hidden>
      <Lamp section="projects" />
      <RoomStage
        section="projects"
        chart={chart}
        open={(hash, { of, form }) => of !== undefined && onMap(of, form === 'ground' ? '' : hash)}
        told={told}
        over={over}
        around={{ out: { to: 'home', go: onHome }, into: ({ of }) => of !== undefined && onMap(of, '') }}
      />
    </div>
  )
}

const PHONE = '(max-width: 760px)'

export function PlaceStage(props: PlaceStageProps) {
  const section = props.place === 'work' ? 'projects' : 'personal'
  const narrow = useMedia(PHONE)
  const shelf = section === 'projects' && !narrow && props.projects.length <= MOST
  const world = useWorld()
  // Personal, and a list too long to stand there, have nothing in the Studio's room.
  useEffect(() => {
    if (world && !shelf) noRoom()
  }, [world, shelf])
  if (shelf)
    return (
      <>
        <Shelf {...props} />
        <ViewTurn />
      </>
    )
  return (
    <div className="ws" data-section={section} aria-hidden>
      <Lamp key={section} section={section} />
      {section === 'personal' ? (
        <RoomStage section="personal" chart={BARE} open={() => undefined} />
      ) : (
        <Beside {...props} />
      )}
    </div>
  )
}
