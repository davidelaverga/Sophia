/** Under way, or still to begin. */
export const TaskMark = ({ moving }: { moving: boolean }) => (
  <svg className="hb-mark" viewBox="0 0 16 16" data-moving={moving || undefined} aria-hidden>
    <circle cx="8" cy="8" r="6.2" pathLength={100} />
    {moving && <circle cx="8" cy="8" r="6.2" pathLength={100} />}
  </svg>
)

/** One's own to tick: under the pointer it shows what the press does. */
export const Ticks = ({ done }: { done: boolean }) => (
  <svg className="hb-mark hb-ticks" viewBox="0 0 16 16" data-done={done || undefined} aria-hidden>
    <circle cx="8" cy="8" r="6.2" pathLength={100} />
    <path d="M5 8.2 7.1 10.3 11 6" pathLength={100} />
  </svg>
)

/** It was done. */
export const Done = () => (
  <svg className="hb-done" viewBox="0 0 16 16" aria-hidden>
    <circle cx="8" cy="8" r="8" />
    <path d="M4.8 8.3 7 10.4l4.2-4.6" />
  </svg>
)

/** How far a project is, of all its tasks, 0…1. */
export const Far = ({ is }: { is: number }) => (
  <svg className="hb-far" viewBox="0 0 32 32" aria-hidden>
    <circle cx="16" cy="16" r="13" pathLength={100} />
    <circle cx="16" cy="16" r="13" pathLength={100} style={{ strokeDasharray: `${(is * 100).toFixed(1)} 100` }} />
  </svg>
)

const FACES = 5

/** Who is there, by their initials. */
export const Faces = ({ of }: { of: readonly string[] }) => (
  <span className="hb-faces" aria-hidden>
    {of.slice(0, FACES).map((name, i) => (
      <i key={`${name}${String(i)}`}>{name.charAt(0)}</i>
    ))}
  </span>
)
