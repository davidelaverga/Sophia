// How privacy works, seen (docs/plans/panels-grow.md): one's own place, with Sophia in it, and the project's beside it. Each rule is told by what it
// does there, one after another as the panel opens and then by the one that is pointed at or gone to. Its words are places-view.ts's.
import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from '@sophia/ui'

interface Rule {
  lead: string
  rest: string
}
/** Which is told: whose is whose, what goes across, and the padlock. */
const TELLS = ['wall', 'note', 'lock'] as const
const EACH = 2600
const FIRST = 500

export function PrivacyShown({ rules, me }: { rules: readonly Rule[]; me: ReactNode }) {
  const [told, setTold] = useState<number | null>(null)
  const [mine, setMine] = useState(false)
  // Each once, by itself, until somebody looks at one.
  useEffect(() => {
    if (mine) return undefined
    const next = told === null ? 0 : told + 1
    if (next >= rules.length) return undefined
    const timer = setTimeout(() => setTold(next), told === null ? FIRST : EACH)
    return () => clearTimeout(timer)
  }, [told, mine, rules.length])
  // A hand that points at one, and not one it came up under.
  const looks = (i: number) => () => {
    setMine(true)
    setTold(i)
  }
  const again = () => {
    if (!mine) return
    setMine(false)
    setTold(null)
  }
  return (
    <>
      <div className="privacy-shown" data-tells={told === null ? undefined : TELLS[told]} data-whole aria-hidden>
        <span className="privacy-place" data-of="mine">
          {me}
          <i className="privacy-her" />
          <i className="privacy-note" />
        </span>
        <span className="privacy-lock">
          <Icon name="unlock" />
          <Icon name="lock" />
        </span>
        <span className="privacy-place" data-of="team">
          {['L', 'T', 'N'].map((of) => (
            <i key={of}>{of}</i>
          ))}
        </span>
      </div>
      <ul className="privacy-rules" onPointerLeave={again}>
        {rules.map((rule, i) => (
          <li key={rule.lead} data-told={told === i || undefined} onPointerMove={looks(i)}>
            <strong>{rule.lead}</strong>
            {rule.rest}
          </li>
        ))}
      </ul>
    </>
  )
}
