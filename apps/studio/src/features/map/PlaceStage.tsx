// The two places outside a project in the one room (docs/plans/project-map.md, room-stage.tsx). Among a person's projects the
// model is the one they point at in the list, the first until then, and pressing it opens that project's map there. In their
// own space nothing of a team's stands: only the room, and her light.
import { useEffect, useState } from 'react'
import type { Identity } from '../../app/dev-identity.ts'
import { BARE, DEEP } from './map-layout.ts'
import { Lamp, RoomStage } from './room-stage.tsx'
import { useProjectModel } from './use-project.ts'

export interface PlaceStageProps {
  place: 'personal' | 'work'
  identity: Identity
  /** The projects in the list, in its order. */
  projects: readonly string[]
  /** Opens a project's map, at a place of it when one is named. */
  onMap: (projectId: string, hash: string) => void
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

function Projects({ identity, projects, onMap }: PlaceStageProps) {
  const pointed = usePointedProject()
  const projectId = pointed !== null && projects.includes(pointed) ? pointed : projects[0]
  const chart = useProjectModel(projectId, identity, DEEP)
  return (
    <RoomStage
      section="projects"
      chart={chart ?? BARE}
      open={(hash) => projectId !== undefined && onMap(projectId, hash)}
    />
  )
}

export function PlaceStage(props: PlaceStageProps) {
  const section = props.place === 'work' ? 'projects' : 'personal'
  return (
    <div className="ws" data-section={section} aria-hidden>
      <Lamp key={section} section={section} />
      {section === 'projects' ? (
        <Projects {...props} />
      ) : (
        <RoomStage section="personal" chart={BARE} open={() => undefined} />
      )}
    </div>
  )
}
