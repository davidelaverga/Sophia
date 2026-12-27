// How a decision is answered on the room from over it (AboveView.tsx); and whoever has a task, by their
// face. The rules of an answer are the Work view's own (set/deciding.ts).
import { useFigureParts } from '../voice/figures.tsx'
import type { TaskPiece } from './map-model.ts'
import type { useDeciding } from './set/deciding.ts'
import type { Asking } from './set/ink.ts'

export type Project = Parameters<typeof useDeciding>[0]

/** Once it is recorded its goal goes on by itself: there is nothing to put away. */
export const NOTHING_MORE = () => undefined

/** Its choices, neither before the other; the one that was pressed stays so while it is on its way. */
export const Choices = ({
  asking: { question, choices, chosen },
  choose,
}: {
  asking: Asking
  choose: (key: string) => void
}) => (
  <span className="above-choices" role="group" aria-label={question}>
    {choices.map(({ key, label }) => (
      <button
        key={key}
        type="button"
        className="pill"
        aria-pressed={chosen === key}
        disabled={chosen !== null && chosen !== key}
        onClick={() => choose(key)}
      >
        {label}
      </button>
    ))}
  </span>
)

/** Whoever is on it is seen there, by their face, or their initial where they made none; a tool of theirs isn't them. */
export function WhoHas({ task: { standing, by } }: { task: TaskPiece }) {
  const parts = useFigureParts()
  if (standing !== 'moving' || by?.kind !== 'person' || by.tool || by.id === null) return null
  const initial = <span>{by.name.charAt(0)}</span>
  return (
    <span className="above-face" aria-hidden>
      {parts ? <parts.StillFace id={by.id}>{initial}</parts.StillFace> : initial}
    </span>
  )
}
