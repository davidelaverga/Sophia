// What the board says beside what is shared (shown.ts), on the page: for the keyboard and to be heard; and on a phone, where the board has the
// picture alone, to be read under it.
import { KEYS, type Under } from './shown.ts'
import { lookAt } from './looks.ts'
import type { Shown } from './use-shown.ts'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import { FaceOf } from './FaceOf.tsx'

interface Props {
  shown: Shown
  under: Under
  onOver: (key: string | null) => void
  people: readonly RoomParticipant[]
}

/** Whoever is heard first, then in the order they are in the room; as many as a phone is wide. */
const ROW = 6
function People({ people }: Pick<Props, 'people'>) {
  const others = people.filter((p) => !p.local).toSorted((a, b) => Number(b.speaking) - Number(a.speaking))
  return (
    <ul className="shown-people" aria-label="In the room">
      {others.slice(0, ROW).map((p) => (
        <li key={p.identity}>
          <FaceOf person={p} heard={p.speaking} />
          {shortName(p.name)}
        </li>
      ))}
    </ul>
  )
}

export function OfShown({ shown, under, onOver, people }: Props) {
  const { person, sees, press, looks } = shown
  const mine = person?.local === true
  const key = mine ? KEYS.stop : KEYS.open
  const focus = (is: string) => ({ onFocus: () => onOver(is), onBlur: () => onOver(null) })
  return (
    <section className="board-said shown-said" aria-label="On the board">
      <h2>
        {person ? (mine ? 'You’re presenting' : `${shortName(person.name)} is presenting`) : 'A screen is shared'}
      </h2>
      <p role="status">{sees ? 'Sophia sees it too' : 'Sophia can’t see it'}</p>
      <People people={people} />
      {looks === 'open' ? (
        <button type="button" onClick={() => lookAt('near')}>
          <span>Back to the room</span>
        </button>
      ) : (
        <button type="button" className="shown-first" onClick={() => press(key)} {...focus(key)}>
          <span>{mine ? 'Stop presenting' : 'Open it'}</span>
        </button>
      )}
      <button type="button" onClick={() => press(KEYS.under)} {...focus(KEYS.under)}>
        <span>{under.text}</span>
        {under.says && <em>{under.says}</em>}
      </button>
    </section>
  )
}
