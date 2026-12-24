// A meeting about to begin, where what waits is (moment.ts): who is there already, the way in, and what of that project still
// waits on the person, so it is settled before they go in.
import type { ProjectSummary } from '@sophia/contracts'
import { peopleWords } from '../map/day.ts'
import { shortName } from '../voice/room-view.ts'
import type { Waits } from './given.ts'
import { Faces } from './Marks.tsx'

interface Props {
  project: ProjectSummary | undefined
  /** What waits of the same project. */
  open: readonly Waits[]
  onEnter: (projectId: string, from: HTMLElement) => void
  onChoose: (id: string) => void
}

export function Meeting({ project, open, onEnter, onChoose }: Props) {
  if (!project) return null
  const people = (project.room?.people ?? []).map(shortName)
  return (
    <div className="hb-meeting">
      {people.length > 0 && (
        <p className="hb-there">
          <Faces of={people} />
          {`${peopleWords(people)} ${people.length > 1 ? 'are' : 'is'} in the room`}
        </p>
      )}
      <button
        type="button"
        className="hb-act"
        data-primary
        onClick={(e) => onEnter(project.projectId, e.currentTarget.closest<HTMLElement>('.hb-lead') ?? e.currentTarget)}
      >
        Join the meeting
      </button>
      {open.length > 0 && (
        <>
          <h3>Answer before you join</h3>
          {open.map(({ id, words }) => (
            <button key={id} type="button" className="hb-before" data-moves={id} onClick={() => onChoose(id)}>
              {words}
            </button>
          ))}
        </>
      )}
    </div>
  )
}
