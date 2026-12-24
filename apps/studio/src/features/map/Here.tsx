// The room in the middle of a section's foot (docs/plans/one-place-two-ways.md): the shell's small dock is put here (foot.ts), and before
// it whoever is in the call and isn't seen at the table now, each by their face or their initial, and lit while they speak.
import { useEffect, useState } from 'react'
import { Tip } from '@sophia/ui'
import { StillFace } from '../figure/Face.tsx'
import { haveFoot } from './foot.ts'
import type { Seated } from './people-view.ts'

interface Props {
  /** Before one joins, whose names Join says. */
  who: readonly string[]
  /** In the call, whoever the room doesn't show. */
  unseen: readonly Seated[]
}

const saysOf = ({ name, you, hand, muted }: Seated) =>
  [you ? `${name} (you)` : name, hand && 'has a hand up', muted && 'is muted'].filter(Boolean).join(', ')

export function Here({ who, unseen }: Props) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const names = who.join('\n')
  useEffect(() => {
    if (!el) return undefined
    haveFoot({ el, who: names === '' ? [] : names.split('\n') })
    return () => haveFoot(null)
  }, [el, names])
  return (
    <div className="map-room" data-own ref={setEl}>
      {unseen.length > 0 && (
        <ul className="map-here" aria-label="In the room">
          {unseen.map((s) => (
            <li key={s.id} className="has-tip" data-speaking={s.speaking || undefined} data-hand={s.hand || undefined}>
              <StillFace id={s.figure ?? ''}>
                <span aria-hidden>{s.name.charAt(0)}</span>
              </StillFace>
              <span className="sr-only">{saysOf(s)}</span>
              <Tip label={saysOf(s)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
