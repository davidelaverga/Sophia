// Which one stands first on Home (moment.ts): what is written to Sophia brings it, or the person chose it; and with neither, the
// moment does. While they are at it, it isn't changed under their hand: what comes first comes once they let go.
import { useDeferredValue, useMemo, useState } from 'react'
import { topicsOf } from '../../app/about.ts'
import type { Waits } from './given.ts'
import { broughtBy } from './moment.ts'

/** `about`: what Sophia speaks of; of what waits, the one that says that comes first, and nothing else goes back for it. */
export function useLead(order: readonly Waits[], typed: string, about = '') {
  const [chosen, setChosen] = useState<string | null>(null)
  const [held, setHeld] = useState<string | null>(null)
  const written = useDeferredValue(typed)
  const topics = useMemo(() => topicsOf(written), [written])
  const brought = useMemo(() => broughtBy(about === '' ? topics : topicsOf(about), order), [about, topics, order])
  const find = (id: string | null) => order.find((w) => w.id === id)
  const lead = brought ?? find(chosen) ?? find(held) ?? order[0]
  const id = lead?.id ?? null
  const hold = {
    onPointerEnter: () => setHeld(id),
    onPointerLeave: () => setHeld(null),
  }
  return { lead, topics, choose: setChosen, hold }
}
