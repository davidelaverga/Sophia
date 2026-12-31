// Where one can go from anywhere (docs/plans/navigation.md): the search finds the same things in every page, for whoever is signed in. A guest let into one
// call has none of it.
import { createContext, useContext, useMemo } from 'react'
import type { Identity } from './dev-identity.ts'
import type { InStudio } from './in-place.ts'
import type { AllView, Place } from './route.ts'

export interface Everywhere {
  identity: Identity
  /** The project one is in; null out of all of them. */
  on: string | null
  go: (place: Place) => void
  all: (all: AllView) => void
  /** Into a project, at a section of it or at a piece. */
  open: (at: InStudio) => void
}

const Context = createContext<Everywhere | null>(null)
export const EverywhereProvider = Context.Provider
export const useEverywhere = (): Everywhere | null => useContext(Context)

/** The same one while where one is stays the same: what goes there is read when it is used. */
export const useEverywhereFrom = (at: Everywhere): Everywhere => {
  const { identity, on, go, all, open } = at
  return useMemo(() => ({ identity, on, go, all, open }), [identity, on, go, all, open])
}
