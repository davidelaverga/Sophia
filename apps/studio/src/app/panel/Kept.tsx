// What Sophia keeps of one, as what it is (docs/plans/panels-grow.md): a light for each day with her, a sheet for each note, and what was carried
// to work beside them. While one says to delete it, it goes little by little: what is to be gone is seen going. The words for it are beside it.
import type { CSSProperties } from 'react'

interface Props {
  days: number
  notes: number
  carried: number
  /** How much of the word that deletes it is written, 0…1. */
  gone: number
}

/** More than these are told by the words. */
const MOST = 5
const PILES = ['day', 'note', 'carried'] as const

export function Kept({ days, notes, carried, gone }: Props) {
  const of = { day: Math.min(MOST, days), note: Math.min(MOST, notes), carried: Math.min(MOST, carried) }
  // What was carried stays there: only what is hers and theirs goes.
  const all = of.day + of.note
  const goes = (nth: number) => gone > 0 && nth >= all - Math.ceil(all * gone)
  return (
    <div className="kept" aria-hidden>
      {PILES.map((pile) => (
        <span key={pile} className="kept-pile" data-of={pile}>
          {of[pile] === 0 && <i data-none="" />}
          {Array.from({ length: of[pile] }, (_, i) => {
            const style: CSSProperties & Record<'--nth', number> = { '--nth': i }
            const nth = pile === 'day' ? i : of.day + i
            return (
              <i
                key={`${pile} ${String(i)}`}
                style={style}
                data-goes={(pile !== 'carried' && goes(nth)) || undefined}
              />
            )
          })}
        </span>
      ))}
    </div>
  )
}
