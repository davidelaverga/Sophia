// What there is of all of a person's projects together (docs/plans/navigation.md): the pill that says it is all of them, and beside it what can be seen,
// by the names a project has for the same. Each is an address of its own.
import { routePath, type AllView, type View } from '../../app/route.ts'
import { waitingOnYou } from '../work/goals-glance.ts'
import { ProjectPick, type PickProps } from './ProjectPick.tsx'
import { useNamesRow } from './ViewNav.tsx'

const SEEN: readonly (readonly [all: AllView | null, name: string])[] = [
  [null, 'Overview'],
  ['work', 'Tasks'],
  ['knowledge', 'Knowledge'],
  ['updates', 'Updates'],
]

interface Props extends Omit<PickProps, 'on' | 'onAll' | 'onProject'> {
  all: AllView | null
  onAll: (all: AllView | null) => void
  /** Into a project, at the section that shows of it what is seen here of all. */
  onView: (projectId: string, view: View) => void
  /** They are in none: there is only where they will be. */
  none: boolean
  /** How much of all of it waits on this person. */
  waits: number
}

export function AllNav({ all, onAll, onView, none, waits, ...pick }: Props) {
  const row = useNamesRow(all ?? 'all', waits > 0 ? ['work'] : [])
  const follow = (e: React.MouseEvent, to: AllView | null) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    onAll(to)
  }
  return (
    <>
      <span className="project-name">
        <ProjectPick
          {...pick}
          name="All projects"
          on={null}
          onAll={() => onAll(null)}
          onProject={(id) => onView(id, all ?? 'studio')}
        />
      </span>
      <nav ref={row} className="view-nav" aria-label="All projects">
        {SEEN.filter(([to]) => to === all || to === null || !none).map(([to, name]) => (
          <a
            key={name}
            data-thumb={to ?? 'all'}
            href={routePath({ projectId: null, view: 'studio', place: 'work', ...(to && { all: to }) })}
            aria-current={to === all ? 'page' : undefined}
            aria-label={to === 'work' && waits > 0 ? `${name}, ${waitingOnYou(waits)}` : undefined}
            onClick={(e) => follow(e, to)}
          >
            {name}
            {to === 'work' && waits > 0 && <span className="view-count">{waits}</span>}
          </a>
        ))}
      </nav>
    </>
  )
}
