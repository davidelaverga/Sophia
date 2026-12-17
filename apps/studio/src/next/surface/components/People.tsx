// The people in a room, each a chip with their initials, and how many more there are. One labelled group: the names are
// said once, in the label, and the chips are its picture.
import { initials, moreWords, peopleLabel } from './people-view.ts'

export interface PeopleProps {
  names: readonly string[]
  more: number
}

export function People({ names, more }: PeopleProps) {
  const extra = moreWords(more)
  return (
    <p className="vs-people" role="img" aria-label={peopleLabel(names, more)}>
      {names.map((name, i) => (
        <span key={`${i}:${name}`} className="vs-person" aria-hidden>
          {initials(name)}
        </span>
      ))}
      {extra !== null && (
        <span className="vs-person vs-person-more" aria-hidden>
          {extra}
        </span>
      )}
    </p>
  )
}
