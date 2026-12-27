// The mark inside a sentence: a small round chip that says where the sentence comes from. Sophia's is her light; a
// person's and the work's are a glyph on a wash. Always decoration: the sentence says the same in words.
// Round it, on a card that has a deadline, stands what is left of its time, which the state's words say.
import { useRuntime } from '../runtime-context.ts'
import { familyOf, glyphOf } from './mark-view.ts'

function Left({ part }: { part: number }) {
  return (
    <svg className="vs-left" viewBox="0 0 40 40" fill="none" focusable="false">
      <circle cx="20" cy="20" r="18.5" />
      <circle cx="20" cy="20" r="18.5" pathLength="1" strokeDasharray={`${part.toFixed(3)} 1`} />
    </svg>
  )
}

export function Mark({ icon }: { icon: string }) {
  const family = familyOf(icon)
  const glyph = family === 'sophia' ? null : glyphOf(icon)
  const { left } = useRuntime()
  return (
    <span className="vs-mark" data-icon={icon} data-family={family} aria-hidden>
      {glyph && (
        <svg viewBox="0 0 20 20" width="20" height="20" fill="none" focusable="false">
          {glyph.map((d) => (
            <path key={d} d={d} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
      )}
      {left !== null && <Left part={left} />}
    </span>
  )
}
