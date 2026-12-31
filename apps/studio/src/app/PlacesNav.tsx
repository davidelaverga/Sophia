// The places one can go to (docs/plans/navigation.md): the same three in every bar of the pilot, at its right, and always where they were. In a project
// one is in Projects too, and it is pressed to have all of them.
import type { Place } from './route.ts'
import { WORK_PLACE } from './place-names.ts'

const PLACES: readonly (readonly [place: Place, name: string])[] = [
  ['home', 'Home'],
  ['personal', 'Personal'],
  ['work', WORK_PLACE],
]

interface Props {
  at: Place
  /** One is in something of that place, and not at it: it is a way back there too. */
  inside?: boolean
  /** One's own space is shut. */
  locked?: boolean
  /** How much came to one of them since it was last open. */
  fresh?: number
  onGo: (place: Place) => void
  className?: string
}

export function PlacesNav({ at, inside = false, locked = false, fresh = 0, onGo, className = '' }: Props) {
  return (
    <nav className={`bar-places ${className}`.trim()} aria-label="Places">
      {PLACES.map(([place, name]) => {
        const here = place === at
        // Where one is, is said, and not pressed.
        if (here && !inside)
          return (
            <span key={place} className="bar-place" aria-current="page">
              {name}
            </span>
          )
        return (
          <button
            key={place}
            type="button"
            className="bar-place"
            data-place={place}
            data-locked={(place === 'personal' && locked) || undefined}
            data-fresh={(place === 'work' && fresh > 0) || undefined}
            aria-current={here ? 'true' : undefined}
            onClick={() => onGo(place)}
          >
            {name}
          </button>
        )
      })}
    </nav>
  )
}
