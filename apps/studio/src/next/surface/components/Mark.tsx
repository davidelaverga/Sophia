// The mark inside a sentence: a small round chip that says where the sentence comes from. Sophia's is her light; a
// person's and the work's are a glyph on a wash. Always decoration: the sentence says the same in words.
import { familyOf, glyphOf } from './mark-view.ts'

export function Mark({ icon }: { icon: string }) {
  const family = familyOf(icon)
  const glyph = family === 'sophia' ? null : glyphOf(icon)
  return (
    <span className="vs-mark" data-icon={icon} data-family={family} aria-hidden>
      {glyph && (
        <svg viewBox="0 0 20 20" width="20" height="20" fill="none" focusable="false">
          {glyph.map((d) => (
            <path key={d} d={d} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
      )}
    </span>
  )
}
