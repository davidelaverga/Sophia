// Someone on their own colour: their figure, alive, and by what they are greeted (docs/plans/home-board.md). On their Home, and
// at the sign-in of a device that remembers them (next/way-in): the same piece, which goes from the one to the other.
import type { ReactNode } from 'react'
import { figureOf, useFigures } from '../figure/kept.ts'
import { Living } from '../figure/Living.tsx'
import { TOP_COLOURS } from '../figure/look.ts'
import { figuresComing, figureStudio } from '../figure/studio.ts'
import { greeting } from '../map/day.ts'
import './board.css'

interface Props {
  account: string
  /** Null while it isn't known yet: they are greeted, and by no other name meanwhile. */
  name: string | null
  now: Date
  /** On their Home, where their figure is with what happens. */
  home?: boolean
  children?: ReactNode
}

export function Person({ account, name, now, home = false, children }: Props) {
  useFigures()
  const look = figureOf(account)
  const drawn = look !== null && figureStudio() !== null
  return (
    <section
      className="hb-piece hb-you"
      data-opens
      data-moves="you"
      aria-label="You"
      style={{ ['--of' as string]: look ? TOP_COLOURS[look.colour] : undefined }}
    >
      <h1>
        <span>
          {greeting(now)}
          {name !== null && ','}
        </span>{' '}
        {name}
      </h1>
      {drawn ? (
        <Living look={look} className="hb-figure" name={name ?? ''} home={home} />
      ) : (
        // Theirs is on its way: nobody else stands there meanwhile.
        !(look && figuresComing()) && (
          <span className="hb-initial" aria-hidden>
            {name?.charAt(0)}
          </span>
        )
      )}
      {children}
    </section>
  )
}
