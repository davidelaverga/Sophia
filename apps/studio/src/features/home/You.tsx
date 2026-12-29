// Who the person is, on their Home: the figure they made, alive, and from here they change it. Whoever hasn't made one is asked to,
// and has their light until then. The office is changed where it is: in the room (map/set/Furnish.tsx).
import { lazy, Suspense, useEffect, useState } from 'react'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { rememberIfAsked } from '../../app/remembered.ts'
import { useMyName } from '../../app/useMyProfile.ts'
import { figureOf, useFigures } from '../figure/kept.ts'
import { shortName } from '../voice/room-view.ts'
import { Person } from './Person.tsx'

const FigureSheet = lazy(() => import('../figure/FigureSheet.tsx').then((m) => ({ default: m.FigureSheet })))

interface Props {
  identity: Identity
  now: Date
}

export function You({ identity, now }: Props) {
  useFigures()
  const [makes, setMakes] = useState(false)
  const account = accountOf(identity)
  const own = useMyName(identity)
  const name = own === null ? null : shortName(own)
  // A device that remembers them greets them by the same name.
  useEffect(() => {
    if (name !== null) rememberIfAsked(identity, name)
  }, [identity, name])
  return (
    <Person {...{ account, now, name }} home>
      <p className="hb-own">
        <button type="button" onClick={() => setMakes(true)}>
          {figureOf(account) ? 'Edit figure' : 'Make your figure'}
        </button>
      </p>
      {makes && (
        <Suspense fallback={null}>
          <FigureSheet person={account} onClose={() => setMakes(false)} />
        </Suspense>
      )}
    </Person>
  )
}
