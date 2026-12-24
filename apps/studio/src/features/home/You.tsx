// Who the person is, on their Home: the figure they made, alive, and from here what of theirs they can change: it, and the
// office they meet in. Whoever hasn't made one is asked to, and has their light until then.
import { lazy, Suspense, useState } from 'react'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { figureOf, useFigures } from '../figure/kept.ts'
import { shortName } from '../voice/room-view.ts'
import { Person } from './Person.tsx'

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
  return (
    <Person {...{ account, now }} name={shortName(identity.name)}>
      <p className="hb-own">
        <button type="button" onClick={() => setMakes(true)}>
          {figureOf(account) ? 'Edit figure' : 'Make your figure'}
        </button>
        {onOffice && (
          <button type="button" onClick={(e) => onOffice(e.currentTarget)}>
            Edit office
          </button>
        )}
      </p>
      {makes && (
        <Suspense fallback={null}>
          <FigureSheet person={account} onClose={() => setMakes(false)} />
        </Suspense>
      )}
    </Person>
  )
}
