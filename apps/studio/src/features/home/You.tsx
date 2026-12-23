// Who the person is, on their Home: the figure they made, alive, and from here what of theirs they can change: it, and the
// office they meet in. Whoever hasn't made one is asked to, and has their light until then.
import { lazy, Suspense, useState } from 'react'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { figureOf, useFigures } from '../figure/kept.ts'
import { Living } from '../figure/Living.tsx'
import { TOP_COLOURS } from '../figure/look.ts'
import { figureStudio } from '../figure/studio.ts'
import { greeting } from '../map/day.ts'
import { shortName } from '../voice/room-view.ts'

const FigureSheet = lazy(() => import('../figure/FigureSheet.tsx').then((m) => ({ default: m.FigureSheet })))

interface Props {
  identity: Identity
  now: Date
  /** To where the office is furnished; null with no room to furnish. */
  onOffice: ((from: HTMLElement) => void) | null
}

export function You({ identity, now, onOffice }: Props) {
  useFigures()
  const [makes, setMakes] = useState(false)
  const account = accountOf(identity)
  const look = figureStudio() ? figureOf(account) : null
  const name = shortName(identity.name)
  return (
    <section
      className="hb-piece hb-you"
      data-opens
      data-moves="you"
      aria-label="You"
      style={{ ['--of' as string]: look ? TOP_COLOURS[look.colour] : undefined }}
    >
      <h1>
        <span>{greeting(now)},</span> {name}
      </h1>
      {look ? (
        <Living look={look} className="hb-figure" name={name} />
      ) : (
        <span className="hb-initial" aria-hidden>
          {name.charAt(0)}
        </span>
      )}
      <p className="hb-own">
        <button type="button" onClick={() => setMakes(true)}>
          {look ? 'Your figure' : 'Make your figure'}
        </button>
        {onOffice && (
          <button type="button" onClick={(e) => onOffice(e.currentTarget)}>
            Your office
          </button>
        )}
      </p>
      {makes && (
        <Suspense fallback={null}>
          <FigureSheet person={account} onClose={() => setMakes(false)} />
        </Suspense>
      )}
    </section>
  )
}
